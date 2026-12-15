#!/usr/bin/env bash
# MJG-090 — §11 monitoring probe kit.
#
# Read-only latency/health probes against a MjengoOS base URL, exit-coded so
# uptime wiring on launch day is a pre-built check, not live-authored bash.
#
#   exit 0        all checks passed
#   exit 1..N     number of breached checks (threshold breach => FAIL line)
#   exit 2        usage error (bad flags, missing curl/awk/sort)
#
# Never writes data anywhere: GET requests only, no temp files, no mutation
# probes, no fabricated authed results.

set -euo pipefail

# ─── Defaults (documented in usage) ──────────────────────────────────────────
SAMPLES=10          # --samples N       samples per probe (health AND landing)
MAX_HEALTH_MS=2000  # --max-health-ms X budget for the WORST health sample
MAX_P95_MS=3000     # --max-p95-ms Y    budget for the public landing p95
CURL_TIMEOUT=15     # hard per-request cap, seconds (fixed, not a flag)

BASE=""
FAILS=0

usage() {
  cat <<'EOF'
monitor-probe.sh — MJG-090 §11 monitoring probe kit (read-only, exit-coded)

Usage:
  scripts/monitor-probe.sh <base-url> [--samples N] [--max-health-ms X] [--max-p95-ms Y]

Arguments:
  <base-url>          e.g. http://localhost:3000 or https://mjengo.example
                      (trailing "/" is stripped)

Flags (with defaults):
  --samples N         samples per probe; the health probe and the public
                      landing probe each take N sequential GETs     (default: 10)
  --max-health-ms X   budget in ms for the WORST health sample        (default: 2000)
  --max-p95-ms Y      budget in ms for the public landing p95         (default: 3000)
  -h, --help          this help

What it does (all GET; it never writes data anywhere):
  0. Warm-up: one UNCOUNTED GET to /api and to / so dev-mode first-compile or
     platform cold-start does not pollute the measured budgets.
  1. Health probe: N sequential GETs <base>/api, per-sample latency via
     curl -w %{time_total}. Every sample must be HTTP 200 AND valid JSON with
     the "database" field truthy — src/app/api/route.ts only emits
     database:"connected" after a live DB round-trip, so each sample is a
     freshness check too. Reports min/median/max (median = middle sample, or
     floor(mean of the two middle samples) for even N; stats are computed over
     successful samples).
  2. Public p95: N GETs <base>/ (landing), latencies sorted with sort -n;
     p95 = sorted[ceil(0.95*N)] (1-based). Every sample must be HTTP 200.
  3. Per-sample table, explicit PASS/FAIL check lines, and a final summary
     line "MONITOR PASS <passed>/<total>". Exit code = number of breached
     checks (a health-max or p95 budget breach is a FAIL).
  4. Authed probes are HONEST env-gated stubs. Without MJENGO_MONITOR_COOKIE
     they print a SKIP line — dashboard latency, 429 budgets and session
     growth are NOT fabricated. With the cookie set, exactly one real GET
     <base>/api/dashboard is measured against the --max-p95-ms budget.
  5. JSON validation uses jq, falling back to python3, then to a grep
     heuristic (accepts only a non-empty string "database" value).

Environment:
  MJENGO_MONITOR_COOKIE  optional raw Cookie header value for the authed
                         dashboard probe (e.g. "mjengo_session=<token>"). Wire
                         post-deploy per docs/DEPLOYMENT.md.
EOF
}

die_usage() { echo "monitor-probe: $1 (see --help)" >&2; exit 2; }

fail() { echo "FAIL: $1"; FAILS=$((FAILS + 1)); }

