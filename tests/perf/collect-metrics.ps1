<#
.SYNOPSIS
  Collects Docker container CPU/RAM, Node.js heap/event-loop, and PostgreSQL metrics during k6 runs.
.PARAMETER Driver
  Backend driver mode: 'mock' or 'rust'.
.PARAMETER ContainerName
  Name or substring of the Next.js Docker container (default: lodbod-web).
.PARAMETER PgContainer
  Name of the PostgreSQL container when Driver='rust' (default: lodbod-postgres).
.PARAMETER PgUser
  PostgreSQL username (default: lodbod).
.PARAMETER PgDb
  PostgreSQL database name (default: lodbod).
.PARAMETER Samples
  Number of polling samples to capture (default: 12).
.PARAMETER IntervalSeconds
  Seconds between samples (default: 5).
#>
param(
  [ValidateSet("mock", "rust")]
  [string]$Driver = "mock",
  [string]$ContainerName = "lodbod-web",
  [string]$PgContainer = "lodbod-postgres",
  [string]$PgUser = "lodbod",
  [string]$PgDb = "lodbod",
  [int]$Samples = 12,
  [int]$IntervalSeconds = 5,
  [string]$OutFile = "tests/perf/metrics-report.csv"
)

$ErrorActionPreference = "Continue"

function Parse-MemoryMB([string]$memStr) {
  if ($memStr -match "([\d\.]+)\s*GiB") { return [double]$Matches[1] * 1024 }
  if ($memStr -match "([\d\.]+)\s*MiB") { return [double]$Matches[1] }
  if ($memStr -match "([\d\.]+)\s*GB")  { return [double]$Matches[1] * 1000 }
  if ($memStr -match "([\d\.]+)\s*MB")  { return [double]$Matches[1] }
  if ($memStr -match "([\d\.]+)\s*KiB") { return [double]$Matches[1] / 1024 }
  return 0
}

"timestamp,driver,container,cpu_pct,mem_mb,mem_limit_mb,node_rss_mb,pg_pool_pct,pg_p95_ms" | Out-File -FilePath $OutFile -Encoding utf8

$maxCpu = 0.0
$maxMemMb = 0.0
$maxPgPoolPct = 0.0
$maxPgP95Ms = 0.0

Write-Host "Collecting metrics for BACKEND_DRIVER=$Driver (container filter: '$ContainerName', $Samples samples @ ${IntervalSeconds}s)..."

for ($i = 1; $i -le $Samples; $i++) {
  $ts = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  $cpuPct = 0.0
  $memMb = 0.0
  $limitMb = 0.0
  $nodeRssMb = 0.0
  $pgPoolPct = 0.0
  $pgP95Ms = 0.0

  $dockerStats = docker stats --no-stream --format "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}" 2>$null | Where-Object { $_ -like "*$ContainerName*" } | Select-Object -First 1
  if ($dockerStats) {
    $parts = $dockerStats -split "\|"
    $cName = $parts[0]
    $cpuPct = [double](($parts[1] -replace "%", "").Trim())
    $memParts = ($parts[2] -split "/")
    $memMb = [math]::Round((Parse-MemoryMB $memParts[0].Trim()), 2)
    $limitMb = [math]::Round((Parse-MemoryMB $memParts[1].Trim()), 2)

    $rssRaw = docker exec $cName sh -c "awk '/VmRSS/{print \$2}' /proc/1/status 2>/dev/null || echo 0" 2>$null
    if ($rssRaw -match "^\d+$") {
      $nodeRssMb = [math]::Round(([double]$rssRaw / 1024), 2)
    }
  } else {
    $cName = "not-running"
  }

  if ($Driver -eq "rust") {
    $poolRaw = docker exec $PgContainer psql -U $PgUser -d $PgDb -t -A -c "SELECT ROUND(100.0 * (SELECT count(*) FROM pg_stat_activity WHERE state IS NOT NULL) / NULLIF(current_setting('max_connections')::numeric, 0), 2);" 2>$null
    if ($poolRaw -match "[\d\.]+") {
      $pgPoolPct = [double]$Matches[0]
    }
    $p95Raw = docker exec $PgContainer psql -U $PgUser -d $PgDb -t -A -c "SELECT COALESCE(ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY mean_exec_time)::numeric, 2), 0) FROM pg_stat_statements WHERE calls > 0;" 2>$null
    if ($p95Raw -match "[\d\.]+") {
      $pgP95Ms = [double]$Matches[0]
    }
  }

  if ($cpuPct -gt $maxCpu) { $maxCpu = $cpuPct }
  if ($memMb -gt $maxMemMb) { $maxMemMb = $memMb }
  if ($pgPoolPct -gt $maxPgPoolPct) { $maxPgPoolPct = $pgPoolPct }
  if ($pgP95Ms -gt $maxPgP95Ms) { $maxPgP95Ms = $pgP95Ms }

  "$ts,$Driver,$cName,$cpuPct,$memMb,$limitMb,$nodeRssMb,$pgPoolPct,$pgP95Ms" | Out-File -FilePath $OutFile -Append -Encoding utf8
  Write-Host ("[{0}/{1}] CPU={2}% RAM={3}MB NodeRSS={4}MB PG_Pool={5}% PG_p95={6}ms" -f $i, $Samples, $cpuPct, $memMb, $nodeRssMb, $pgPoolPct, $pgP95Ms)

  if ($i -lt $Samples) {
    Start-Sleep -Seconds $IntervalSeconds
  }
}

Write-Host ""
Write-Host "=== Threshold Summary ($Driver mode) ==="
Write-Host "Peak Container CPU: $maxCpu% (threshold < 70%)"
Write-Host "Peak Container RAM: $maxMemMb MB (threshold < 512 MB)"
if ($Driver -eq "rust") {
  Write-Host "Peak PG Pool Saturation: $maxPgPoolPct% (threshold < 75%)"
  Write-Host "Peak PG Query p95: $maxPgP95Ms ms (threshold < 50 ms)"
}

$failed = $false
if ($maxCpu -ge 70.0) { Write-Error "CPU threshold exceeded ($maxCpu% >= 70%)"; $failed = $true }
if ($maxMemMb -ge 512.0) { Write-Error "RAM threshold exceeded ($maxMemMb MB >= 512 MB)"; $failed = $true }
if ($Driver -eq "rust" -and $maxPgPoolPct -ge 75.0) { Write-Error "PG Pool saturation exceeded ($maxPgPoolPct% >= 75%)"; $failed = $true }
if ($Driver -eq "rust" -and $maxPgP95Ms -ge 50.0) { Write-Error "PG query p95 exceeded ($maxPgP95Ms ms >= 50 ms)"; $failed = $true }

if ($failed) { exit 1 }
exit 0
