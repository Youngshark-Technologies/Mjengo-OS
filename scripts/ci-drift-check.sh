#!/usr/bin/env bash
# MJG-091 — CI workflow drift check.
#
# CI (GitHub Actions) is dormant behind a billing lock; .github/workflows/ci.yml
# ships ready and must stay in sync with the repo it drives, so drift surfaces
# HERE instead of as a red CI on unlock day. Four checks:
#   [1/4] YAML parse  — python3 + PyYAML when available; otherwise a documented
#        regex/heuristic fallback (no packages are installed globally).
#   [2/4] Script existence — every repo script referenced from run: steps
#        (scripts/*.sh, scripts/*.ts), directly or one level deep through
#        package.json scripts (e.g. run: bun run test:api -> scripts/api-tests.sh).
#   [3/4] Toolchain parity — node-version / bun-version pins in the workflow vs
#        the package.json "engines" field (engines node >=20 vs ci node 18 = drift).
#   [4/4] Invocation support — flags passed to a referenced script must appear
#        in the script body; bun/npm/pnpm/yarn run targets must exist in
#        package.json scripts. Pragmatic by design: existence + obvious flag
#        mismatch, no deep CLI contract parsing.
#
# Usage: scripts/ci-drift-check.sh [workflow-path]
#   workflow-path defaults to .github/workflows/ci.yml resolved against the repo
#   root of the CURRENT working directory. An explicit path resolves against the
#   invocation cwd (absolute paths — e.g. a /tmp scratch copy for the mutation
#   proof — are used as-is); referenced scripts are always resolved against the
#   current repo root.
#
# Output: per-check PASS/DRIFT lines, final "CI-DRIFT PASS 4/4" (or FAIL n/4).
# Exit code: number of drifts found (0 = clean). Exit 2 = usage error
# (workflow or package.json not found) — distinct from a drift count.

set -euo pipefail

ARG_WORKFLOW="${1:-}"

REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"

