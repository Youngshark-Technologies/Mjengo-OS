#!/bin/bash
# MJG-088 — hosted-split deployment rehearsal rig (local, exit-coded).
#
# Proves the Vercel/Render split contract BEFORE a real deploy:
#   build A ("Render API sim")     — built with NO BACKEND_URL  → /api runs in-process
#   build B ("Vercel frontend sim")— built WITH BACKEND_URL=http://127.0.0.1:3201
#                                    → MJG-040: the /api proxy rewrite is inlined
#                                      into routes-manifest.json AT BUILD TIME
# All numbered checks hit :3200 (the split side) ONLY; nothing ever talks to
# :3201 directly except the rig's internal readiness probe (not a check).
#
# Ports: 3200 = frontend sim, 3201 = API sim.
# Scratch DBs (absolute file: URLs — relative file: resolves against prisma/
# per MJG-057): /tmp/mjengo-rig-api.db, /tmp/mjengo-rig-fe.db
#
# Usage: bash scripts/rehearse-hosted-split.sh
# Exit code = number of failed checks (0 = REHEARSAL PASS).

set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" && cd "$REPO_ROOT"

FE_PORT=3200            # "Vercel" frontend sim (split side — all checks go here)
API_PORT=3201           # "Render" API sim (unified build, /api in-process)
BACKEND_URL_VALUE="http://127.0.0.1:${API_PORT}"
FE_BASE="http://127.0.0.1:${FE_PORT}"
API_DB="/tmp/mjengo-rig-api.db"
FE_DB="/tmp/mjengo-rig-fe.db"
RIG_DIR="/tmp/mjengo-rig"
EPOCH="$(date +%s)"
RIG_EMAIL="rig-${EPOCH}@example.com"

TOTAL_CHECKS=6
FAILED=0

# ── check machinery ───────────────────────────────────────────────────────────
# Each numbered check emits exactly one PASS/FAIL line; exit code = FAIL count.
check() { # check "<name>" <command...>  (command must exit 0 to PASS)
  local name="$1"; shift
  if "$@"; then
    echo "PASS: $name"
  else
    echo "FAIL: $name"
    FAILED=$((FAILED + 1))
  fi
}

# ── cleanup: trap EXIT kills all child servers, backstop-kills port owners ───
API_PID=""
FE_PID=""
kill_port() { lsof -ti "tcp:$1" 2>/dev/null | xargs -r kill -9 2>/dev/null || true; }
cleanup() {
  [ -n "$API_PID" ] && kill -9 "$API_PID" 2>/dev/null || true
  [ -n "$FE_PID" ] && kill -9 "$FE_PID" 2>/dev/null || true
  kill_port "$API_PORT"
  kill_port "$FE_PORT"
  rm -rf "$RIG_DIR" "$API_DB" "$API_DB-journal" "$FE_DB" "$FE_DB-journal"
}
trap cleanup EXIT

echo "[rig] MJG-088 hosted-split rehearsal @ $REPO_ROOT"
echo "[rig] frontend sim :$FE_PORT | api sim :$API_PORT | scratch DBs $API_DB / $FE_DB"

# ── 0. preflight ──────────────────────────────────────────────────────────────
# MJG-040 hygiene: an env file exporting BACKEND_URL would poison build A
# (next build loads .env* files) and invalidate the whole A-vs-B contrast.
for f in .env .env.local .env.production .env.development; do
  if [ -f "$f" ] && grep -q '^BACKEND_URL' "$f" 2>/dev/null; then
    echo "[rig] ABORT: $f defines BACKEND_URL — would leak into build A. Remove it first."
    exit 99
  fi
done

echo "[rig] 1/7 install (frozen lockfile)"
bun install --frozen-lockfile

echo "[rig] 2/7 prisma client + scratch schemas (absolute file: URLs, MJG-057)"
bunx prisma generate --schema prisma/schema.prisma
rm -f "$API_DB" "$API_DB-journal" "$FE_DB" "$FE_DB-journal"
DATABASE_URL="file:$API_DB" bunx prisma db push --skip-generate >/dev/null
DATABASE_URL="file:$FE_DB" bunx prisma db push --skip-generate >/dev/null

# Staged standalone trees survive BOTH builds (the second build overwrites .next)
rm -rf "$RIG_DIR"
mkdir -p "$RIG_DIR"

detect_server_js() { # detect_server_js <out-var>  — Next 16 nests standalone
  # under .next/standalone/<project-relative-path>/ in worktrees; cribbed from
  # scripts/api-tests.sh.
  local out="$1" found=".next/standalone/server.js"
  [ -f "$found" ] || found="$(find .next/standalone -maxdepth 3 -name server.js -type f 2>/dev/null | head -1 || true)"
  if [ -z "$found" ] || [ ! -f "$found" ]; then
    echo "[rig] ABORT: standalone server.js not found after build"
    exit 1
  fi
  printf -v "$out" '%s' "$found"
}