# ─── Argument parsing ─────────────────────────────────────────────────────────
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help)       usage; exit 0 ;;
    --samples)       [ $# -ge 2 ] || die_usage "--samples needs a value";       SAMPLES="$2";       shift 2 ;;
    --max-health-ms) [ $# -ge 2 ] || die_usage "--max-health-ms needs a value"; MAX_HEALTH_MS="$2"; shift 2 ;;
    --max-p95-ms)    [ $# -ge 2 ] || die_usage "--max-p95-ms needs a value";    MAX_P95_MS="$2";    shift 2 ;;
    --*)             die_usage "unknown flag '$1'" ;;
    *)               if [ -n "$BASE" ]; then die_usage "unexpected extra argument '$1'"; fi
                     BASE="$1"; shift ;;
  esac
done

if [ -z "$BASE" ]; then usage >&2; die_usage "<base-url> is required"; fi
BASE="${BASE%/}"
[[ "$BASE" =~ ^https?:// ]]               || die_usage "base-url must start with http:// or https:// (got '$BASE')"
[[ "$SAMPLES" =~ ^[1-9][0-9]*$ ]]         || die_usage "--samples must be a positive integer (got '$SAMPLES')"
[[ "$MAX_HEALTH_MS" =~ ^[0-9]+$ ]]        || die_usage "--max-health-ms must be a non-negative integer (got '$MAX_HEALTH_MS')"
[[ "$MAX_P95_MS" =~ ^[0-9]+$ ]]           || die_usage "--max-p95-ms must be a non-negative integer (got '$MAX_P95_MS')"
command -v curl >/dev/null 2>&1           || die_usage "curl is required but not installed"
command -v awk  >/dev/null 2>&1           || die_usage "awk is required but not installed"
command -v sort >/dev/null 2>&1           || die_usage "sort is required but not installed"

# ─── JSON validation: jq -> python3 -> grep heuristic ────────────────────────
if command -v jq >/dev/null 2>&1; then
  VALIDATOR="jq"
elif command -v python3 >/dev/null 2>&1; then
  VALIDATOR="python3"
else
  VALIDATOR="grep-fallback"
fi

# db_field_ok — stdin: response body. Exit 0 iff valid JSON with the
# "database" field truthy (not null / "" / false). Field name read from
# src/app/api/route.ts — do not invent another.
db_field_ok() {
  case "$VALIDATOR" in
    jq)
      jq -e 'has("database") and (.database != null and .database != "" and .database != false)' >/dev/null 2>&1
      ;;
    python3)
      python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    sys.exit(1)
v = d.get("database") if isinstance(d, dict) else None
sys.exit(0 if v not in (None, "", False) else 1)' >/dev/null 2>&1
      ;;
    *)
      # Heuristic fallback (no JSON parser on the box): only a non-empty
      # string "database" value passes. Documented limitation.
      grep -Eq '"database"[[:space:]]*:[[:space:]]*"[^"]+"'
      ;;
  esac
}

# ─── HTTP GET helper ──────────────────────────────────────────────────────────
# perform_get <url> [extra curl args...] — sets R_CODE R_MS R_BODY.
# R_MS is empty when the transport itself failed; R_CODE is "000" then.
perform_get() {
  local url="$1"; shift
  local raw meta code t
  R_CODE="000"; R_MS=""; R_BODY=""
  if raw="$(curl -sS -m "$CURL_TIMEOUT" "$@" -w '\n%{http_code}\t%{time_total}' "$url" 2>/dev/null)"; then
    if [[ "$raw" == *$'\n'* ]]; then
      meta="${raw##*$'\n'}"
      R_BODY="${raw%$'\n'*}"
      code="${meta%%$'\t'*}"
      t="${meta##*$'\t'}"
      if [[ "$code" =~ ^[0-9]{3}$ && "$t" =~ ^[0-9]+([.][0-9]+)?$ ]]; then
        R_CODE="$code"
        R_MS="$(awk -v t="$t" 'BEGIN { printf "%.0f", t * 1000 }')"
      fi
    fi
  fi
}

