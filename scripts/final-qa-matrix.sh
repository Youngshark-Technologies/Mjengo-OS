#!/bin/bash
# Final multi-role QA matrix v2 against the PROVEN post-fix production build
# (ws/gate standalone @ dev tree; passed SQLite 9/9 + PG 49/49 gates).
# v1 bugs fixed: proper member-join flow (OWNER creates member, member logs in),
# JSON extraction via dict indexing, non-empty guards on all() assertions.
set -uo pipefail
GATE=/home/z/my-project/ws/gate
SERVER_JS="$GATE/.next/standalone/ws/gate/server.js"
DB=/tmp/agent-dbs/final-qa2.db
PORT=3411
BASE="http://localhost:$PORT"
J=/tmp/agent-dbs/final-qa2-jars
mkdir -p "$J" /tmp/agent-dbs
rm -f "$DB" "$DB-journal"; rm -f "$J"/*

cd "$GATE"
DATABASE_URL="file:$DB" bunx prisma db push --schema prisma/schema.prisma >/dev/null 2>&1 || { echo "FATAL db push"; exit 1; }

DATABASE_URL="file:$DB" PORT=$PORT HOSTNAME=127.0.0.1 NODE_ENV=production timeout 300 bun "$SERVER_JS" > /tmp/agent-dbs/final-qa2-server.log 2>&1 &
SPID=$!
for i in $(seq 1 40); do curl -sf -m 2 "$BASE/api" >/dev/null 2>&1 && break; sleep 1; done
curl -sf -m 2 "$BASE/api" >/dev/null 2>&1 || { echo "FATAL server boot"; tail -5 /tmp/agent-dbs/final-qa2-server.log; kill $SPID 2>/dev/null; exit 1; }

EP=0; TOT=0
check() { TOT=$((TOT+1)); if [ "$2" == "$3" ]; then echo "PASS $1"; else echo "FAIL $1 (expected=$2 actual=$3)"; EP=$((EP+1)); fi; }
jget() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)" 2>/dev/null; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

E=$(date +%s)
# ── OWNER registers org; creates WORKER member; worker logs in ──
curl -s -c "$J/owner" -H 'content-type: application/json' -X POST "$BASE/api/auth/register" \
  -d "{\"organizationName\":\"Athi River Works $E\",\"organizationType\":\"CONSTRUCTOR\",\"name\":\"Grace Wambui\",\"email\":\"v2o$E@test.ke\",\"password\":\"Str0ng!Pass1\",\"role\":\"OWNER\"}" >/dev/null
curl -s -b "$J/owner" -H 'content-type: application/json' -X POST "$BASE/api/users" \
  -d "{\"name\":\"Juma Kip\",\"email\":\"v2w$E@test.ke\",\"password\":\"Str0ng!Pass1\",\"role\":\"WORKER\"}" >/dev/null
curl -s -c "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/auth/login" \
  -d "{\"email\":\"v2w$E@test.ke\",\"password\":\"Str0ng!Pass1\"}" >/dev/null
curl -s -c "$J/suppl" -H 'content-type: application/json' -X POST "$BASE/api/auth/register" \
  -d "{\"organizationName\":\"Rift Valley Hardware $E\",\"organizationType\":\"SUPPLIER\",\"name\":\"Sam Kirui\",\"email\":\"v2s$E@test.ke\",\"password\":\"Str0ng!Pass1\",\"role\":\"OWNER\"}" >/dev/null
SUPPORG=$(curl -s -b "$J/suppl" "$BASE/api/auth/me" | jget "['data']['organizationId']")
curl -s -c "$J/logi" -H 'content-type: application/json' -X POST "$BASE/api/auth/register" \
  -d "{\"organizationName\":\"Rift Logistics $E\",\"organizationType\":\"LOGISTICS\",\"name\":\"Halima Yusuf\",\"email\":\"v2l$E@test.ke\",\"password\":\"Str0ng!Pass1\",\"role\":\"OWNER\"}" >/dev/null
check "owner session valid" 200 "$(code -b "$J/owner" "$BASE/api/auth/me")"
check "worker session valid" 200 "$(code -b "$J/worker" "$BASE/api/auth/me")"
WORKER_ROLE=$(curl -s -b "$J/worker" "$BASE/api/auth/me" | jget "['data']['role']")
check "worker role is WORKER" "WORKER" "$WORKER_ROLE"

OWNER="curl -s -b $J/owner"; WORKER="curl -s -b $J/worker"; SUPPL="curl -s -b $J/suppl"; LOGI="curl -s -b $J/logi"

# ── owner seeds ──
SITE=$($OWNER -H 'content-type: application/json' -X POST "$BASE/api/sites" -d '{"name":"Ruaraka Warehouse","location":"Ruaraka, Nairobi","startDate":"2026-03-15"}' | jget "['data']['id']")
$OWNER -H 'content-type: application/json' -X POST "$BASE/api/sites" -d '{"name":"Syokimau Depot","location":"Syokimau, Machakos"}' >/dev/null
check "site created" "True" "$( [ -n "$SITE" ] && echo True )"
CEM=$($OWNER -H 'content-type: application/json' -X POST "$BASE/api/materials" -d '{"name":"Cement BAG","unit":"BAG","unitCost":750}' | jget "['data']['id']")
check "material created" "True" "$( [ -n "$CEM" ] && echo True )"
$OWNER -H 'content-type: application/json' -X POST "$BASE/api/inventory/movements" -d "{\"siteId\":\"$SITE\",\"materialId\":\"$CEM\",\"type\":\"IN\",\"quantity\":200}" >/dev/null
MS=$($OWNER -H 'content-type: application/json' -X POST "$BASE/api/milestones" -d "{\"siteId\":\"$SITE\",\"name\":\"Foundation\"}" | jget "['data']['id']")
check "milestone created" "True" "$( [ -n "$MS" ] && echo True )"
SUPID=$($OWNER -H 'content-type: application/json' -X POST "$BASE/api/suppliers" -d "{\"name\":\"Rift Valley Hardware $E\",\"contactEmail\":\"v2s$E@test.ke\",\"phone\":\"0700000001\"}" | jget "['data']['id']")
# MJG-035 supplier-record linking: the CONSTRUCTOR links its supplier record to
# the partner ORG (without this the partner portal sees zero POs).
LINK=$($OWNER -H 'content-type: application/json' -X PATCH "$BASE/api/suppliers/$SUPID" -d "{\"partnerOrganizationId\":\"$SUPPORG\"}" | jget "['data']['partnerOrganizationId']")
check "supplier record linked to partner org" "$SUPPORG" "$LINK"
PO=$($OWNER -H 'content-type: application/json' -X POST "$BASE/api/purchase-orders" -d "{\"siteId\":\"$SITE\",\"supplierId\":\"$SUPID\",\"expectedDate\":\"2026-03-20\",\"items\":[{\"materialId\":\"$CEM\",\"quantity\":40,\"unitCost\":750}]}" | jget "['data']['id']")
$OWNER -H 'content-type: application/json' -X PATCH "$BASE/api/purchase-orders/$PO" -d '{"status":"SENT"}' >/dev/null
LOGI_ORG=$($LOGI "$BASE/api/auth/me" | jget "['data']['organizationId']")
$OWNER -H 'content-type: application/json' -X POST "$BASE/api/deliveries" -d "{\"siteId\":\"$SITE\",\"purchaseOrderId\":\"$PO\",\"supplierId\":\"$SUPID\",\"carrierOrganizationId\":\"$LOGI_ORG\",\"notes\":\"cargo run 1\",\"items\":[{\"materialId\":\"$CEM\",\"quantityDelivered\":40}]}" > /tmp/agent-dbs/v2-del.json
DELID=$(python3 -c "import json;print(json.load(open('/tmp/agent-dbs/v2-del.json'))['data']['id'])" 2>/dev/null)
check "delivery w/ carrier created" "True" "$( [ -n "$DELID" ] && echo True )"

echo "== MJG-075/076 worker write gates (expect 403) =="
check "worker POST /sites"           403 "$(code -b "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/sites" -d '{"name":"Hijack"}')"
check "worker PATCH /sites/id"       403 "$(code -b "$J/worker" -H 'content-type: application/json' -X PATCH "$BASE/api/sites/$SITE" -d '{"name":"H"}')"
check "worker POST /materials"       403 "$(code -b "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/materials" -d '{"name":"M2","unit":"BAG","unitCost":1}')"
check "worker POST /movements"       403 "$(code -b "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/inventory/movements" -d "{\"siteId\":\"$SITE\",\"materialId\":\"$CEM\",\"type\":\"IN\",\"quantity\":5}")"
check "worker POST /workers"         403 "$(code -b "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/workers" -d '{"name":"W","trade":"LABORER","dailyRate":100}')"
check "worker POST /assignments"     403 "$(code -b "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/assignments" -d "{\"workerId\":\"$SITE\",\"siteId\":\"$SITE\"}")"
check "worker POST /milestones"      403 "$(code -b "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/milestones" -d "{\"siteId\":\"$SITE\",\"name\":\"T\"}")"
check "worker PATCH /milestones/id"  403 "$(code -b "$J/worker" -H 'content-type: application/json' -X PATCH "$BASE/api/milestones/$MS" -d '{"status":"IN_PROGRESS"}')"
check "worker POST /purchase-orders" 403 "$(code -b "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/purchase-orders" -d "{\"siteId\":\"$SITE\",\"supplierId\":\"$SUPID\",\"items\":[]}")"
check "worker POST /payments"        403 "$(code -b "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/payments" -d "{\"purchaseOrderId\":\"$PO\",\"amount\":1,\"method\":\"MPESA\",\"reference\":\"R1\"}")"
check "worker POST /suppliers"       403 "$(code -b "$J/worker" -H 'content-type: application/json' -X POST "$BASE/api/suppliers" -d '{"name":"S2"}')"

echo "== MJG-077 worker read scope =="
check "worker GET /payments -> 403"  403 "$(code -b "$J/worker" "$BASE/api/payments")"
curl -s -b "$J/worker" "$BASE/api/users" > /tmp/agent-dbs/v2-users.json
check "worker /users: no email/role; names present" "True" "$(python3 -c "
import json;d=json.load(open('/tmp/agent-dbs/v2-users.json'));us=d['data']
print(len(us)>0 and all('name' in u and 'email' not in u and 'role' not in u for u in us))")"
curl -s -b "$J/worker" "$BASE/api/dashboard" > /tmp/agent-dbs/v2-dash.json
check "worker dash: financial keys stripped" "True" "$(python3 -c "
import json;d=json.load(open('/tmp/agent-dbs/v2-dash.json'));m=d['data']['metrics']
print(all(k not in m for k in ('monthlySpend','stockValue')))")"
curl -s -b "$J/worker" "$BASE/api/purchase-orders" > /tmp/agent-dbs/v2-pos.json
check "worker POs: no financial keys" "True" "$(python3 -c "
import json;d=json.load(open('/tmp/agent-dbs/v2-pos.json'))
bad=0
def walk(o):
    global bad
    if isinstance(o,dict):
        for k,v in o.items():
            if k in ('total','unitCost','amount'): bad+=1
            walk(v)
    elif isinstance(o,list):
        for x in o: walk(x)
walk(d); rows=d['data']; print(len(rows)>0 and bad==0)")"
check "owner dash: financial keys present" "True" "$(curl -s -b "$J/owner" "$BASE/api/dashboard" | python3 -c "
import json,sys;m=json.load(sys.stdin)['data']['metrics']
print('monthlySpend' in m and 'stockValue' in m)")"
check "owner payments list 200" 200 "$(code -b "$J/owner" "$BASE/api/payments")"

echo "== MJG-076 milestone->site coupling =="
SOF() { $OWNER "$BASE/api/sites" | python3 -c "import json,sys;d=json.load(sys.stdin);print([s['status'] for s in d['data'] if s['id']=='$SITE'][0])" 2>/dev/null; }
check "site starts PLANNING" "PLANNING" "$(SOF)"
$OWNER -o /dev/null -H 'content-type: application/json' -X PATCH "$BASE/api/milestones/$MS" -d '{"status":"IN_PROGRESS"}'
check "IN_PROGRESS -> site ACTIVE" "ACTIVE" "$(SOF)"
$OWNER -o /dev/null -H 'content-type: application/json' -X PATCH "$BASE/api/milestones/$MS" -d '{"status":"COMPLETED"}'
check "all completed -> site COMPLETED" "COMPLETED" "$(SOF)"
check "MJG-083 FIXED: COMPLETED site reopen via direct PATCH now blocked (422)" 422 "$(code -b "$J/owner" -H 'content-type: application/json' -X PATCH "$BASE/api/sites/$SITE" -d '{"status":"PLANNING"}')"

echo "== MJG-081 API consistency =="
check "405 is JSON envelope" "application/json" "$(curl -s -o /dev/null -D - -b "$J/owner" -X PUT "$BASE/api/sites" 2>/dev/null | rg -i '^content-type' | head -1 | cut -d: -f2 | tr -d ' \r' | cut -d';' -f1)"
check "404 unknown path is JSON" "application/json" "$(curl -s -o /dev/null -D - -b "$J/owner" "$BASE/api/definitely-not-a-route" 2>/dev/null | rg -i '^content-type' | head -1 | cut -d: -f2 | tr -d ' \r' | cut -d';' -f1)"
ED=$($OWNER -H 'content-type: application/json' -X POST "$BASE/api/purchase-orders" -d "{\"siteId\":\"$SITE\",\"supplierId\":\"$SUPID\",\"expectedDate\":\"2026-03-15\",\"items\":[{\"materialId\":\"$CEM\",\"quantity\":2,\"unitCost\":750}]}" | jget "['data']['expectedDate']")
check "date-only -> EAT midnight" "2026-03-14T21:00:00.000Z" "$ED"
check "partners: supplier browsing suppliers does NOT see itself" "0" "$($SUPPL "$BASE/api/partners?type=SUPPLIER" | python3 -c "
import json,sys;d=json.load(sys.stdin)['data']
print(len([p for p in d if p.get('name','').startswith('Rift Valley Hardware')]))")"
check "partners: constructor sees the supplier partner" "1" "$($OWNER "$BASE/api/partners?type=SUPPLIER" | python3 -c "
import json,sys;d=json.load(sys.stdin)['data']
print(len([p for p in d if p.get('name','').startswith('Rift Valley Hardware')]))")"

echo "== MJG-080 supplier shipment quantities =="
SPOID=$($SUPPL "$BASE/api/partner/purchase-orders" | jget "['data'][0]['id']")
check "supplier sees the SENT PO" "True" "$( [ -n "$SPOID" ] && echo True )"
check "shipment w/ items -> 201" 201 "$(code -b "$J/suppl" -H 'content-type: application/json' -X POST "$BASE/api/partner/purchase-orders/$SPOID/shipments" -d '{"carrierName":"Rift Logistics","trackingNo":"RV-42","items":[{"materialId":"'$CEM'","quantityDelivered":38}]}')"
check "over-delivery 10x exactly -> 201" 201 "$(code -b "$J/suppl" -H 'content-type: application/json' -X POST "$BASE/api/partner/purchase-orders/$SPOID/shipments" -d '{"carrierName":"Rift Logistics","items":[{"materialId":"'$CEM'","quantityDelivered":400}]}')"
LEG=$($SUPPL -H 'content-type: application/json' -X POST "$BASE/api/partner/purchase-orders/$SPOID/shipments" -d '{"carrierName":"Rift Logistics","quantity":9999}' | jget "['error']['message']")
check "legacy quantity authored msg" "Use items[] for per-line delivered quantities (MJG-080); a single quantity is not accepted" "$LEG"
BAD=$($SUPPL -H 'content-type: application/json' -X POST "$BASE/api/partner/purchase-orders/$SPOID/shipments" -d '{"carrierName":"Rift Logistics","items":[{"materialId":"nosuchmat","quantityDelivered":1}]}' | jget "['error']['message']")
check "unknown materialId authored 400" "400" "$([ -n "$BAD" ] && echo 400)"
CN=$($SUPPL -H 'content-type: application/json' -X POST "$BASE/api/partner/purchase-orders/$SPOID/shipments" -d '{"trackingNo":"X"}' | jget "['error']['message']")
check "missing carrierName authored" "carrierName is required" "$CN"
check "partner PO pagination header" "1" "$($SUPPL -o /dev/null -D - "$BASE/api/partner/purchase-orders?page=1&pageSize=5" 2>/dev/null | rg -i '^x-total-count' | head -1 | tr -dc '0-9')"
check "garbage pageSize -> 400" 400 "$(code -b "$J/suppl" "$BASE/api/partner/purchase-orders?page=1&pageSize=abc")"

echo "== MJG-079 logistics delivery-task DTO =="
curl -s -b "$J/logi" "$BASE/api/partner/delivery-tasks" > /tmp/agent-dbs/v2-tasks.json
check "tasks: non-empty, siteLocation + items[] present" "True" "$(python3 -c "
import json;d=json.load(open('/tmp/agent-dbs/v2-tasks.json'))['data']
print(len(d)>0 and all(t.get('siteLocation') and isinstance(t.get('items'),list) and len(t['items'])>0 for t in d))")"
check "tasks: no financial keys" "True" "$(python3 -c "
import json;d=json.load(open('/tmp/agent-dbs/v2-tasks.json'))['data']
bad=0
def walk(o):
    global bad
    if isinstance(o,dict):
        for k,v in o.items():
            if 'cost' in k.lower() or 'amount' in k.lower() or k.lower() in ('total','unitcost'): bad+=1
            walk(v)
    elif isinstance(o,list):
        for x in o: walk(x)
walk(d); print(len(d)>0 and bad==0)")"
check "tasks pagination slice + header" "True" "$(curl -s -o /tmp/agent-dbs/v2-tasks-p.json -D /tmp/agent-dbs/v2-tasks-p.h -b "$J/logi" "$BASE/api/partner/delivery-tasks?page=1&pageSize=1"; python3 -c "
import json;n=len(json.load(open('/tmp/agent-dbs/v2-tasks-p.json'))['data'])
h=[l for l in open('/tmp/agent-dbs/v2-tasks-p.h') if l.lower().startswith('x-total-count')]
print(n==1 and len(h)==1)")"

echo "== evidence segregation + DTO (MJG-078 support) =="
EVID=$($OWNER -H 'content-type: application/json' -X POST "$BASE/api/evidence" -d "{\"siteId\":\"$SITE\",\"title\":\"Slab pour photo\",\"description\":\"pour complete on zone A\"}" | jget "['data']['id']")
check "owner self-verify evidence -> 403" 403 "$(code -b "$J/owner" -H 'content-type: application/json' -X POST "$BASE/api/evidence/$EVID/verify" -d '{"decision":"VERIFIED"}')"
check "evidence DTO exposes reportedById" "True" "$($OWNER "$BASE/api/evidence" | python3 -c "
import json,sys;d=json.load(sys.stdin)['data']
print(len(d)>0 and all('reportedById' in e for e in d))")"

echo "== tenant isolation sanity =="
check "logistics sees exactly its own tasks (1)" "True" "$(curl -s -b "$J/logi" "$BASE/api/partner/delivery-tasks" | python3 -c "
import json,sys;d=json.load(sys.stdin)['data'];print(len(d)==1)")"
check "worker cross-org PATCH fails closed (role gate fires first)" 403 "$(code -b "$J/worker" -H 'content-type: application/json' -X PATCH "$BASE/api/sites/$SITE" -d '{"name":"x"}')"

kill $SPID 2>/dev/null
echo "=============================="
echo "TOTAL=$TOT FAILS=$EP"
