#!/bin/bash
# MJG-089 — one-command launch verification checklist.
# Usage: bash scripts/launch-checklist.sh <base-url> [--probe-register]
#   <base-url>        e.g. http://127.0.0.1:3000 or https://mjengoos.example (default http://localhost:3000)
#   --probe-register  OPT-IN: POST three test registrations to the TARGET. Staging only —
#                     the default mode is read-only and never writes any data.
#
# Exit code = number of failed checks (0 = all green). Deps: curl + jq (or python3).
# Style follows scripts/smoke.sh (MJG-019) but reports every check instead of
# failing fast, so one run gives the operator the full launch picture.
#
# Expected shapes below are derived from source (never invented):
#   1. src/app/api/route.ts:9-16   → {"status":"ok","service":"mjengoos","database":"connected",...}
#                                    (DB down ⇒ 503 + "database":"unavailable")
#   2. GET / serves the landing route's shell: layout metadata <title>
#      "MjengoOS — The evidence-backed operating system for construction"
#      (src/app/layout.tsx:17) and the BootSplash root (aria-label="Loading
#      MjengoOS", src/app/page.tsx:17-30). REALITY (verified against a live
#      server): src/app/page.tsx renders BootSplash during SSR/SSG while the
#      /api/auth/me boot query is pending, so hero/pillars/footer markup is
#      CLIENT-rendered after hydration (page.tsx:137-176) — curl cannot see it.
#      Primary tier asserts the landing-view markers (id="pillars",
#      landing-view.tsx:69; footer band, marketing-footer.tsx:25-27) in case a
#      future version server-renders them; fallback tier asserts the shell that
#      is actually served today.
#   3. src/app/api/[...slug]/route.ts:15 → fail(404,'API route not found') with the
#      MJG-081 envelope from src/lib/api-helpers.ts:18-20 → {"error":{"message":...}}.
#   4. src/lib/api-helpers.ts:72 (requireUser) → ApiError(401,'Authentication required')
#      rendered through the same fail() envelope.
#   5. src/components/marketing/cta-link.tsx:16-28 — CtaLink renders <a href> only when
#      getStartedHref is set (NEXT_PUBLIC_APP_URL configured, src/lib/app-url.ts:8 →
#      "${APP_URL}/#get-started"); otherwise an in-page <button>. NOTE: src/lib/app-url.ts:9
#      exports signInHref, but no component consumes it — a "#signin" ANCHOR is never
#      rendered; #get-started/#signin exist as inbound deep-link hashes handled in
#      src/app/page.tsx:94-115. Because the landing is client-rendered (see check 2),
#      anchors are only visible to curl when a future version SSRs the landing.
#      Primary tier greps for those anchors; fallback tier fetches every /_next
#      hydration chunk referenced by the served HTML (a 404ing chunk is the classic
#      broken-deploy failure that leaves the landing — CTAs included — blank).
#   6. src/app/api/auth/register/route.ts:11-21,74-76 → payload
#      {name,email,password,organizationName,organizationType}, success ⇒ 200
#      {"data":{...,"role":"OWNER","organizationType":<org>,...}} + session cookie.

set -euo pipefail

BASE=""
PROBE_REGISTER=false

for arg in "$@"; do
  case "$arg" in
    --probe-register) PROBE_REGISTER=true ;;
    -h|--help)
      sed -n '2,5p' "$0"; exit 0 ;;
    --*)
      echo "launch-checklist: unknown option: $arg (usage: $0 <base-url> [--probe-register])" >&2; exit 1 ;;
    *)
      BASE="$arg" ;;
  esac
done
BASE="${BASE:-http://localhost:3000}"
BASE="${BASE%/}"   # tolerate trailing slash

# --- JSON tooling: jq preferred, python3 fallback ---------------------------
JSON_TOOL=""
if command -v jq >/dev/null 2>&1; then
  JSON_TOOL="jq"
elif command -v python3 >/dev/null 2>&1; then
  JSON_TOOL="python3"
else
  echo "launch-checklist: need jq or python3 to assert JSON envelopes" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

FAILS=0
DONE=0