# stats_from_sorted — stdin: latency integers sorted with sort -n.
# Prints: min median max p95 p95_index   (or "NA NA NA NA 0" with no input).
# p95 index = ceil(0.95*N), 1-based, clamped to [1,N].
stats_from_sorted() {
  awk '
    { v[NR] = $1 + 0 }
    function p95idx(m,   i) {
      i = int(0.95 * m)
      if (i < 0.95 * m) i++
      if (i < 1) i = 1
      if (i > m) i = m
      return i
    }
    END {
      if (NR == 0) { print "NA NA NA NA 0"; exit }
      if (NR % 2) med = v[int((NR + 1) / 2)]
      else        med = int((v[NR / 2] + v[NR / 2 + 1]) / 2)
      printf "%d %d %d %d %d\n", v[1], med, v[NR], v[p95idx(NR)], p95idx(NR)
    }'
}

sorted_ms() { printf '%s\n' "$@" | awk 'NF' | sort -n; }

# ─── Header ───────────────────────────────────────────────────────────────────
echo "== MJG-090 monitor-probe =="
echo "target: $BASE"
echo "samples: $SAMPLES per probe | budgets: health max <= ${MAX_HEALTH_MS}ms, public p95 <= ${MAX_P95_MS}ms"
echo "json validator: $VALIDATOR | mode: read-only GET (never writes)"

# ─── Warm-up (uncounted) ──────────────────────────────────────────────────────
perform_get "$BASE/api"; WARM_API_CODE="$R_CODE"; WARM_API_MS="$R_MS"
perform_get "$BASE/";    WARM_ROOT_CODE="$R_CODE"; WARM_ROOT_MS="$R_MS"
echo "warm-up (uncounted): /api -> ${WARM_API_CODE} (${WARM_API_MS:-na} ms) | / -> ${WARM_ROOT_CODE} (${WARM_ROOT_MS:-na} ms)"

# ─── Probe 1: health, N sequential GETs <base>/api ───────────────────────────
declare -a H_MS=() H_CODE=() H_STATUS=()
H_OK=0
for ((i = 1; i <= SAMPLES; i++)); do
  perform_get "$BASE/api"
  H_MS+=("$R_MS"); H_CODE+=("$R_CODE")
  if [ "$R_CODE" = "200" ] && printf '%s' "$R_BODY" | db_field_ok; then
    H_STATUS+=("ok")
    H_OK=$((H_OK + 1))
  else
    H_STATUS+=("FAIL")
    fail "health sample $i/$SAMPLES: HTTP ${R_CODE} — expected 200 + valid JSON + truthy database field"
  fi
done

# ─── Probe 2: public landing, N GETs <base>/ ─────────────────────────────────
declare -a P_MS=() P_CODE=() P_STATUS=()
P_OK=0
for ((i = 1; i <= SAMPLES; i++)); do
  perform_get "$BASE/"
  P_MS+=("$R_MS"); P_CODE+=("$R_CODE")
  if [ "$R_CODE" = "200" ]; then
    P_STATUS+=("ok")
    P_OK=$((P_OK + 1))
  else
    P_STATUS+=("FAIL")
    fail "public sample $i/$SAMPLES: HTTP ${R_CODE} — expected 200"
  fi
done

# ─── Per-sample table ────────────────────────────────────────────────────────
echo
echo "-- per-sample table (latency in ms) --"
printf '%7s %11s %7s %7s %11s %7s %7s\n' 'sample' 'health_ms' 'h_http' 'h_res' 'landing_ms' 'l_http' 'l_res'
for ((i = 1; i <= SAMPLES; i++)); do
  printf '%7s %11s %7s %7s %11s %7s %7s\n' \
    "$i" \
    "${H_MS[$((i - 1))]:-na}"   "${H_CODE[$((i - 1))]}" "${H_STATUS[$((i - 1))]}" \
    "${P_MS[$((i - 1))]:-na}"   "${P_CODE[$((i - 1))]}" "${P_STATUS[$((i - 1))]}"
done