stage_standalone() { # stage_standalone <dest-dir> — server.js + static + public
  local dest="$1" server_js app_dir link rel resolved
  detect_server_js server_js
  app_dir="$(dirname "$server_js")"
  rm -rf "$app_dir/.next/static"; cp -r .next/static "$app_dir/.next/static"
  rm -rf "$app_dir/public";       cp -r public      "$app_dir/public"
  rm -rf "$dest"; cp -a "$app_dir" "$dest"
  # Turbopack traces server externals into the standalone tree as RELATIVE
  # symlinks (e.g. .next/node_modules/@prisma/client-<hash> →
  # ../../../../../.wt/w1/node_modules/@prisma/client). Relocating the tree
  # changes the depth, so every symlink dangles and boot dies with
  # "Failed to load external module @prisma/client-<hash>: ENOENT". Repoint
  # each staged symlink at the ORIGINAL's absolute resolved target.
  while IFS= read -r -d '' link; do
    rel="${link#"$app_dir"}"
    resolved="$(readlink -m "$link")"
    ln -sfn "$resolved" "$dest$rel"
  done < <(find "$app_dir" -type l -print0)
}

# ── 1. build A: unified API sim — NO BACKEND_URL ─────────────────────────────
echo "[rig] 3/7 build A (no BACKEND_URL → /api serves in-process)"
unset BACKEND_URL || true
DATABASE_URL="file:$API_DB" bunx next build
stage_standalone "$RIG_DIR/api-app"
echo "[rig]    build A staged → $RIG_DIR/api-app"

# ── 2. build B: frontend sim — BACKEND_URL MUST be in the build env (MJG-040) ─
echo "[rig] 4/7 build B (BACKEND_URL=$BACKEND_URL_VALUE inlined at build time)"
BACKEND_URL="$BACKEND_URL_VALUE" DATABASE_URL="file:$FE_DB" bunx next build
stage_standalone "$RIG_DIR/fe-app"
echo "[rig]    build B staged → $RIG_DIR/fe-app"

# ── 3. MJG-040 bake evidence (gathered now, reported as check 6) ─────────────
BAKED_FILES="$(grep -rl "$BACKEND_URL_VALUE" "$RIG_DIR/fe-app" .next/routes-manifest.json 2>/dev/null || true)"
A_LEAK_FILES="$(grep -rl "$BACKEND_URL_VALUE" "$RIG_DIR/api-app" 2>/dev/null || true)"

# ── 4. boot both sims ────────────────────────────────────────────────────────
echo "[rig] 5/7 boot sims (killing any leftover listeners first)"
kill_port "$FE_PORT"; kill_port "$API_PORT"

PORT="$API_PORT" HOSTNAME=127.0.0.1 DATABASE_URL="file:$API_DB" NODE_ENV=production \
  bun "$RIG_DIR/api-app/server.js" >"$RIG_DIR/api-server.log" 2>&1 &
API_PID=$!
for _ in $(seq 1 60); do
  curl -sf -m 2 "http://127.0.0.1:$API_PORT/api" >/dev/null 2>&1 && break
  kill -0 "$API_PID" 2>/dev/null || { echo "[rig] ABORT: api sim died:"; tail -20 "$RIG_DIR/api-server.log"; exit 1; }
  sleep 1
done
curl -sf -m 2 "http://127.0.0.1:$API_PORT/api" >/dev/null || { echo "[rig] ABORT: api sim never healthy"; tail -20 "$RIG_DIR/api-server.log"; exit 1; }
echo "[rig]    api sim up on :$API_PORT (internal readiness probe — not a check)"

PORT="$FE_PORT" HOSTNAME=127.0.0.1 DATABASE_URL="file:$FE_DB" NODE_ENV=production \
  bun "$RIG_DIR/fe-app/server.js" >"$RIG_DIR/fe-server.log" 2>&1 &
FE_PID=$!
for _ in $(seq 1 60); do
  curl -sf -m 2 "$FE_BASE/" >/dev/null 2>&1 && break
  kill -0 "$FE_PID" 2>/dev/null || { echo "[rig] ABORT: frontend sim died:"; tail -20 "$RIG_DIR/fe-server.log"; exit 1; }
  sleep 1
done
curl -sf -m 2 "$FE_BASE/" >/dev/null || { echo "[rig] ABORT: frontend sim never healthy"; tail -20 "$RIG_DIR/fe-server.log"; exit 1; }
echo "[rig]    frontend sim up on :$FE_PORT — all checks below go through :$FE_PORT ONLY"

# ── 5. checks (every assertion via :3200, the split side) ────────────────────
echo "[rig] 6/7 checks through the split side (:$FE_PORT)"
BODY="$RIG_DIR/body"; HDR="$RIG_DIR/hdr"

