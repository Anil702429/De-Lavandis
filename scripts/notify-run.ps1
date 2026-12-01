# Sends due text messages (reminders) on Windows. Run it every 5 minutes with Task Scheduler
# (docs/cloudflare.md). It calls the site on this PC only; the secret is read from
# .env.local and never printed or put on a command line.
$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot '..\.env.local'
$line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*NOTIFY_CRON_SECRET\s*=' } | Select-Object -First 1
if (-not $line) { Write-Error 'NOTIFY_CRON_SECRET is not set in .env.local'; exit 1 }
$secret = ($line -replace '^\s*NOTIFY_CRON_SECRET\s*=\s*', '').Trim().Trim('"').Trim("'")
$result = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3000/api/notifications/run' `
  -Headers @{ Authorization = "Bearer $secret" } -TimeoutSec 60
Write-Output ("Text messages: sent {0}, failed {1}, not sent {2}, retrying {3}" -f $result.sent, $result.failed, $result.skipped, $result.retrying)
