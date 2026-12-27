#!/usr/bin/env bash
set -euo pipefail

DRIVER="${BACKEND_DRIVER:-mock}"
CONTAINER_NAME="${CONTAINER_NAME:-lodbod-web}"
PG_CONTAINER="${PG_CONTAINER:-lodbod-postgres}"
PG_USER="${PG_USER:-lodbod}"
PG_DB="${PG_DB:-lodbod}"
SAMPLES="${SAMPLES:-12}"
INTERVAL="${INTERVAL:-5}"
OUT_FILE="${OUT_FILE:-tests/perf/metrics-report.csv}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --driver) DRIVER="$2"; shift 2 ;;
    --container) CONTAINER_NAME="$2"; shift 2 ;;
    --pg-container) PG_CONTAINER="$2"; shift 2 ;;
    --samples) SAMPLES="$2"; shift 2 ;;
    --interval) INTERVAL="$2"; shift 2 ;;
    --out) OUT_FILE="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

parse_mem_mb() {
  local val="$1"
  awk -v v="$val" 'BEGIN {
    if (match(v, /([0-9.]+)[ ]*GiB/, m)) { printf "%.2f", m[1]*1024 }
    else if (match(v, /([0-9.]+)[ ]*MiB/, m)) { printf "%.2f", m[1] }
    else if (match(v, /([0-9.]+)[ ]*GB/, m))  { printf "%.2f", m[1]*1000 }
    else if (match(v, /([0-9.]+)[ ]*MB/, m))  { printf "%.2f", m[1] }
    else if (match(v, /([0-9.]+)[ ]*KiB/, m)) { printf "%.2f", m[1]/1024 }
    else { printf "0" }
  }'
}

echo "timestamp,driver,container,cpu_pct,mem_mb,mem_limit_mb,node_rss_mb,pg_pool_pct,pg_p95_ms" > "$OUT_FILE"

max_cpu=0
max_mem=0
max_pg_pool=0
max_pg_p95=0

echo "Collecting metrics for BACKEND_DRIVER=$DRIVER (container filter: '$CONTAINER_NAME', $SAMPLES samples @ ${INTERVAL}s)..."

for ((i=1; i<=SAMPLES; i++)); do
  ts="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  cpu_pct="0"
  mem_mb="0"
  limit_mb="0"
  node_rss_mb="0"
  pg_pool_pct="0"
  pg_p95_ms="0"
  c_name="not-running"

  stats_line="$(docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}' 2>/dev/null | grep "$CONTAINER_NAME" | head -n1 || true)"
  if [[ -n "$stats_line" ]]; then
    IFS='|' read -r c_name raw_cpu raw_mem <<< "$stats_line"
    cpu_pct="${raw_cpu%%%}"
    raw_used="${raw_mem%%/*}"
    raw_limit="${raw_mem##*/}"
    mem_mb="$(parse_mem_mb "$raw_used")"
    limit_mb="$(parse_mem_mb "$raw_limit")"

    rss_kb="$(docker exec "$c_name" sh -c "awk '/VmRSS/{print \$2}' /proc/1/status 2>/dev/null || echo 0" 2>/dev/null || echo 0)"
    if [[ "$rss_kb" =~ ^[0-9]+$ ]]; then
      node_rss_mb="$(awk -v k="$rss_kb" 'BEGIN { printf "%.2f", k/1024 }')"
    fi
  fi

  if [[ "$DRIVER" == "rust" ]]; then
    pg_pool_pct="$(docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$PG_DB" -t -A -c "SELECT COALESCE(ROUND(100.0 * (SELECT count(*) FROM pg_stat_activity WHERE state IS NOT NULL) / NULLIF(current_setting('max_connections')::numeric, 0), 2), 0);" 2>/dev/null || echo 0)"
    pg_p95_ms="$(docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "$PG_DB" -t -A -c "SELECT COALESCE(ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY mean_exec_time)::numeric, 2), 0) FROM pg_stat_statements WHERE calls > 0;" 2>/dev/null || echo 0)"
  fi

  max_cpu="$(awk -v a="$max_cpu" -v b="$cpu_pct" 'BEGIN { print (b+0 > a+0) ? b : a }')"
  max_mem="$(awk -v a="$max_mem" -v b="$mem_mb" 'BEGIN { print (b+0 > a+0) ? b : a }')"
  max_pg_pool="$(awk -v a="$max_pg_pool" -v b="$pg_pool_pct" 'BEGIN { print (b+0 > a+0) ? b : a }')"
  max_pg_p95="$(awk -v a="$max_pg_p95" -v b="$pg_p95_ms" 'BEGIN { print (b+0 > a+0) ? b : a }')"

  echo "$ts,$DRIVER,$c_name,$cpu_pct,$mem_mb,$limit_mb,$node_rss_mb,$pg_pool_pct,$pg_p95_ms" >> "$OUT_FILE"
  echo "[$i/$SAMPLES] CPU=${cpu_pct}% RAM=${mem_mb}MB NodeRSS=${node_rss_mb}MB PG_Pool=${pg_pool_pct}% PG_p95=${pg_p95_ms}ms"

  if [[ "$i" -lt "$SAMPLES" ]]; then
    sleep "$INTERVAL"
  fi
done

echo ""
echo "=== Threshold Summary ($DRIVER mode) ==="
echo "Peak Container CPU: ${max_cpu}% (threshold < 70%)"
echo "Peak Container RAM: ${max_mem} MB (threshold < 512 MB)"
if [[ "$DRIVER" == "rust" ]]; then
  echo "Peak PG Pool Saturation: ${max_pg_pool}% (threshold < 75%)"
  echo "Peak PG Query p95: ${max_pg_p95} ms (threshold < 50 ms)"
fi

fail=0
awk -v v="$max_cpu" 'BEGIN { exit (v+0 >= 70.0) ? 1 : 0 }' || { echo "FAIL: CPU >= 70%" >&2; fail=1; }
awk -v v="$max_mem" 'BEGIN { exit (v+0 >= 512.0) ? 1 : 0 }' || { echo "FAIL: RAM >= 512 MB" >&2; fail=1; }
if [[ "$DRIVER" == "rust" ]]; then
  awk -v v="$max_pg_pool" 'BEGIN { exit (v+0 >= 75.0) ? 1 : 0 }' || { echo "FAIL: PG Pool >= 75%" >&2; fail=1; }
  awk -v v="$max_pg_p95" 'BEGIN { exit (v+0 >= 50.0) ? 1 : 0 }' || { echo "FAIL: PG p95 >= 50 ms" >&2; fail=1; }
fi

exit "$fail"
