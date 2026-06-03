$ErrorActionPreference = "SilentlyContinue"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Starter = Join-Path $Root "start-viewer-server.ps1"
$LogDir = Join-Path $Root "logs"
$LogFile = Join-Path $LogDir "watcher.log"

if (-not (Test-Path $LogDir)) {
  New-Item -ItemType Directory -Path $LogDir | Out-Null
}

"$(Get-Date -Format s) watcher started" | Add-Content -Path $LogFile

while ($true) {
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Starter
  Start-Sleep -Seconds 60
}