WORKFLOW="${ARG_WORKFLOW:-.github/workflows/ci.yml}"
case "$WORKFLOW" in
  /*) ;; # absolute (e.g. /tmp scratch copy) — use as-is
  *)
    if [ -f "$PWD/$WORKFLOW" ]; then
      WORKFLOW="$PWD/$WORKFLOW"
    else
      WORKFLOW="$REPO_ROOT/$WORKFLOW"
    fi
    ;;
esac

cd "$REPO_ROOT"

DRIFTS=0
drift() { # drift "detail"  → increments the drift counter (== exit code)
  DRIFTS=$((DRIFTS + 1))
  printf '      DRIFT — %s\n' "$1"
}

if [ ! -f "$WORKFLOW" ]; then
  echo "FATAL: workflow not found: $WORKFLOW" >&2
  exit 2
fi
if [ ! -f "$REPO_ROOT/package.json" ]; then
  echo "FATAL: package.json not found under repo root: $REPO_ROOT" >&2
  exit 2
fi

# ----------------------------------------------------------------------------
# Parser discovery: PyYAML if importable, else documented regex fallback.
# ----------------------------------------------------------------------------
PARSER="regex-fallback"
PYVER=""
if command -v python3 >/dev/null 2>&1; then
  if python3 -c 'import yaml' >/dev/null 2>&1; then
    PARSER="pyyaml"
    PYVER="$(python3 -c 'import yaml; print(getattr(yaml, "__version__", "?"))')"
  fi
fi

YAML_OK=1
CHECKS_OK=0

echo "== MJG-091 CI drift check =="
echo "workflow : $WORKFLOW"
echo "repo root: $REPO_ROOT"
if [ "$PARSER" = "pyyaml" ]; then
  echo "parser   : PyYAML $PYVER"
else
  echo "parser   : regex fallback (python3/PyYAML unavailable — weaker structural validation, no install performed)"
fi
echo ""

# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------

# Print every run: payload from the workflow, one blob per step separated by a
# marker. PyYAML mode is exact; regex mode is the documented fallback (captures
# run: lines and their indented block bodies). If the strict parse failed, the
# regex mode is used anyway so checks 2-4 still analyse the raw text.
extract_runs() {
  if [ "$PARSER" = "pyyaml" ] && [ "$YAML_OK" -eq 1 ]; then
    python3 - "$WORKFLOW" 2>/dev/null <<'PYEOF'
import sys, yaml
doc = yaml.safe_load(open(sys.argv[1], encoding="utf-8"))
runs = []
for jobname, job in (doc.get("jobs") or {}).items():
    for step in ((job or {}).get("steps") or []):
        if isinstance(step, dict) and step.get("run") is not None:
            runs.append(str(step["run"]))
print("\n---RUNSTEP---\n".join(runs))
PYEOF
  else
    awk '
      {
        if ($0 ~ /^[ \t]*$/) { if (capture) print ""; next }
        ind = match($0, /[^ \t]/) - 1
      }
      /^[ \t]*-?[ \t]*run:/ {
        capture = 1; runind = ind
        sub(/^[ \t]*-?[ \t]*run:[ ]?/, "")
        print
        next
      }
      capture == 1 {
        if (ind <= runind) { capture = 0; next }
        print
      }
    ' "$WORKFLOW"
  fi
}

# package.json lookup, python3 if present, grep fallback otherwise.
pkg_json_str() { # $1 = dotted-ish simple key path: engines|scripts , $2 = field
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$1" "$2" <<'PYEOF' 2>/dev/null || true
import json, sys
try:
    pkg = json.load(open("package.json", encoding="utf-8"))
    v = pkg.get(sys.argv[1], {}).get(sys.argv[2], "")
except Exception:
    v = ""
if not isinstance(v, str):
    v = ""
print(v)
PYEOF
  else
    grep -oE "\"$2\"[[:space:]]*:[[:space:]]*\"[^\"]+\"" package.json \
      | head -1 \
      | sed -E "s/^\"$2\"[[:space:]]*:[[:space:]]*\"([^\"]+)\"$/\1/"
  fi
}

# ----------------------------------------------------------------------------
# [1/4] YAML parse
# ----------------------------------------------------------------------------
echo "[1/4] YAML parse"
before1=$DRIFTS
if [ "$PARSER" = "pyyaml" ]; then
  # Strict load: SafeLoader semantics + duplicate-mapping-key rejection (a
  # plain safe_load silently lets the later duplicate win, which can swallow a
  # step's run: line and hide drift).
  if ! YAML_ERR="$(python3 - "$WORKFLOW" <<'PYEOF' 2>&1
import sys, yaml

class StrictLoader(yaml.SafeLoader):
    pass


def _no_dup(loader, node, deep=False):
    loader.flatten_mapping(node)
    mapping = {}
    for k_node, v_node in node.value:
        key = loader.construct_object(k_node, deep=deep)
        if key in mapping:
            raise ValueError("duplicate mapping key: %r" % (key,))
        mapping[key] = loader.construct_object(v_node, deep=deep)
    return mapping


StrictLoader.add_constructor(
    yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, _no_dup)
yaml.load(open(sys.argv[1], encoding="utf-8"), Loader=StrictLoader)
PYEOF
  )"; then
    drift "PyYAML parse failed: ${YAML_ERR//$'\n'/ | }"
    YAML_OK=0
  fi
else
  # Documented fallback heuristics (structural only, NOT a real YAML parse):
  #   a. file non-empty, b. no tab indentation (invalid YAML), c. a top-level
  #   "jobs:" key exists, d. at least one run: step exists.
  fb_bad=""
  if [ ! -s "$WORKFLOW" ]; then fb_bad="file is empty"
  elif grep -q "$(printf '\t')" "$WORKFLOW"; then fb_bad="tab indentation found (invalid YAML)"
  elif ! grep -q '^jobs:' "$WORKFLOW"; then fb_bad="no top-level 'jobs:' key"
  elif ! grep -q 'run:' "$WORKFLOW"; then fb_bad="no 'run:' steps found"
  fi
  if [ -n "$fb_bad" ]; then
    drift "regex fallback validation failed: $fb_bad"
  fi
fi
if [ "$before1" -eq "$DRIFTS" ]; then
  if [ "$PARSER" = "pyyaml" ]; then
    echo "  PASS — safe_load succeeded (PyYAML $PYVER)"
  else
    echo "  PASS — fallback heuristics OK (non-empty, tab-free, jobs:/run: present)"
  fi
else
  echo "  DRIFT ($((DRIFTS - before1)) issue(s))"
fi
echo ""

# ----------------------------------------------------------------------------
# Extract run payloads (shared by checks 2 and 4)
# ----------------------------------------------------------------------------
RUNS="$(extract_runs)" || true

# Direct repo-script references from run: payloads.
DIRECT_REFS="$(printf '%s\n' "$RUNS" | grep -oE 'scripts/[A-Za-z0-9._/-]+' | sed -e 's/\.$//' | sort -u || true)"
# run-target names (bun run X / npm run X / pnpm|yarn run X) from run: payloads.
RUN_TARGETS="$(printf '%s\n' "$RUNS" | grep -oE '\b(bun|npm|pnpm|yarn) run [A-Za-z0-9:_-]+' | awk '{print $NF}' | sort -u || true)"

# One level of expansion: package.json scripts referenced by run targets may
# themselves invoke repo scripts (test:api -> bash scripts/api-tests.sh).
EXPANDED_REFS=""
while IFS= read -r t; do
  [ -n "$t" ] || continue
  val="$(pkg_json_str scripts "$t")"
  if [ -n "$val" ]; then
    found="$(printf '%s\n' "$val" | grep -oE 'scripts/[A-Za-z0-9._/-]+' | sed -e 's/\.$//' || true)"
    [ -z "$found" ] || EXPANDED_REFS="$(printf '%s\n%s\n' "$EXPANDED_REFS" "$found")"
  fi
done <<<"$RUN_TARGETS"
EXPANDED_REFS="$(printf '%s\n' "$EXPANDED_REFS" | sed -e '/^$/d' | sort -u || true)"

ALL_REFS="$( { printf '%s\n' "$DIRECT_REFS"; printf '%s\n' "$EXPANDED_REFS"; } | sed -e '/^$/d' -e 's/\.$//' | sort -u || true)"

# ----------------------------------------------------------------------------
# [2/4] Referenced-script existence
# ----------------------------------------------------------------------------
echo "[2/4] referenced-script existence"
before2=$DRIFTS
nfound=0
nmissing=0
while IFS= read -r ref; do
  [ -n "$ref" ] || continue
  origin="direct run: ref"
  if printf '%s\n' "$EXPANDED_REFS" | grep -qxF "$ref" && ! printf '%s\n' "$DIRECT_REFS" | grep -qxF "$ref"; then
    origin="via package.json scripts"
  fi
  if [ -f "$REPO_ROOT/$ref" ]; then
    nfound=$((nfound + 1))
    echo "  ok   — $ref ($origin)"
  else
    nmissing=$((nmissing + 1))
    drift "referenced script missing: $ref ($origin)"
  fi
done <<<"$ALL_REFS"
if [ "$before2" -eq "$DRIFTS" ]; then
  echo "  PASS — $nfound script ref(s) exist, $nmissing missing"
else
  echo "  DRIFT ($((DRIFTS - before2)) issue(s))"
fi
echo ""

# ----------------------------------------------------------------------------
# [3/4] Toolchain parity (workflow pins vs package.json engines)
# ----------------------------------------------------------------------------
echo "[3/4] toolchain parity (workflow vs package.json engines)"
before3=$DRIFTS
ENG_NODE="$(pkg_json_str engines node)"
ENG_BUN="$(pkg_json_str engines bun)"
echo "  info — package.json engines: node='${ENG_NODE:-<none>}' bun='${ENG_BUN:-<none>}'"

# setup steps present in the workflow (informational)
SETUPS="$(grep -E '^[[:space:]]*-?[[:space:]]*uses:' "$WORKFLOW" | sed -E 's/^[[:space:]]*-?[[:space:]]*uses:[[:space:]]*//' || true)"
while IFS= read -r s; do
  [ -n "$s" ] || continue
  echo "  info — setup step: $s"