# http_probe <path> [extra curl args...] — one atomic request: status code to
# stdout, body to $BODY, headers to $HDR (content-type on the next line).
http_probe() {
  local path="$1"; shift
  : >"$HDR"
  code="$(curl -s -m 15 -o "$BODY" -D "$HDR" -w '%{http_code}' "$@" "$FE_BASE$path")"
  ct="$(grep -i '^content-type:' "$HDR" | head -1 | tr -d '\r' || true)"
}

printf -- '-- CHECK 1: GET /api through frontend proxy -> API sim health + live DB\n'
http_probe /api
echo "   http=$code content-type=${ct#*: }"
check "1. health via split proxy: 200 + database connected" \
  bash -c "[ '$code' = 200 ] && jq -e '.status==\"ok\" and .database==\"connected\" and .service==\"mjengoos\"' '$BODY' >/dev/null"

printf -- '-- CHECK 2: GET / through frontend -> 200 HTML with landing marker\n'
http_probe /
echo "   http=$code content-type=${ct#*: }"
check "2. landing via split: 200 text/html containing hero marker 'Build with clarity'" \
  bash -c "[ '$code' = 200 ] && grep -qi 'text/html' <<<'$ct' && grep -q 'Build with clarity' '$BODY'"

printf -- '-- CHECK 3: GET /api/definitely-not-a-route -> MJG-081 JSON 404 envelope\n'
http_probe /api/definitely-not-a-route
echo "   http=$code content-type=${ct#*: } body=$(head -c 120 "$BODY")"
check "3. unmatched /api path: 404 JSON {error:{message}} (catch-all envelope)" \
  bash -c "[ '$code' = 404 ] && grep -qi 'application/json' <<<'$ct' && jq -e '.error.message==\"API route not found\"' '$BODY' >/dev/null"

printf -- '-- CHECK 4: GET /api/sites with no cookie -> 401 JSON envelope\n'
http_probe /api/sites
echo "   http=$code content-type=${ct#*: } body=$(head -c 120 "$BODY")"
check "4. unauthenticated /api/sites: 401 JSON {error:{message:'Authentication required'}}" \
  bash -c "[ '$code' = 401 ] && jq -e '.error.message==\"Authentication required\"' '$BODY' >/dev/null"

echo "-- CHECK 5: PROXY PROOF — register journey via :$FE_PORT lands in API sim DB"
register_code="$(curl -s -m 15 -o "$BODY" -D "$HDR" -w '%{http_code}' \
  -H 'content-type: application/json' \
  -d "$(jq -n --arg em "$RIG_EMAIL" --arg ep "$EPOCH" '{name:"Rig Bot",email:$em,password:"rig-password-123",organizationName:("Rig Org "+$ep),organizationType:"CONSTRUCTOR"}')" \
  "$FE_BASE/api/auth/register")"
set_cookie="$(grep -i '^set-cookie:' "$HDR" | head -1 | sed 's/^[Ss]et-[Cc]ookie:[[:space:]]*//' | tr -d '\r' || true)"
cookie_pair="${set_cookie%%;*}"
reg_email="$(jq -r '.data.email // empty' "$BODY" 2>/dev/null || true)"
echo "   register http=$register_code email=$reg_email cookie=${cookie_pair%%=*}=<redacted>"
me_code="$(curl -s -m 15 -o "$BODY" -w '%{http_code}' -H "Cookie: $cookie_pair" "$FE_BASE/api/auth/me")"
me_email="$(jq -r '.data.email // empty' "$BODY" 2>/dev/null || true)"
echo "   me http=$me_code email=$me_email"
# Cookie is Secure (NODE_ENV=production standalone) so it is replayed as an
# explicit Cookie header — curl would refuse to send Secure cookies over http.
check "5. proxy write+read journey: register→session cookie→me returns same email" \
  bash -c "[ '$register_code' = 200 ] && [ '$reg_email' = '$RIG_EMAIL' ] && [ -n '$cookie_pair' ] && [ '$me_code' = 200 ] && [ '$me_email' = '$RIG_EMAIL' ]"

echo "-- CHECK 6: MJG-040 — proxy rewrite baked at BUILD time"
echo "   baked into: $(echo "$BAKED_FILES" | tr '\n' ' ')"
echo "   build A (no BACKEND_URL) serves /api in-process; build B forwards /api → $BACKEND_URL_VALUE"
bake_ok() { [ -n "$BAKED_FILES" ] && [ -z "$A_LEAK_FILES" ]; }
check "6. MJG-040 bake proof: 127.0.0.1:3201 present in build B output, absent in build A" bake_ok

# ── 6. summary + exit code = failed-check count ──────────────────────────────
echo "[rig] 7/7 teardown via trap EXIT (kill sims, clear scratch DBs)"
if [ "$FAILED" -eq 0 ]; then
  echo "REHEARSAL PASS $((TOTAL_CHECKS - FAILED))/$TOTAL_CHECKS"
  exit 0
else
  echo "REHEARSAL FAIL $((TOTAL_CHECKS - FAILED))/$TOTAL_CHECKS ($FAILED failed)"
  exit "$FAILED"
fi
