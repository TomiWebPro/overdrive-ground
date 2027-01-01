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

foreach ($tool in @($Aapt2, $D8, $ZipAlign, $ApkSigner, $Javac, $Keytool, $PlatformJar)) {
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

# Stage only runtime web files into assets/www
foreach ($f in @('index.html', 'style.css', 'game.js', 'scene.js', 'controls.js')) {
    Copy-Item (Join-Path $RepoRoot $f) -Destination $AssetsDir -Force
}
Copy-Item (Join-Path $RepoRoot 'assets') -Destination (Join-Path $AssetsDir 'assets') -Recurse -Force

Write-Host "1/6 Compiling Android resources..."
& $Aapt2 compile --dir (Join-Path $ScriptDir 'res') -o $CompiledResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

Write-Host "2/6 Linking APK & generating R.java..."
& $Aapt2 link `
    -o $BaseApk `
    -I $PlatformJar `
    --manifest (Join-Path $ScriptDir 'AndroidManifest.xml') `
    -A (Join-Path $BuildDir 'assets') `
    --java $GenJavaDir `
    --auto-add-overlay `
    $CompiledResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

Write-Host "3/6 Compiling Java sources..."
$JavaFiles = @(Get-ChildItem $GenJavaDir, (Join-Path $ScriptDir 'src') -Filter '*.java' -Recurse | ForEach-Object { $_.FullName })
& $Javac --release 11 -classpath $PlatformJar -d $ClassesDir @JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

Write-Host "4/6 Converting bytecode to DEX..."
$ClassFiles = @(Get-ChildItem $ClassesDir -Filter '*.class' -Recurse | ForEach-Object { $_.FullName })
$env:JAVA_HOME = $JavaHome
$env:PATH = "$(Join-Path $JavaHome 'bin');$env:PATH"
& $D8 --lib $PlatformJar --min-api 24 --output $DexDir @ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

# Add classes.dex to base.apk using .NET ZipFile
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$Zip = [System.IO.Compression.ZipFile]::Open($BaseApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    $DexFile = Join-Path $DexDir 'classes.dex'
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($Zip, $DexFile, 'classes.dex', [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
} finally {
    $Zip.Dispose()
}

Write-Host "5/6 Zipaligning APK..."
& $ZipAlign -f 4 $BaseApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

if (-not $KeystorePath) {
    $KeystorePath = Join-Path $BuildDir 'beta-debug.keystore'
    if (-not (Test-Path $KeystorePath)) {
        & $Keytool -genkeypair -v -keystore $KeystorePath -storepass $KeystorePass -alias $KeyAlias -keypass $KeystorePass -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Overdrive Ground Beta, O=tomiwebpro, C=DE" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
    }
}

Write-Host "6/6 Signing APK..."
& $ApkSigner sign --ks $KeystorePath --ks-pass "pass:$KeystorePass" --ks-key-alias $KeyAlias --key-pass "pass:$KeystorePass" --out $OutApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

& $ApkSigner verify --print-certs $OutApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

$SizeKB = [Math]::Round((Get-Item $OutApk).Length / 1KB, 1)
Write-Host "Built and verified $OutApk ($SizeKB KB)"
