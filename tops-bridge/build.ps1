# Compila OdisseyTopsBridge contra Paper, BK-Tops y LuckPerms.
# Uso: powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = "Stop"
$gradle = Join-Path $PSScriptRoot "gradlew.bat"
if (-not (Test-Path -LiteralPath $gradle)) {
    throw "No encuentro el Gradle Wrapper: $gradle"
}
& $gradle --no-daemon build
if ($LASTEXITCODE -ne 0) { throw "Gradle fallo con codigo $LASTEXITCODE" }
Get-Item (Join-Path $PSScriptRoot "OdisseyTopsBridge.jar") |
    Select-Object Name, Length, LastWriteTime | Format-Table -AutoSize
