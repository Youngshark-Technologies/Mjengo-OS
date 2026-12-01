// Probe: list open PRs for the repo (state only). Token from GH_TOKEN env; never printed.
// Usage: GH_TOKEN=<token> bun scripts/gh-pr-probe.ts
// Uses global fetch (bun-native) — the node:https variant ran silently under bun.
const REPO = 'Youngshark-Technologies/Mjengo-OS'
const res = await fetch(`https://api.github.com/repos/${REPO}/pulls?state=open&per_page=20`, {
  headers: {
    'Authorization': `Bearer ${process.env.GH_TOKEN ?? ''}`,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'mjengo-release-bot',
  },
})
const arr = (await res.json().catch(() => [])) as Array<{ number: number; title: string; head: { ref: string }; base: { ref: string } }>
console.log(`status=${res.status} openPRs=${Array.isArray(arr) ? arr.length : 'n/a'}`)
for (const p of Array.isArray(arr) ? arr : []) console.log(`#${p.number} [${p.head.ref} -> ${p.base.ref}] ${p.title.slice(0, 90)}`)

export {}