done <<<"$SETUPS"

# node-version pins: scalar ("20"), quoted ('18'), or matrix ([18, 20]).
NODE_VERS="$(sed -n 's/.*node-version:[[:space:]]*//p' "$WORKFLOW" | grep -oE '[0-9]+' | sort -un || true)"
BUN_VERS="$(sed -n 's/.*bun-version:[[:space:]]*//p' "$WORKFLOW" | grep -oE '[0-9]+' | sort -un || true)"

REQ_NODE_MAJOR=""
[ -n "$ENG_NODE" ] && REQ_NODE_MAJOR="$(printf '%s' "$ENG_NODE" | grep -oE '[0-9]+' | head -1 || true)"
REQ_BUN_MAJOR=""
[ -n "$ENG_BUN" ] && REQ_BUN_MAJOR="$(printf '%s' "$ENG_BUN" | grep -oE '[0-9]+' | head -1 || true)"

if [ -n "$NODE_VERS" ]; then
  if [ -z "$REQ_NODE_MAJOR" ]; then
    echo "  note — workflow pins node-version ($(printf '%s ' $NODE_VERS | sed 's/ $//')) but package.json sets no engines.node — nothing to compare"
  fi
  while IFS= read -r nv; do
    [ -n "$nv" ] || continue
    if [ -n "$REQ_NODE_MAJOR" ] && [ "$nv" -lt "$REQ_NODE_MAJOR" ] 2>/dev/null; then
      drift "workflow node-version $nv < engines.node $ENG_NODE"
    else
      echo "  ok   — node-version $nv satisfies engines.node ${ENG_NODE:-<none>}"
    fi
  done <<<"$NODE_VERS"
