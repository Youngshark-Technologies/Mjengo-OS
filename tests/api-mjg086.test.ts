// MJG-086 — milestone forward-jump guard (regression suite).
//
// Self-contained bun:test journey against a REAL server (default :3111, the
// golden-suite orchestrator port; point MJENGO_API_BASE at any other boot).
// Fixed fixture emails → needs an isolated/fresh database per run.
//
// Basis (QA-SUPERVISOR seat + ENG-2 observation): milestone PATCH enforced
// only COMPLETED-terminality (MJG-051), so PENDING→COMPLETED skipped
// IN_PROGRESS — inconsistent with the guarded assignment FSM (MJG-032).
//
// Ratified machine (MJG-086): strictly forward PENDING → IN_PROGRESS →
// COMPLETED. Forward jumps + downgrades are authored 422s; COMPLETED stays
// terminal (MJG-051 message kept); idempotent same-status PATCHes stay 200
// (MJG-083 precedent); the MJG-076 milestone→site coupling is unaffected.
//
// Covers:
//   1. PENDING→COMPLETED jump → 422 authored message.
//   2. PENDING→PENDING idempotent 200; PENDING→IN_PROGRESS 200.
//   3. IN_PROGRESS→PENDING downgrade → 422; IN_PROGRESS self 200;
//      IN_PROGRESS→COMPLETED 200.
//   4. COMPLETED→PENDING / →IN_PROGRESS reopen → 422 (MJG-051 message);
//      COMPLETED→COMPLETED idempotent 200.
//   5. WORKER PATCH → 403 (MJG-075 gate intact); foreign-org id → 404
//      (cross-tenant indistinguishable).
//   6. MJG-076 coupling intact through guarded transitions: first
//      IN_PROGRESS flips PLANNING→ACTIVE; last completion flips site COMPLETED.

/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'

const BASE = process.env.MJENGO_API_BASE ?? 'http://localhost:3111'