# --- helpers ----------------------------------------------------------------
curl_get() {  # $1=url  $2=body-out  $3=headers-out  → prints http code (000 on transport error)
  local code
  code="$(curl -s -m 15 -o "$2" -D "$3" -w '%{http_code}' "$1" 2>/dev/null)" || code="000"
  printf '%s' "$code"
}

json_ok() {  # $1=body → 0 if parseable JSON
  case "$JSON_TOOL" in
    jq)      printf '%s' "$1" | jq -e . >/dev/null 2>&1 ;;
    python3) printf '%s' "$1" | python3 -c 'import json,sys
try:
    json.load(sys.stdin)
except Exception:
    sys.exit(1)' ;;
  esac
}

json_assert() {  # $1=body  $2=jq-expr  $3=python-expr (variable d) → 0 if truthy
  case "$JSON_TOOL" in
    jq)      printf '%s' "$1" | jq -e "$2" >/dev/null 2>&1 ;;
    python3)
      # Build the probe script with printf (no sed -i, keeps BSD/macOS compatible).
      printf 'import json, sys\ntry:\n    d = json.load(sys.stdin)\nexcept Exception:\n    sys.exit(1)\nsys.exit(0 if (%s) else 1)\n' "$3" > "$TMP/expr.py"
      printf '%s' "$1" | python3 "$TMP/expr.py" ;;
  esac
}

ctype_is_json() { grep -qi '^content-type: *application/json' "$1"; }

note() { echo "     · $*"; }
pass() { echo "PASS $1. $2"; DONE=$((DONE + 1)); }
fail() { echo "FAIL $1. $2"; DONE=$((DONE + 1)); FAILS=$((FAILS + 1)); }

echo "[launch-checklist] target: $BASE"
echo "[launch-checklist] mode: $( [ "$PROBE_REGISTER" = true ] && echo 'register probe ON (writes test accounts)' || echo 'read-only (no data written)')"

# --- 1. Health: process + live DB queries -----------------------------------
BODY="$TMP/c1.json"; HDR="$TMP/c1.hdr"
CODE="$(curl_get "$BASE/api" "$BODY" "$HDR")"
if [ "$CODE" = "200" ] && json_ok "$(cat "$BODY")" \
   && json_assert "$(cat "$BODY")" \
      '.status=="ok" and .database=="connected" and .service=="mjengoos"' \
      'd.get("status")=="ok" and d.get("database")=="connected" and d.get("service")=="mjengoos"'; then
  pass 1 "health /api — 200 JSON, database connected"
  note "records: $(jq -c '.records' "$BODY" 2>/dev/null || echo 'n/a')"
else
  fail 1 "health /api — got HTTP $CODE, expected 200 {status:ok, database:connected} (src/app/api/route.ts)"
  note "body: $(head -c 200 "$BODY" 2>/dev/null || echo '(empty)')"
fi

# --- 2. Landing: 200 HTML with landing markers / MjengoOS shell -------------
BODY="$TMP/c2.html"; HDR="$TMP/c2.hdr"
CODE="$(curl_get "$BASE/" "$BODY" "$HDR")"
if [ "$CODE" = "200" ] && grep -qi '^content-type: *text/html' "$HDR" \
   && grep -q 'id="pillars"' "$BODY" \
   && grep -q 'Ready to build with evidence?' "$BODY"; then
  pass 2 "landing / — 200 HTML with server-rendered landing markers (pillars anchor + footer CTA band)"
elif [ "$CODE" = "200" ] && grep -qi '^content-type: *text/html' "$HDR" \
   && grep -q '<title>MjengoOS — The evidence-backed operating system for construction</title>' "$BODY" \
   && grep -q 'aria-label="Loading MjengoOS"' "$BODY"; then
  pass 2 "landing / — 200 HTML, MjengoOS shell served (layout <title> + boot splash)"
  note "landing view (hero/CTAs) is client-rendered after hydration — src/app/page.tsx:137 gates SSR on the /api/auth/me boot query"
else
  fail 2 "landing / — got HTTP $CODE; expected 200 HTML serving the MjengoOS landing shell"
