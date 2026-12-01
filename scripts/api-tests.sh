#!/bin/bash
# MJG-020 — boot a REAL production server per suite file with an isolated
# SQLite DB, run EVERY tests/api-*.test.ts, tear everything down.
#
# Usage:  bun run test:api     (= bash scripts/api-tests.sh)
#
# MJG-083 wave (fix-wave integration): the suite grew from one golden-journey
# file to nine self-contained files (tests/api-mjg*.test.ts). Each file runs
# against its OWN fresh database and its OWN server boot, which isolates the
# in-memory rate-limit buckets (MJG-043) per file and keeps every file's
# journey deterministic regardless of file ordering.
#
# Guarantees:
#   - the dev server on :3000 is never touched
#   - every test database is created fresh and removed after its run
#   - any gate failure (parity, build, boot, health, tests) exits non-zero
#   - REPO root is auto-detected, so any worktree checkout can run this

set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" && cd "$REPO_ROOT"

echo "[api-tests] 0/5 schema parity gate (MJG-026)"
bun scripts/check-schema-parity.ts

PORT="${MJENGO_TEST_PORT:-3111}"
BASE="http://localhost:$PORT"
TEST_DB="$REPO_ROOT/db/api-test.db"

export DATABASE_URL="file:$TEST_DB"
export MJENGO_API_BASE="$BASE"

SERVER_PID=""

cleanup() {
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill -9 "$SERVER_PID" 2>/dev/null || true
  fi
  rm -f "$TEST_DB" "$TEST_DB-journal"
}
trap cleanup EXIT

echo "[api-tests] 1/5 fresh prisma client (MJG-067)"
bunx prisma generate --schema prisma/schema.prisma

echo "[api-tests] 2/5 production build (standalone)"
# `next build` directly (not `bun run build`): the package.json script's copy
# steps assume the main-checkout layout. Next 16 infers the workspace root
# ABOVE a worktree checkout and nests the standalone app under
# .next/standalone/<project-relative-path>/ — the runner locates server.js
# either way and performs the static/public copy itself.
bunx next build

SERVER_JS="$REPO_ROOT/.next/standalone/server.js"
if [ ! -f "$SERVER_JS" ]; then
  SERVER_JS="$(find "$REPO_ROOT/.next/standalone" -maxdepth 3 -name server.js -type f 2>/dev/null | head -1 || true)"
fi
if [ -z "$SERVER_JS" ] || [ ! -f "$SERVER_JS" ]; then
  echo "[api-tests] standalone server.js not found after build"
  exit 1
fi
APP_DIR="$(dirname "$SERVER_JS")"
rm -rf "$APP_DIR/.next/static"
cp -r "$REPO_ROOT/.next/static" "$APP_DIR/.next/static"
rm -rf "$APP_DIR/public"
cp -r "$REPO_ROOT/public" "$APP_DIR/public"

echo "[api-tests] 3/5 per-file suite loop (fresh DB + server per file)"
FAILED_FILE=""
for SUITE in "$REPO_ROOT"/tests/api-*.test.ts; do
  [ -f "$SUITE" ] || continue
  SUITE_NAME="$(basename "$SUITE")"

  rm -f "$TEST_DB" "$TEST_DB-journal"
  DATABASE_URL="file:$TEST_DB" bunx prisma db push --skip-generate >/dev/null

  PORT=$PORT HOSTNAME=127.0.0.1 NODE_ENV=production bun "$SERVER_JS" >api-test-server.log 2>&1 &
  SERVER_PID=$!

  healthy=0
  for i in $(seq 1 60); do
    if curl -sf -m 2 "$BASE/api" >/dev/null 2>&1; then healthy=1; break; fi
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      echo "[api-tests] server process died while booting for $SUITE_NAME — last log lines:"
      tail -20 api-test-server.log || true
      exit 1
    fi
    sleep 1
  done
  if [ "$healthy" -ne 1 ]; then
    echo "[api-tests] server never became healthy for $SUITE_NAME — last log lines:"
    tail -20 api-test-server.log || true
    exit 1
  fi

  echo "[api-tests] running $SUITE_NAME against $BASE"
  if ! bun test "$SUITE"; then
    echo "[api-tests] SUITE FAILED: $SUITE_NAME — last server log lines:"
    tail -20 api-test-server.log || true
    FAILED_FILE="$SUITE_NAME"
    break
  fi

  kill -9 "$SERVER_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
  SERVER_PID=""
  rm -f "$TEST_DB" "$TEST_DB-journal"
done

if [ -n "$FAILED_FILE" ]; then
  echo "[api-tests] 5/5 teardown (server killed, test DB removed)"
  echo "API TESTS FAILED — first failing suite: $FAILED_FILE"
  exit 1
fi

echo "[api-tests] 5/5 teardown (all servers killed, all test DBs removed)"
echo "API TESTS PASSED"
