// Patch: correct MJG-074 evidence (stale-ref claims → execution truth) on the hygiene wave.
// Run from repo root on chore/hygiene-evidence-fix. Idempotent-safe via exact-once assertions; exits 1 if any anchor mismatches.
import { readFileSync, writeFileSync } from 'node:fs'

const files = ['issues/INDEX.md', 'worklog.md', 'docs/ENGINEERING_EXECUTION_REPORT.md']
for (const f of files) if (!readFileSync(f, 'utf8').includes('MJG-074')) { console.error(`ANCHOR FAIL: ${f} lacks MJG-074 (wrong branch?)`); process.exit(1) }

function replaceOnce(path: string, oldS: string, newS: string): void {
  const src = readFileSync(path, 'utf8')
  const n = src.split(oldS).length - 1
  if (n !== 1) { console.error(`ANCHOR FAIL (${path}): expected 1 occurrence, got ${n} for: ${oldS.slice(0, 60)}...`); process.exit(1) }
  writeFileSync(path, src.replace(oldS, newS))
  console.log(`patched ${path}: ${oldS.slice(0, 48)}...`)
}

// 1) Registry row
replaceOnce('issues/INDEX.md',
  '| MJG-074 | Post-release hygiene & close-out evidence refresh: push the dev history-bridge left unpushed after PR #416; prune remote non-permanent branches (release/* heads, legacy fix/vercel-build-script, closed dependabot head); bring §12 report + worklog current through PR #416; PR-state probe helper | DevOps/Docs | chore/post-release-hygiene | DONE |',
  '| MJG-074 | Post-release hygiene & close-out evidence refresh: repair sandbox-stripped origin remote config; verify (not assume) remote state via fetch+prune — remote already exactly {main, dev} (stale tracking refs had suggested drift); bring §12 report + worklog current through PR #416; PR-state probe helper | DevOps/Docs | chore/post-release-hygiene | DONE |')

// 2) Registry detail section (last section in file → replace from heading to EOF)
{
  const path = 'issues/INDEX.md'
  const src = readFileSync(path, 'utf8')
  const mark = '## MJG-074 — post-release hygiene & close-out evidence refresh (DONE — chore/post-release-hygiene)'
  const i = src.indexOf(mark)
  if (i < 0 || src.indexOf(mark, i + 1) >= 0) { console.error('ANCHOR FAIL: MJG-074 heading not unique'); process.exit(1) }
  if (!src.slice(i).includes('three loose ends')) { console.error('ANCHOR FAIL: stale detail text not found'); process.exit(1) }
  const detail = `${mark}
**Basis (resume probe 2026-12-01):** after OPEN-ISSUES-07's release (PR #416, merge \`aa0b15e\`) the close-out evidence had gone stale: §12 report + worklog stopped at PR #415 (wave-6 record) — the PR #416 release and wave-7 features were not yet reflected. The resume probes ALSO ran against STALE local remote-tracking refs and a STRIPPED remote config (\`git remote -v\` empty — daemon interference documented since MJG-047: config stripped, tracking refs left behind), so the first draft of this row wrongly reported the dev bridge "UNPUSHED" and 4 remote branches "to prune".
**Execution findings (fetch + API — the trustworthy sources):** remote \`dev\` was ALREADY at the bridge \`ed69ebf\` (SOP step 5's second push HAD executed); remote branches were ALREADY exactly \`{main, dev}\` — \`release/open-issues-06\`, \`release/open-issues-07\`, \`fix/vercel-build-script\`, \`dependabot/…\` existed only as leftover LOCAL tracking refs (all absent after \`git fetch --prune\`; open-PR probe = 0). The real defect was operational: \`origin\` re-added (\`https://github.com/Youngshark-Technologies/Mjengo-OS.git\`), after which the askpass push worked first try (credential intact, write scope proven).
**Fix:** remote config repaired; report §1/§2/§4/§6/§8/§9/§10/§11 refreshed (73 rows / 73 DONE / 0 OPEN; suite 49/49 · 358 assertions; PR #416 publication record); close-out worklog appended + this correction recorded BEFORE release (stale-ref claims never shipped); probe helper \`scripts/gh-pr-probe.ts\` tracked (fetch-based; token via GH_TOKEN env only; caught its own tsc module defect in-gate).
**Lesson:** judge remote state by \`git fetch --prune\` + API probes, never by local tracking refs — the daemon can desync them; verify committed trees after any HEAD anomaly (this wave survived two daemon HEAD-flips via exactly that discipline).
**Numbering note:** MJG-073 was reserved for health-endpoint enrichment and dropped on inspection (\`/api\` health is already DB-aware with 503-degraded, see worklog wave 7) — the number is intentionally unused.
**Owner:** DevOps/Docs PE. **Accept:** remote = exactly \`main\` + \`dev\` (verified); local/remote parity after release (\`git diff main dev\` empty); report/worklog current. **Verify:** post-release ref-checks + lint/tsc (docs-only wave; suite untouched — last full suite 49/49 · 358 assertions on the identical source tree, 2026-11-28).
`
  writeFileSync(path, src.slice(0, i) + detail)
  console.log('patched issues/INDEX.md: MJG-074 detail section rewritten')
}