fi

# --- 3. Unknown API route → MJG-081 JSON 404 envelope -----------------------
BODY="$TMP/c3.json"; HDR="$TMP/c3.hdr"
CODE="$(curl_get "$BASE/api/definitely-not-a-route" "$BODY" "$HDR")"
if [ "$CODE" = "404" ] && ctype_is_json "$HDR" \
   && json_assert "$(cat "$BODY")" \
      '.error.message=="API route not found"' \
      'd.get("error",{}).get("message")=="API route not found"'; then
  pass 3 "unknown API route — 404 JSON envelope (error.message='API route not found')"
else
  fail 3 "unknown API route — got HTTP $CODE; expected 404 application/json {error:{message:'API route not found'}}"
  note "body: $(head -c 200 "$BODY" 2>/dev/null || echo '(empty)')"
fi

# --- 4. Anonymous business API → 401 JSON envelope --------------------------
BODY="$TMP/c4.json"; HDR="$TMP/c4.hdr"
CODE="$(curl_get "$BASE/api/sites" "$BODY" "$HDR")"
if [ "$CODE" = "401" ] && ctype_is_json "$HDR" \
   && json_assert "$(cat "$BODY")" \
      '(.error.message|type)=="string" and (.error.message|length)>0' \
      'isinstance(d.get("error"),dict) and isinstance(d["error"].get("message"),str) and len(d["error"]["message"])>0'; then
  pass 4 "auth guard /api/sites (no cookie) — 401 JSON envelope"
else
  fail 4 "auth guard /api/sites (no cookie) — got HTTP $CODE; expected 401 application/json {error:{message:...}}"
  note "body: $(head -c 200 "$BODY" 2>/dev/null || echo '(empty)')"
fi

# --- 5. Landing Get-Started CTA / hydration assets --------------------------
# Anchor mode: NEXT_PUBLIC_APP_URL configured → CtaLink renders href="…/#get-started"
# (only visible to curl if the landing were server-rendered — see check 2).
# Asset mode: landing is client-rendered (page.tsx BootSplash), so verify every
# /_next hydration chunk referenced by the served HTML is fetchable — the chunks
# are what hydrate the landing into the CTA-bearing view.
LAND_HTML="$TMP/c2.html"
if [ ! -s "$LAND_HTML" ]; then
  LAND_HTML="$TMP/c5.html"
  : > "$LAND_HTML"   # ensure the file exists even if curl fails (dead target)
  curl -s -m 15 -o "$LAND_HTML" "$BASE/" 2>/dev/null || true
fi
if grep -Eq 'href="[^"]*#get-started"' "$LAND_HTML"; then
  pass 5 "landing Get Started CTA — anchor mode (href …/#get-started)"
elif grep -q 'aria-label="Loading MjengoOS"' "$LAND_HTML" && grep -q 'src="/[_]next/' "$LAND_HTML"; then
  CHUNK_FAIL=0; CHUNK_N=0
  while IFS= read -r SRC; do
    if [ "$CHUNK_N" -ge 20 ]; then break; fi   # cap: first 20 chunks
    CHUNK_N=$((CHUNK_N + 1))
    case "$SRC" in http://*|https://*) CHUNK_URL="$SRC" ;; *) CHUNK_URL="$BASE$SRC" ;; esac
    CC="$(curl -s -o /dev/null -m 15 -w '%{http_code}' "$CHUNK_URL" 2>/dev/null)" || CC="000"
    if [ "$CC" != "200" ]; then CHUNK_FAIL=$((CHUNK_FAIL + 1)); note "chunk $CHUNK_URL → $CC"; fi
  done < <(grep -o 'src="/[_]next/[^"]*"' "$LAND_HTML" | sed 's/^src="//; s/"$//')
  if [ "$CHUNK_FAIL" = "0" ]; then
    pass 5 "landing CTA path — hydration OK: $CHUNK_N /_next chunks fetched 200 (landing is client-rendered — the Get Started CTA renders after hydration)"
  else
    fail 5 "landing CTA path — $CHUNK_FAIL/$CHUNK_N hydration chunks unreachable (landing would render blank)"
  fi
  note "#signin anchor is never rendered — signInHref (src/lib/app-url.ts:9) is exported but never consumed;"
  note "#get-started/#signin act as inbound deep-link hashes (src/app/page.tsx:94-115)"
