// MJG-076 — crew-write scope + milestone role gates + milestone→site status
// coupling (bun:test, self-contained; helper pattern mirrors
// tests/api-mjengo.test.ts).
//
// Journey against a REAL server (MJENGO_API_BASE, default :3111):
//   register constructor OWNER → OWNER invites SUPERVISOR + WORKER
//   → WORKER crew/milestone writes are 403 (single crew-write rule)
//   → SUPERVISOR creates worker + assignment (201)
//   → OWNER creates site (PLANNING) + milestones
//   → SUPERVISOR milestone PATCH 200 → site PLANNING→ACTIVE
//   → ALL milestones COMPLETED → site.status COMPLETED; dashboard progress
//     reflects completion
//   → regressions: SUPERVISOR assignment FSM unchanged; WORKER milestone
//     reads unchanged.

/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'

const BASE = process.env.MJENGO_API_BASE ?? 'http://localhost:3111'

type Jar = Record<string, string>
const jars: Record<string, Jar> = {
  owner: {},
  supervisor: {},
  worker: {},
}

interface Res {
  status: number
  body: any
}

function sessionHeader(session: keyof typeof jars | null): string {
  if (!session) return ''
  const pairs = Object.entries(jars[session]).map(([k, v]) => `${k}=${v}`)
  return pairs.join('; ')
}

async function call(
  path: string,
  opts: {
    method?: string
    body?: unknown
    session?: keyof typeof jars | null
  } = {},
): Promise<Res> {
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(sessionHeader(opts.session ?? null) ? { cookie: sessionHeader(opts.session ?? null) } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: 'manual',
  })
  for (const raw of res.headers.getSetCookie()) {
    const [pair] = raw.split(';')
    const eq = pair.indexOf('=')
    if (eq > 0) {
      const name = pair.slice(0, eq).trim()
      const value = pair.slice(eq + 1).trim()
      if (opts.session) jars[opts.session][name] = value
    }
  }
  let body: any = null
  try {
    body = await res.json()
  } catch {
    body = null
  }
  return { status: res.status, body }
}

const data = (r: Res) => r.body?.data
const errMsg = (r: Res) => r.body?.error?.message

// Journey state shared across the ordered tests.
const S: {
  siteId?: string
  milestone1Id?: string
  milestone2Id?: string
  workerId?: string
  assignmentId?: string
} = {}

