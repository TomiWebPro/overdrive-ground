param(
    [string]$KeystorePath = '',
    [string]$KeystorePass = 'overdrivebeta',
    [string]$KeyAlias = 'overdrivebeta'
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir '..\..')
$BuildDir = Join-Path $RepoRoot 'build\android'
$DistDir = Join-Path $RepoRoot 'dist'
$OutApk = Join-Path $DistDir 'Overdrive-Ground-beta.apk'

$SdkRoot = $env:ANDROID_HOME
if (-not $SdkRoot) { $SdkRoot = $env:ANDROID_SDK_ROOT }
if (-not $SdkRoot) { $SdkRoot = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }

$JavaHome = $env:JAVA_HOME
if (-not $JavaHome) { $JavaHome = 'C:\Program Files\Android\Android Studio\jbr' }

$BuildTools = Get-ChildItem (Join-Path $SdkRoot 'build-tools') -Directory | Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
$PlatformJar = Join-Path $SdkRoot 'platforms\android-35\android.jar'
if (-not (Test-Path $PlatformJar)) {
    $PlatformJar = Get-ChildItem (Join-Path $SdkRoot 'platforms') -Directory | Sort-Object Name -Descending | Select-Object -First 1 | ForEach-Object { Join-Path $_.FullName 'android.jar' }
}

$Aapt2 = Join-Path $BuildTools 'aapt2.exe'
$D8 = Join-Path $BuildTools 'd8.bat'
$ZipAlign = Join-Path $BuildTools 'zipalign.exe'
$ApkSigner = Join-Path $BuildTools 'apksigner.bat'
$Javac = Join-Path $JavaHome 'bin\javac.exe'
$Keytool = Join-Path $JavaHome 'bin\keytool.exe'
$Jar = Join-Path $JavaHome 'bin\jar.exe'

foreach ($tool in @($Aapt2, $D8, $ZipAlign, $ApkSigner, $Javac, $Keytool, $Jar, $PlatformJar)) {
    if (-not (Test-Path $tool)) { throw "Required Android/JDK tool not found: $tool" }
}

if (Test-Path $BuildDir) { Remove-Item $BuildDir -Recurse -Force }
New-Item -ItemType Directory -Path $BuildDir -Force | Out-Null
New-Item -ItemType Directory -Path $DistDir -Force | Out-Null

$CompiledResZip = Join-Path $BuildDir 'res.zip'
$GenJavaDir = Join-Path $BuildDir 'gen'
$ClassesDir = Join-Path $BuildDir 'classes'
$DexDir = Join-Path $BuildDir 'dex'
$AssetsDir = Join-Path $BuildDir 'assets\www'
$BaseApk = Join-Path $BuildDir 'base.apk'
$AlignedApk = Join-Path $BuildDir 'aligned.apk'
New-Item -ItemType Directory -Path $GenJavaDir, $ClassesDir, $DexDir, $AssetsDir -Force | Out-Null

# Stage only runtime web files into build\android\assets\www
foreach ($f in @('index.html', 'style.css', 'game.js', 'scene.js', 'controls.js')) {
    Copy-Item (Join-Path $RepoRoot $f) -Destination $AssetsDir -Force
}
Copy-Item (Join-Path $RepoRoot 'assets') -Destination (Join-Path $AssetsDir 'assets') -Recurse -Force

Write-Host "1/6 Compiling Android resources..."
& $Aapt2 compile --dir (Join-Path $ScriptDir 'res') -o $CompiledResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

# Do NOT pass -A to aapt2 on Windows: aapt2.exe writes backslashes in ZIP asset names,
# which breaks Android AssetManager.open("www/..."). Add assets with forward slashes below.
Write-Host "2/6 Linking APK & generating R.java..."
& $Aapt2 link `
    -o $BaseApk `
    -I $PlatformJar `
    --manifest (Join-Path $ScriptDir 'AndroidManifest.xml') `
    --java $GenJavaDir `
    --auto-add-overlay `
    $CompiledResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

Write-Host "3/6 Compiling Java sources..."
$JavaFiles = @(Get-ChildItem $GenJavaDir, (Join-Path $ScriptDir 'src') -Filter '*.java' -Recurse | ForEach-Object { $_.FullName })
& $Javac --release 11 -classpath $PlatformJar -d $ClassesDir @JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

Write-Host "4/6 Converting bytecode to DEX & packing assets with forward slashes..."
$ClassFiles = @(Get-ChildItem $ClassesDir -Filter '*.class' -Recurse | ForEach-Object { $_.FullName })
$env:JAVA_HOME = $JavaHome
$env:PATH = "$(Join-Path $JavaHome 'bin');$env:PATH"
& $D8 --lib $PlatformJar --min-api 24 --output $DexDir @ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$Zip = [System.IO.Compression.ZipFile]::Open($BaseApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    $DexFile = Join-Path $DexDir 'classes.dex'
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($Zip, $DexFile, 'classes.dex', [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null

    $AssetsRoot = Join-Path $BuildDir 'assets'
    $RootPrefixLen = (Resolve-Path $AssetsRoot).Path.Length + 1
    foreach ($file in (Get-ChildItem $AssetsRoot -File -Recurse)) {
        $rel = $file.FullName.Substring($RootPrefixLen).Replace('\', '/')
        $entryName = "assets/$rel"
        $level = if ($file.Extension -in @('.woff2', '.png', '.jpg', '.jpeg')) {
            [System.IO.Compression.CompressionLevel]::NoCompression
        } else {
            [System.IO.Compression.CompressionLevel]::Optimal
        }
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($Zip, $file.FullName, $entryName, $level) | Out-Null
    }
} finally {
    $Zip.Dispose()
}

Write-Host "5/6 Zipaligning APK..."
& $ZipAlign -f 4 $BaseApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

# Persist the local beta keystore outside build\ (still git-ignored via *.keystore)
# so future beta APKs install as updates over existing installs.
if (-not $KeystorePath) {
    $KeystorePath = Join-Path $ScriptDir 'beta-debug.keystore'
    if (-not (Test-Path $KeystorePath)) {
        & $Keytool -genkeypair -v -keystore $KeystorePath -storepass $KeystorePass -alias $KeyAlias -keypass $KeystorePass -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Overdrive Ground Beta, O=tomiwebpro, C=DE" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
    }
}

Write-Host "6/6 Signing and verifying APK..."
& $ApkSigner sign `
    --v1-signing-enabled true `
    --v2-signing-enabled true `
    --v3-signing-enabled true `
    --ks $KeystorePath `
    --ks-pass "pass:$KeystorePass" `
    --ks-key-alias $KeyAlias `
    --key-pass "pass:$KeystorePass" `
    --out $OutApk `
    $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

& $ApkSigner verify --verbose --print-certs $OutApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

& $ZipAlign -c 4 $OutApk
if ($LASTEXITCODE -ne 0) { throw "zipalign verification failed" }

$BadEntries = @(& $Jar tf $OutApk | Where-Object { $_ -like '*\*' })
if ($BadEntries.Count -gt 0) {
    throw "APK contains Windows backslash entry names: $($BadEntries -join ', ')"
}

$SizeKB = [Math]::Round((Get-Item $OutApk).Length / 1KB, 1)
Write-Host "Built and verified $OutApk ($SizeKB KB) — zero backslashes, v1+v2+v3 signed, 4-byte aligned."
