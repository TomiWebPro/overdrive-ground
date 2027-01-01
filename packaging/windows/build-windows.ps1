$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir '..\..')
$WwwDir = Join-Path $ScriptDir 'www'
$OutDir = Join-Path $ScriptDir 'out'
$DistDir = Join-Path $RepoRoot 'dist'
$OutExe = Join-Path $DistDir 'Overdrive-Ground-beta.exe'

if (Test-Path $WwwDir) { Remove-Item $WwwDir -Recurse -Force }
if (Test-Path $OutDir) { Remove-Item $OutDir -Recurse -Force }
New-Item -ItemType Directory -Path $WwwDir, $DistDir -Force | Out-Null

# Stage runtime web files directly into packaging/windows/www (bundled inside app.asar)
foreach ($f in @('index.html', 'style.css', 'game.js', 'scene.js', 'controls.js')) {
    Copy-Item (Join-Path $RepoRoot $f) -Destination $WwwDir -Force
}
Copy-Item (Join-Path $RepoRoot 'assets') -Destination (Join-Path $WwwDir 'assets') -Recurse -Force

Push-Location $ScriptDir
try {
    if (-not (Test-Path (Join-Path $ScriptDir 'node_modules'))) {
        & npm install
        if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
    }
    $env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
    & npx electron-builder --win portable --x64 --publish never
    if ($LASTEXITCODE -ne 0) { throw "electron-builder failed" }
} finally {
    Pop-Location
}

$BuiltExe = Join-Path $OutDir 'Overdrive-Ground-beta.exe'
if (-not (Test-Path $BuiltExe)) { throw "Expected EXE not found at $BuiltExe" }
Copy-Item $BuiltExe -Destination $OutExe -Force

# Clean temporary staged www copy so source files stay in one place
Remove-Item $WwwDir -Recurse -Force

$SizeMB = [Math]::Round((Get-Item $OutExe).Length / 1MB, 1)
Write-Host "Built standalone Electron EXE: $OutExe ($SizeMB MB)"
