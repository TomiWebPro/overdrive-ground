$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir '..\..')
$BuildDir = Join-Path $RepoRoot 'build\windows'
$DistDir = Join-Path $RepoRoot 'dist'
$ZipPath = Join-Path $BuildDir 'www.zip'
$OutExe = Join-Path $DistDir 'Overdrive-Ground-beta.exe'
$IconPath = Join-Path $ScriptDir 'app.ico'
$LauncherCs = Join-Path $ScriptDir 'Launcher.cs'

$Csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $Csc)) {
    throw "csc.exe not found at $Csc"
}

if (Test-Path $BuildDir) { Remove-Item $BuildDir -Recurse -Force }
New-Item -ItemType Directory -Path $BuildDir -Force | Out-Null
New-Item -ItemType Directory -Path $DistDir -Force | Out-Null

# Stage only runtime game files into www.zip
$StageDir = Join-Path $BuildDir 'www'
New-Item -ItemType Directory -Path $StageDir -Force | Out-Null
$GameFiles = @('index.html', 'style.css', 'game.js', 'scene.js', 'controls.js')
foreach ($f in $GameFiles) {
    Copy-Item (Join-Path $RepoRoot $f) -Destination $StageDir -Force
}
Copy-Item (Join-Path $RepoRoot 'assets') -Destination (Join-Path $StageDir 'assets') -Recurse -Force

Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($StageDir, $ZipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)

$CscArgs = @(
    '/nologo',
    '/target:winexe',
    '/optimize+',
    '/platform:anycpu',
    "/out:$OutExe",
    "/win32icon:$IconPath",
    "/resource:$ZipPath,www.zip",
    '/reference:System.dll',
    '/reference:System.Windows.Forms.dll',
    '/reference:System.IO.Compression.dll',
    '/reference:System.IO.Compression.FileSystem.dll',
    $LauncherCs
)

& $Csc @CscArgs
if ($LASTEXITCODE -ne 0) {
    throw "csc.exe failed with exit code $LASTEXITCODE"
}

$SizeKB = [Math]::Round((Get-Item $OutExe).Length / 1KB, 1)
Write-Host "Built $OutExe ($SizeKB KB)"