// 3) Worklog: append execution-results entry (never rewrite shipped claims — append corrections)
{
  const path = 'worklog.md'
  const entry = `
---
Task ID: OPEN-ISSUES-07 (addendum 2 — hygiene execution results + stale-ref correction)
Agent: Staff Engineer (DevOps/Docs PE)
Task: Record the ACTUAL execution results of MJG-074. The addendum above was authored from STALE local remote-tracking refs before execution; per the no-fiction discipline, corrections ship BEFORE release.

Work Log:
- Origin remote config was GONE (\`git remote -v\` empty; daemon interference documented since MJG-047) while \`refs/remotes/origin/*\` survived as STALE snapshots → the addendum's "UNPUSHED dev bridge" and "4 remote branches to prune" findings were WRONG. Re-added \`origin\` (https://github.com/Youngshark-Technologies/Mjengo-OS.git).
- Truth via \`git fetch --prune\` + API: origin/dev was ALREADY at the bridge \`ed69ebf\` (SOP step 5's second push HAD executed); remote branches ALREADY exactly \`{main, dev}\` (\`release/open-issues-06\`, \`release/open-issues-07\`, \`fix/vercel-build-script\`, \`dependabot/…\` all absent on remote — only stale LOCAL tracking refs); open-PR probe = 0. Registry row + §12 report wording corrected in this wave BEFORE release.
- Pushes: askpass worked first try after the remote repair (credential intact, write scope proven) — \`dev\` FF \`ed69ebf..83f5fe5\`; release head \`release/post-release-hygiene\` pushed (\`--force-with-lease\` re-point at the corrected tree before PR).
- Post-merge hygiene reduced to: delete the used release head (remote + local) and keep the two-branch invariant — no legacy remote branches existed.
- Gates on the corrected tree: lint PASS, tsc PASS (docs-only; suite untouched — 49/49 · 358 assertions on the identical source tree, 2026-11-28).
- Daemon interference handling: two mid-edit HEAD-flips to main during this wave; committed trees verified intact (\`git show dev:<file>\`) and the edit re-applied on the temp branch — the "verify committed trees, not worktrees" discipline held.

Stage Summary:
- Registry 73/73 DONE, 0 OPEN (MJG-073 number intentionally unused). Remote = exactly \`main\` + \`dev\`; parity verified post-release; report/worklog current through PR #416 + this hygiene release. Remaining: Vercel/Render project connection + PAT rotation (product-owner actions, docs/DEPLOYMENT.md § Release SOP + env matrix).
`
  writeFileSync(path, readFileSync(path, 'utf8') + entry)
  console.log('patched worklog.md: addendum 2 appended')
}

// 4) Report corrections (3 spots)
replaceOnce('docs/ENGINEERING_EXECUTION_REPORT.md',
  '- **Post-release hygiene (MJG-074, this wave)** — dev history-bridge pushed; remote non-permanent branches pruned (both release heads, legacy `fix/vercel-build-script`, closed dependabot head — each deletion preceded by merge-ancestry verification, open-PR probe = 0); §12 report + worklog brought current.',
  '- **Post-release hygiene (MJG-074, this wave)** — sandbox-stripped `origin` remote config repaired (daemon interference; stale tracking refs had wrongly suggested an unpushed bridge + 4 remote branches to prune — truth via fetch+prune: remote was already exactly `{main, dev}`); §12 report + worklog brought current through PR #416; PR-state probe helper tracked. Lesson: judge remote state by fetch+API probes, never by stale refs.')
replaceOnce('docs/ENGINEERING_EXECUTION_REPORT.md',
  '- Remote branches: the two-permanent-branch invariant is enforced by MJG-074 hygiene — release heads and legacy branches pruned after merge-ancestry verification (`git merge-base --is-ancestor origin/<b> origin/main`); the dependabot head was confirmed closed via the API probe (`scripts/gh-pr-probe.ts`, 0 open PRs) before deletion.',
  '- Remote branches: verified exactly `{main, dev}` via `git fetch --prune` + API probe (`scripts/gh-pr-probe.ts`, 0 open PRs) — earlier "4 branches to prune" readings came from stale LOCAL tracking refs, not the remote; the used release head is deleted post-merge (MJG-074 hygiene keeps the invariant).')
replaceOnce('docs/ENGINEERING_EXECUTION_REPORT.md',
  '| Remote branch drift (release heads accumulate per release) | Process | MJG-074 hygiene: prune all non-permanent branches post-merge (ancestry-verified, open-PR probe first); target state = exactly `main` + `dev` |',
  '| Remote branch drift (release heads accumulate per release) | Process | MJG-074 hygiene: delete the used release head post-merge; verify state via `git fetch --prune` + API probe, never stale tracking refs; target state = exactly `main` + `dev` |')

console.log('ALL PATCHES OK')