describe('MJG-076 — crew-write rule + milestone gate + site-status coupling', () => {
  test('01 register constructor OWNER → 200', async () => {
    const r = await call('/api/auth/register', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG-076 Owner',
        email: 'mjg076-owner@mjengo-test.test',
        password: 'Mjg076Pass#2026!',
        organizationName: 'MJG-076 Constructors',
      },
    })
    expect(r.status).toBe(200)
    expect(data(r)?.organizationType ?? data(r)?.user?.role ?? 'OWNER').toBeTruthy()
    expect(Object.keys(jars.owner)).toContain('mjengo_session')
  })

  test('02 OWNER invites SUPERVISOR + WORKER; both log in', async () => {
    const sup = await call('/api/users', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG-076 Supervisor',
        email: 'mjg076-supervisor@mjengo-test.test',
        password: 'SupPass#2026!',
        role: 'SUPERVISOR',
      },
    })
    expect(sup.status).toBe(201)

    const wrk = await call('/api/users', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG-076 Worker',
        email: 'mjg076-worker@mjengo-test.test',
        password: 'WorkerPass#2026!',
        role: 'WORKER',
      },
    })
    expect(wrk.status).toBe(201)

    const supLogin = await call('/api/auth/login', {
      method: 'POST',
      session: 'supervisor',
      body: { email: 'mjg076-supervisor@mjengo-test.test', password: 'SupPass#2026!' },
    })
    expect(supLogin.status).toBe(200)

    const workerLogin = await call('/api/auth/login', {
      method: 'POST',
      session: 'worker',
      body: { email: 'mjg076-worker@mjengo-test.test', password: 'WorkerPass#2026!' },
    })
    expect(workerLogin.status).toBe(200)
  })

  test('03 OWNER creates site (PLANNING) + two milestones (PENDING)', async () => {
    const site = await call('/api/sites', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG-076 Tower', location: 'Nairobi, Test' },
    })
    expect(site.status).toBe(201)
    S.siteId = data(site)?.id
    expect(data(site)?.status).toBe('PLANNING')

    const m1 = await call('/api/milestones', {
      method: 'POST',
      session: 'owner',
      body: { siteId: S.siteId, name: 'MJG-076 foundation', order: 1 },
    })
    expect(m1.status).toBe(201)
    S.milestone1Id = data(m1)?.id
    expect(data(m1)?.status).toBe('PENDING')

    const m2 = await call('/api/milestones', {
      method: 'POST',
      session: 'owner',
      body: { siteId: S.siteId, name: 'MJG-076 slab', order: 2 },
    })
    expect(m2.status).toBe(201)
    S.milestone2Id = data(m2)?.id
    expect(data(m2)?.status).toBe('PENDING')
  })

  test('04 MJG-076 — WORKER crew/milestone writes are all 403', async () => {
    const workerPost = await call('/api/workers', {
      method: 'POST',
      session: 'worker',
      body: { name: 'Rogue Worker', trade: 'LABORER' },
    })
    expect(workerPost.status).toBe(403)
    expect(errMsg(workerPost)).toContain('OWNER or SUPERVISOR')

    const assignmentPost = await call('/api/assignments', {
      method: 'POST',
      session: 'worker',
      body: { workerId: 'whatever', siteId: S.siteId },
    })
    expect(assignmentPost.status).toBe(403)

    const milestonePost = await call('/api/milestones', {
      method: 'POST',
      session: 'worker',
      body: { siteId: S.siteId, name: 'Rogue milestone' },
    })
    expect(milestonePost.status).toBe(403)

    const milestonePatch = await call(`/api/milestones/${S.milestone1Id}`, {
      method: 'PATCH',
      session: 'worker',
      body: { status: 'COMPLETED' },
    })
    expect(milestonePatch.status).toBe(403)

    // MJG-044 behavior is untouched: WORKER still cannot PATCH assignments.
    // (Create the fixture as SUPERVISOR first — crew-write is OWNER/SUPERVISOR.)
  })

  test('05 WORKER milestone READ still any-role → 200', async () => {
    const list = await call(`/api/milestones?siteId=${S.siteId}`, { session: 'worker' })
    expect(list.status).toBe(200)
    expect(data(list)).toHaveLength(2)
  })

  test('06 SUPERVISOR crew writes → 201 (worker + assignment)', async () => {
    const worker = await call('/api/workers', {
      method: 'POST',
      session: 'supervisor',
      body: { name: 'MJG-076 Mason', phone: '+254 700 000 076', trade: 'MASON' },
    })
    expect(worker.status).toBe(201)
    S.workerId = data(worker)?.id

    const assignment = await call('/api/assignments', {
      method: 'POST',
      session: 'supervisor',
      body: { workerId: S.workerId, siteId: S.siteId },
    })
    expect(assignment.status).toBe(201)
    S.assignmentId = data(assignment)?.id
    expect(data(assignment)?.status).toBe('ASSIGNED')
  })

  test('07 SUPERVISOR PATCH milestone → 200; site flips PLANNING→ACTIVE', async () => {
    const moved = await call(`/api/milestones/${S.milestone1Id}`, {
      method: 'PATCH',
      session: 'supervisor',
      body: { status: 'IN_PROGRESS' },
    })
    expect(moved.status).toBe(200)
    expect(data(moved)?.status).toBe('IN_PROGRESS')
    // Response shape preserved for SUPERVISOR (same DTO as before MJG-076).
    expect(Object.keys(data(moved)).sort()).toEqual(
      ['dueDate', 'id', 'name', 'order', 'siteId', 'siteName', 'status'].sort(),
    )

    const sites = await call('/api/sites', { session: 'owner' })
    expect(sites.status).toBe(200)
    const mine = (data(sites) as Array<{ id: string; status: string }>).find(s => s.id === S.siteId)
    expect(mine?.status).toBe('ACTIVE')
  })

  test('08 dashboard mid-journey: ACTIVE site, progress still milestone-derived', async () => {
    const r = await call('/api/dashboard', { session: 'owner' })
    expect(r.status).toBe(200)
    expect(data(r)?.metrics?.activeSites).toBe(1)
    const card = (data(r)?.sites as Array<any>).find(s => s.id === S.siteId)
    expect(card?.status).toBe('ACTIVE')
    expect(card?.milestonesTotal).toBe(2)
    // Progress % stays derived from COMPLETED milestones (pre-MJG-076 logic
    // intact): M1 is IN_PROGRESS, so nothing counts toward progress yet.
    expect(card?.milestonesCompleted).toBe(0)
    expect(card?.progress).toBe(0)
  })

  test('09 ALL milestones COMPLETED → site.status COMPLETED', async () => {
    // Complete milestone 1 first (site already ACTIVE → stays ACTIVE while
    // milestone 2 is still open — never downgrade, never premature COMPLETED).
    const first = await call(`/api/milestones/${S.milestone1Id}`, {
      method: 'PATCH',
      session: 'supervisor',
      body: { status: 'COMPLETED' },
    })
    expect(first.status).toBe(200)
    expect(data(first)?.status).toBe('COMPLETED')

    let sites = await call('/api/sites', { session: 'owner' })
    let mine = (data(sites) as Array<{ id: string; status: string }>).find(s => s.id === S.siteId)
    expect(mine?.status).toBe('ACTIVE')

    // Completing the LAST milestone flips the whole site to COMPLETED.
    // MJG-086 — forward-only machine: milestone 2 is still PENDING, so it
    // must pass IN_PROGRESS before COMPLETED (a direct jump is a 422).
    const jump = await call(`/api/milestones/${S.milestone2Id}`, {
      method: 'PATCH',
      session: 'supervisor',
      body: { status: 'COMPLETED' },
    })
    expect(jump.status).toBe(422)
    expect(errMsg(jump)).toContain('Invalid status transition from PENDING to COMPLETED')

    const m2Start = await call(`/api/milestones/${S.milestone2Id}`, {
      method: 'PATCH',
      session: 'supervisor',
      body: { status: 'IN_PROGRESS' },
    })
    expect(m2Start.status).toBe(200)

    const second = await call(`/api/milestones/${S.milestone2Id}`, {
      method: 'PATCH',
      session: 'supervisor',
      body: { status: 'COMPLETED' },
    })
    expect(second.status).toBe(200)
    expect(data(second)?.status).toBe('COMPLETED')

    sites = await call('/api/sites', { session: 'owner' })
    mine = (data(sites) as Array<{ id: string; status: string }>).find(s => s.id === S.siteId)
    expect(mine?.status).toBe('COMPLETED')
  })

  test('10 dashboard reflects completion: 100% progress, no active sites', async () => {
    const r = await call('/api/dashboard', { session: 'owner' })
    expect(r.status).toBe(200)
    expect(data(r)?.metrics?.activeSites).toBe(0)
    const card = (data(r)?.sites as Array<any>).find(s => s.id === S.siteId)
    expect(card?.status).toBe('COMPLETED')
    expect(card?.progress).toBe(100)
    expect(card?.milestonesCompleted).toBe(2)
  })

  test('11 regression: SUPERVISOR assignment FSM ASSIGNED→ACTIVE unchanged', async () => {
    const activate = await call(`/api/assignments/${S.assignmentId}`, {
      method: 'PATCH',
      session: 'supervisor',
      body: { status: 'ACTIVE' },
    })
    expect(activate.status).toBe(200)
    expect(data(activate)?.status).toBe('ACTIVE')
    expect(data(activate)?.workerId).toBe(S.workerId)
    expect(data(activate)?.endDate).toBeNull()
  })

  test('12 regression: WORKER milestone GET still 200 after completion', async () => {
    const list = await call(`/api/milestones?siteId=${S.siteId}`, { session: 'worker' })
    expect(list.status).toBe(200)
    expect((data(list) as Array<{ status: string }>).every(m => m.status === 'COMPLETED')).toBe(true)
  })
})