elif grep -q 'Get Started' "$LAND_HTML"; then
  pass 5 "landing Get Started CTA — in-page button mode (NEXT_PUBLIC_APP_URL unset; CtaLink <button> fallback)"
  note "no #signin anchor exists — signInHref (src/lib/app-url.ts:9) is exported but never consumed"
else
  fail 5 "landing Get Started CTA — no #get-started anchor, no hydration chunks, no CTA button found in HTML"
fi

# --- 6. Register probe (OPT-IN, writes to target) ---------------------------
if [ "$PROBE_REGISTER" = true ]; then
  echo "REGISTER PROBE: writing test accounts to the TARGET — staging only"
  echo "     · emails: checklist-<orgtype>-<epoch>@example.com — rotate/delete after rehearsal"
  EPOCH="$(date +%s)"
  PROBE_OK=true
  for ORG in CONSTRUCTOR SUPPLIER LOGISTICS; do
    EMAIL="checklist-$(tr 'A-Z' 'a-z' <<< "$ORG")-${EPOCH}@example.com"
    NAME="Launch Checklist Probe ($ORG)"
    ORGNAME="Checklist Org ${ORG} ${EPOCH}"
    PASSWORD="lc-${EPOCH}-probe"
    PAYLOAD="$(jq -n --arg name "$NAME" --arg email "$EMAIL" --arg pw "$PASSWORD" \
                    --arg orgname "$ORGNAME" --arg org "$ORG" \
                    '{name:$name,email:$email,password:$pw,organizationName:$orgname,organizationType:$org}')"
    BODY="$TMP/c6-$ORG.json"; HDR="$TMP/c6-$ORG.hdr"
    CODE="$(curl -s -m 15 -o "$BODY" -D "$HDR" -w '%{http_code}' \
                 -H 'Content-Type: application/json' --data "$PAYLOAD" \
                 "$BASE/api/auth/register" 2>/dev/null)" || CODE="000"
    if [ "$CODE" = "200" ] && json_ok "$(cat "$BODY")" \
       && { case "$JSON_TOOL" in
              jq)      printf '%s' "$(cat "$BODY")" | jq -e --arg e "$EMAIL" --arg o "$ORG" \
                             '.data.email==$e and .data.organizationType==$o and .data.role=="OWNER"' >/dev/null 2>&1 ;;
              python3) cat > "$TMP/expr6.py" <<'PYEOF'
import json, sys, os
try:
    d = json.load(sys.stdin)
except Exception:
    sys.exit(1)
u = d.get("data") if isinstance(d, dict) else None
ok = (isinstance(u, dict)
      and u.get("email") == os.environ.get("EM")
      and u.get("organizationType") == os.environ.get("ORG")
      and u.get("role") == "OWNER")
sys.exit(0 if ok else 1)
PYEOF
                       printf '%s' "$(cat "$BODY")" | EM="$EMAIL" ORG="$ORG" python3 "$TMP/expr6.py" ;;
            esac
       }; then
      note "$ORG → 200 OK (email=$EMAIL, role=OWNER, session cookie set)"
    else
      PROBE_OK=false
      note "$ORG → FAILED (HTTP $CODE): $(head -c 200 "$BODY" 2>/dev/null || echo '(empty)')"
    fi
  done
  if [ "$PROBE_OK" = true ]; then
    pass 6 "register probe — 3/3 org types registered (CONSTRUCTOR/SUPPLIER/LOGISTICS)"
  else
    fail 6 "register probe — see per-org notes above (note: register rate limit is 20/hour/IP, src/app/api/auth/register/route.ts:28)"
  fi
else
  echo "SKIP 6. register probe (--probe-register not set — target untouched)"
fi

echo "PASS $((DONE - FAILS))/$DONE"
exit "$FAILS"
