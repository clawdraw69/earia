param([ValidateSet('auto','en','hu')][string]$Language = 'auto', [ValidateSet('auto','en','hu')][string]$DefaultLanguage = 'auto')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'launcher-i18n.ps1')
Set-Location -LiteralPath $PSScriptRoot
$configFile = Join-Path $PSScriptRoot 'config.json'
if (-not (Test-Path -LiteralPath $configFile)) { Copy-Item -LiteralPath 'config.example.json' -Destination $configFile }
if ($Language -eq 'auto') {
    try { $cfg = Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json } catch { $cfg = $null }
    $hasKey = [bool]$cfg.apiKeyEncrypted
    $saved = $cfg.language
    if ($hasKey -and $saved -in @('en', 'hu')) { $Language = $saved }
    elseif ($DefaultLanguage -in @('en', 'hu')) { $Language = $DefaultLanguage }
    elseif ($saved -in @('en', 'hu')) { $Language = $saved }
    elseif ((Get-Culture).Name -like 'hu*') { $Language = 'hu' }
    else { $Language = 'en' }
}
$env:EARIA_LANGUAGE = $Language
$env:EARIA_PORT = '43201'
$url = 'http://127.0.0.1:43201'
try { $status = Invoke-RestMethod -Uri "$url/api/status" -TimeoutSec 2; $running = $true } catch { $running = $false }
if (-not $running) {
    New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot 'logs') -Force | Out-Null
    Start-Process -FilePath (Join-Path $PSScriptRoot 'runtime\node.exe') -ArgumentList 'server.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PSScriptRoot 'logs\app.log') -RedirectStandardError (Join-Path $PSScriptRoot 'logs\app-error.log')
    for ($i = 0; $i -lt 40; $i++) { Start-Sleep -Milliseconds 250; try { $status = Invoke-RestMethod -Uri "$url/api/status" -TimeoutSec 2; $running = $true; break } catch {} }
    if (-not $running) { throw (Get-EariaText 'Az Earia nem indult el. Lasd logs\app-error.log.' 'Earia did not start. See logs\app-error.log.') }
}
$url += "?lang=$Language"
$edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft/Edge/Application/msedge.exe'
if (Test-Path -LiteralPath $edge) { Start-Process -FilePath $edge -ArgumentList "--app=$url" } else { Start-Process $url }