type Jar = Record<string, string>
const jars: Record<string, Jar> = {
  owner: {},
  owner2: {},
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

const patch = (id: string | undefined, status: string, session: keyof typeof jars = 'owner') =>
  call(`/api/milestones/${id}`, { method: 'PATCH', body: { status }, session })

// Journey state shared across the ordered tests.
const S: {
  siteId?: string
  mA?: string
  mB?: string
  foreignMilestoneId?: string
} = {}

async function siteStatus(): Promise<string | undefined> {
  const r = await call('/api/sites', { session: 'owner' })
  expect(r.status).toBe(200)
  return (data(r) as Array<{ id: string; status: string }>).find((s) => s.id === S.siteId)?.status
}

describe('MJG-086 — milestone FSM forward-jump guard (isolated server)', () => {
  test('01 register constructors + add WORKER member (two register calls)', async () => {
    const owner = await call('/api/auth/register', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG086 Owner',
        email: 'mjg086-owner@mjengo-test.test',
        password: 'OwnerPass#2026!',
        organizationName: 'MJG086 Constructors',
      },
    })
    expect(owner.status).toBe(200)

    const owner2 = await call('/api/auth/register', {
      method: 'POST',
      session: 'owner2',
      body: {
        name: 'MJG086 Rival Owner',
        email: 'mjg086-rival@mjengo-test.test',
        password: 'OwnerPass#2026!',
        organizationName: 'MJG086 Rival Builders',
      },
    })
    expect(owner2.status).toBe(200)

    const worker = await call('/api/users', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG086 Worker',
        email: 'mjg086-worker@mjengo-test.test',
        password: 'WorkerPass#2026!',
        role: 'WORKER',
      },
    })
    expect(worker.status).toBe(201)
    const login = await call('/api/auth/login', {
      method: 'POST',
      session: 'worker',
      body: { email: 'mjg086-worker@mjengo-test.test', password: 'WorkerPass#2026!' },
    })
    expect(login.status).toBe(200)
  })

  test('02 seed: site PLANNING + three PENDING milestones', async () => {
    const site = await call('/api/sites', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG086 Tower', location: 'Nairobi, Test' },
    })
    expect(site.status).toBe(201)
    S.siteId = data(site)?.id

    for (const [key, name, order] of [
      ['mA', 'MJG086 Foundation', 1],
      ['mB', 'MJG086 Frame', 2],
    ] as const) {
      const m = await call('/api/milestones', {
        method: 'POST',
        session: 'owner',
        body: { siteId: S.siteId, name, order },
      })
      expect(m.status).toBe(201)
      expect(data(m)?.status).toBe('PENDING')
      S[key] = data(m)?.id
    }

    const rivalSite = await call('/api/sites', {
      method: 'POST',
      session: 'owner2',
      body: { name: 'MJG086 Rival Site', location: 'Mombasa, Test' },
    })
    expect(rivalSite.status).toBe(201)
    const foreign = await call('/api/milestones', {
      method: 'POST',
      session: 'owner2',
      body: { siteId: data(rivalSite)?.id, name: 'Rival milestone', order: 1 },
    })
    expect(foreign.status).toBe(201)
    S.foreignMilestoneId = data(foreign)?.id
  })

  test('03 MJG-086 #1: PENDING→COMPLETED jump → 422 authored; site stays PLANNING', async () => {
    const jump = await patch(S.mA, 'COMPLETED')
    expect(jump.status).toBe(422)
    expect(errMsg(jump)).toBe(
      'Invalid status transition from PENDING to COMPLETED — milestones move PENDING → IN_PROGRESS → COMPLETED',
    )
    expect(await siteStatus()).toBe('PLANNING')
  })

  test('04 MJG-086 #2: PENDING self 200; PENDING→IN_PROGRESS 200; site flips ACTIVE', async () => {
    const self = await patch(S.mA, 'PENDING')
    expect(self.status).toBe(200)
    expect(data(self)?.status).toBe('PENDING')

    const start = await patch(S.mA, 'IN_PROGRESS')
    expect(start.status).toBe(200)
    expect(data(start)?.status).toBe('IN_PROGRESS')
    expect(await siteStatus()).toBe('ACTIVE')
  })

  test('05 MJG-086 #3: IN_PROGRESS→PENDING downgrade 422; self 200; →COMPLETED 200', async () => {
    const down = await patch(S.mA, 'PENDING')
    expect(down.status).toBe(422)
    expect(errMsg(down)).toBe(
      'Invalid status transition from IN_PROGRESS to PENDING — milestones move PENDING → IN_PROGRESS → COMPLETED',
    )

    const self = await patch(S.mA, 'IN_PROGRESS')
    expect(self.status).toBe(200)

    const done = await patch(S.mA, 'COMPLETED')
    expect(done.status).toBe(200)
    expect(data(done)?.status).toBe('COMPLETED')
    // MJG-076 coupling: mB still open → site stays ACTIVE (never premature).
    expect(await siteStatus()).toBe('ACTIVE')
  })

  test('06 MJG-086 #4: COMPLETED is terminal (MJG-051 message) + idempotent 200', async () => {
    const reopenPending = await patch(S.mA, 'PENDING')
    expect(reopenPending.status).toBe(422)
    expect(errMsg(reopenPending)).toContain('terminal')

    const reopenProgress = await patch(S.mA, 'IN_PROGRESS')
    expect(reopenProgress.status).toBe(422)
    expect(errMsg(reopenProgress)).toContain(
      'Completed milestones are terminal and cannot be reopened',
    )

    const self = await patch(S.mA, 'COMPLETED')
    expect(self.status).toBe(200)
    expect(data(self)?.status).toBe('COMPLETED')
  })

  test('07 MJG-086 #5: WORKER PATCH → 403; foreign-org milestone id → 404', async () => {
    const workerTry = await patch(S.mB, 'IN_PROGRESS', 'worker')
    expect(workerTry.status).toBe(403)

    const foreign = await patch(S.foreignMilestoneId, 'IN_PROGRESS')
    expect(foreign.status).toBe(404)
    expect(errMsg(foreign)).toContain('Milestone not found')
  })

  test('08 MJG-086 #6: guarded completion still drives the site to COMPLETED', async () => {
    const start = await patch(S.mB, 'IN_PROGRESS')
    expect(start.status).toBe(200)
    const done = await patch(S.mB, 'COMPLETED')
    expect(done.status).toBe(200)
    expect(await siteStatus()).toBe('COMPLETED')
  })
})
