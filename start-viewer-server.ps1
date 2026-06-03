$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Port = 4173
$HealthUrl = "http://127.0.0.1:$Port/"
$LogDir = Join-Path $Root "logs"
$LogFile = Join-Path $LogDir "server.log"

if (-not (Test-Path $LogDir)) {
  New-Item -ItemType Directory -Path $LogDir | Out-Null
}

try {
  $response = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 3
  if ($response.StatusCode -eq 200) {
    exit 0
  }
} catch {
}

$node = (Get-Command node -ErrorAction Stop).Source
$out = Join-Path $LogDir "stdout.log"
$err = Join-Path $LogDir "stderr.log"

"$(Get-Date -Format s) starting server on port $Port" | Add-Content -Path $LogFile
Start-Process -FilePath $node -ArgumentList "server.js" -WorkingDirectory $Root -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err