else
  echo "  ok   — workflow pins no node-version; nothing conflicts with engines.node ${ENG_NODE:-<none>}"
fi

if [ -n "$BUN_VERS" ]; then
  while IFS= read -r bv; do
    [ -n "$bv" ] || continue
    if [ -n "$REQ_BUN_MAJOR" ] && [ "$bv" -lt "$REQ_BUN_MAJOR" ] 2>/dev/null; then
      drift "workflow bun-version $bv < engines.bun $ENG_BUN"
    else
      echo "  ok   — bun-version $bv satisfies engines.bun ${ENG_BUN:-<none>}"
    fi
  done <<<"$BUN_VERS"
else
  echo "  ok   — workflow pins no bun-version (setup-bun default); nothing conflicts with engines.bun ${ENG_BUN:-<none>}"
fi

if [ "$before3" -eq "$DRIFTS" ]; then
  echo "  PASS — toolchain consistent with engines"
else
  echo "  DRIFT ($((DRIFTS - before3)) issue(s))"
fi
echo ""

# ----------------------------------------------------------------------------
# [4/4] Invocation support (flags used vs script body; run targets exist)
# ----------------------------------------------------------------------------
echo "[4/4] invocation support (flags / run targets)"
before4=$DRIFTS

# a) every bun/npm/pnpm/yarn run target must exist in package.json scripts
while IFS= read -r t; do
  [ -n "$t" ] || continue
  val="$(pkg_json_str scripts "$t")"
  if [ -z "$val" ]; then
    drift "workflow invokes '$t' but package.json has no scripts.$t"
  else
    echo "  ok   — run target '$t' exists in package.json scripts"
  fi
done <<<"$RUN_TARGETS"

# b) flags passed to a referenced script must appear in the script body
while IFS= read -r ref; do
  [ -n "$ref" ] || continue
  f="$REPO_ROOT/$ref"
  [ -f "$f" ] || continue # missing files already counted in check 2 — no double counting
  invlines="$(printf '%s\n' "$RUNS" | grep -F -- "$ref" || true)"
  [ -n "$invlines" ] || continue
  flags="$(printf '%s\n' "$invlines" \
    | sed -e "s|$ref|@@REF@@|g" -e 's/#.*$//' \
    | sed "s/[[:space:]\"'=]/\n/g" \
    | grep -E '^[-]{1,2}[A-Za-z][A-Za-z0-9._-]*$' \
    | sort -u || true)"
  if [ -z "$flags" ]; then
    if grep -qiE '(^|[[:space:]#/*])usage:?' "$f" 2>/dev/null; then
      echo "  ok   — $ref invoked bare (no flags); usage documented in script"
    else
      echo "  ok   — $ref invoked bare (no flags); no flags to mismatch"
    fi
  else
    while IFS= read -r fl; do
      [ -n "$fl" ] || continue
      if grep -qF -- "$fl" "$f"; then
        echo "  ok   — $ref invoked with $fl; $fl appears in script"
      else
        drift "$ref invoked with $fl but the script never mentions $fl (flag mismatch)"
      fi
    done <<<"$flags"
  fi
done <<<"$ALL_REFS"

if [ "$before4" -eq "$DRIFTS" ]; then
  echo "  PASS — invocation modes supported"
else
  echo "  DRIFT ($((DRIFTS - before4)) issue(s))"
fi
echo ""

# ----------------------------------------------------------------------------
# Verdict — exit code = drift count
# ----------------------------------------------------------------------------
# per-check verdicts: beforeN vs DRIFTS snapshots taken around each check
ok1=1; [ "$before1" -ne "$DRIFTS" ] && ok1=0 || true
ok2=1; [ "$before2" -ne "$DRIFTS" ] && ok2=0 || true
ok3=1; [ "$before3" -ne "$DRIFTS" ] && ok3=0 || true
ok4=1; [ "$before4" -ne "$DRIFTS" ] && ok4=0 || true
CHECKS_OK=$((ok1 + ok2 + ok3 + ok4))
if [ "$DRIFTS" -gt 0 ]; then
  echo "CI-DRIFT FAIL ${CHECKS_OK}/4 (${DRIFTS} drift(s))"
else
  echo "CI-DRIFT PASS 4/4"
fi
exit "$DRIFTS"