# ─── Latency stats + threshold checks ────────────────────────────────────────
read -r H_MIN H_MED H_MAX _ _ <<< "$(sorted_ms "${H_MS[@]}" | stats_from_sorted)"
read -r P_MIN P_MED P_MAX P_P95 P_P95IDX <<< "$(sorted_ms "${P_MS[@]}" | stats_from_sorted)"
P95_TARGET_IDX=$(( (95 * SAMPLES + 99) / 100 ))   # ceil(0.95*N), 1-based

echo
echo "-- health latency ($H_OK/$SAMPLES samples ok) --"
echo "min=${H_MIN}ms median=${H_MED}ms max=${H_MAX}ms | budget applies to max (--max-health-ms ${MAX_HEALTH_MS})"
echo "-- public landing latency ($P_OK/$SAMPLES samples ok) --"
echo "min=${P_MIN}ms median=${P_MED}ms max=${P_MAX}ms p95=${P_P95}ms (sort -n idx ${P95_TARGET_IDX} = ceil(0.95*${SAMPLES})) | budget applies to p95 (--max-p95-ms ${MAX_P95_MS})"

echo
echo "-- threshold checks --"
if [ "$H_MAX" = "NA" ]; then
  fail "health max latency: no successful samples (budget ${MAX_HEALTH_MS}ms)"
elif [ "$H_MAX" -gt "$MAX_HEALTH_MS" ]; then
  fail "health max latency ${H_MAX}ms > budget ${MAX_HEALTH_MS}ms (--max-health-ms)"
else
  echo "PASS: health max latency ${H_MAX}ms <= budget ${MAX_HEALTH_MS}ms (--max-health-ms)"
fi
if [ "$P_P95" = "NA" ]; then
  fail "public p95: no successful samples (budget ${MAX_P95_MS}ms)"
elif [ "$P_P95" -gt "$MAX_P95_MS" ]; then
  fail "public p95 ${P_P95}ms > budget ${MAX_P95_MS}ms (--max-p95-ms)"
else
  echo "PASS: public p95 ${P_P95}ms <= budget ${MAX_P95_MS}ms (--max-p95-ms)"
fi

# ─── Authed probes: honest, env-gated stubs ──────────────────────────────────
AUTHED_CHECKS=0
echo
echo "-- authed probes --"
if [ -n "${MJENGO_MONITOR_COOKIE:-}" ]; then
  AUTHED_CHECKS=1
  perform_get "$BASE/api/dashboard" -H "Cookie: ${MJENGO_MONITOR_COOKIE}"
  if [ "$R_CODE" = "200" ]; then
    if [ -n "$R_MS" ] && [ "$R_MS" -le "$MAX_P95_MS" ]; then
      echo "PASS: authed GET $BASE/api/dashboard 200 in ${R_MS}ms <= budget ${MAX_P95_MS}ms (--max-p95-ms)"
    else
      fail "authed GET $BASE/api/dashboard latency ${R_MS:-na}ms > budget ${MAX_P95_MS}ms (--max-p95-ms)"
    fi
  else
    fail "authed GET $BASE/api/dashboard HTTP ${R_CODE} — expected 200 (is MJENGO_MONITOR_COOKIE a valid session for this deployment?)"
  fi
else
  echo "SKIP authed probes (dashboard latency, 429 budgets, session growth): require deployed session credentials — wire post-deploy per docs/DEPLOYMENT.md"
fi

# ─── Summary ─────────────────────────────────────────────────────────────────
TOTAL=$(( SAMPLES * 2 + 2 + AUTHED_CHECKS ))
PASSED=$(( TOTAL - FAILS ))
echo
if [ "$FAILS" -eq 0 ]; then
  echo "checks: ${PASSED}/${TOTAL} passed | exit 0"
else
  echo "checks: ${PASSED}/${TOTAL} passed, ${FAILS} breached | exit ${FAILS}"
fi
echo "MONITOR PASS ${PASSED}/${TOTAL}"
exit "$FAILS"
