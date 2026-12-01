// MJG-083 — site status terminality: a COMPLETED site (reached via the
// MJG-076 milestone→site coupling) cannot be reopened by a direct PATCH.
// Self-contained journey: register OWNER + WORKER, seed site + milestone,
// drive the coupling to COMPLETED, then assert:
//   - direct PATCH PLANNING on the COMPLETED site → 422 authored message
//   - idempotent PATCH status COMPLETED → 200 (no-op allowed)
//   - PATCHing OTHER fields (name) on a COMPLETED site still works
//   - non-terminal sites (PLANNING→ACTIVE) remain OWNER/SUPERVISOR decisions
//   - WORKER still 403 on any site PATCH (MJG-075 gate intact)
//   - cross-tenant PATCH still 404
/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'

const BASE = process.env.MJENGO_API_BASE ?? 'http://localhost:3111'

type Jar = Record<string, string>
const jars: Record<string, Jar> = { owner: {}, worker: {}, owner2: {} }

function sessionHeader(session: keyof typeof jars | null): string {
  if (!session) return ''
  return Object.entries(jars[session]).map(([k, v]) => `${k}=${v}`).join('; ')
}

async function call(
  path: string,
  opts: { method?: string; body?: unknown; session?: keyof typeof jars | null } = {},
): Promise<{ status: number; body: any }> {
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      'content-type': 'application/json',
      ...(opts.session ? { cookie: sessionHeader(opts.session) } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  let body: any = null
  try { body = await res.json() } catch { body = null }
  return { status: res.status, body }
}

const E = Date.now()
let seed = { siteId: '', milestoneId: '' }

describe('MJG-083 — COMPLETED site status terminality', () => {
  test('00 seed: owner + worker, site, milestone; drive coupling to COMPLETED', async () => {
    const reg = await call('/api/auth/register', {
      method: 'POST',
      body: {
        organizationName: `Terminal Guard ${E}`, organizationType: 'CONSTRUCTOR',
        name: 'Owner Ombati', email: `mjg083o${E}@test.ke`,
        password: 'Str0ng!Pass1', role: 'OWNER',
      },
      session: null,
    })
    expect(reg.status).toBe(200)
    // register sets the session cookie via Set-Cookie; fetch hides it, so use
    // the documented login round-trip to capture the session token:
    const login = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `mjg083o${E}@test.ke`, password: 'Str0ng!Pass1' }),
    })
    const rawCookie = login.headers.get('set-cookie') ?? ''
    jars.owner['mjengo_session'] = rawCookie.split(';')[0]?.split('=')[1] ?? ''
    expect(jars.owner['mjengo_session']).not.toBe('')

    // OWNER adds a WORKER member; worker logs in.
    const member = await call('/api/users', {
      method: 'POST',
      session: 'owner',
      body: { name: 'Juma K', email: `mjg083w${E}@test.ke`, password: 'Str0ng!Pass1', role: 'WORKER' },
    })
    expect(member.status).toBe(201)
    const wlogin = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `mjg083w${E}@test.ke`, password: 'Str0ng!Pass1' }),
    })
    const wCookie = wlogin.headers.get('set-cookie') ?? ''
    jars.worker['mjengo_session'] = wCookie.split(';')[0]?.split('=')[1] ?? ''

    // Second constructor org for tenancy.
    const reg2 = await call('/api/auth/register', {
      method: 'POST',
      body: {
        organizationName: `Terminal Guard 2 ${E}`, organizationType: 'CONSTRUCTOR',
        name: 'Other Owner', email: `mjg083x${E}@test.ke`,
        password: 'Str0ng!Pass1', role: 'OWNER',
      },
      session: null,
    })
    expect(reg2.status).toBe(200)
    const l2 = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `mjg083x${E}@test.ke`, password: 'Str0ng!Pass1' }),
    })
    const c2 = l2.headers.get('set-cookie') ?? ''
    jars.owner2['mjengo_session'] = c2.split(';')[0]?.split('=')[1] ?? ''

    const site = await call('/api/sites', {
      method: 'POST', session: 'owner',
      body: { name: 'Guarded Tower', location: 'Kilimani, Nairobi' },
    })
    expect(site.status).toBe(201)
    seed.siteId = site.body.data.id
    expect((site.body.data as { status: string }).status).toBe('PLANNING')

    const ms = await call('/api/milestones', {
      method: 'POST', session: 'owner',
      body: { siteId: seed.siteId, name: 'Substructure' },
    })
    expect(ms.status).toBe(201)
    seed.milestoneId = ms.body.data.id

    const p1 = await call(`/api/milestones/${seed.milestoneId}`, {
      method: 'PATCH', session: 'owner', body: { status: 'IN_PROGRESS' },
    })
    expect(p1.status).toBe(200)
    // list-only contract: site status is read via GET /api/sites (no detail GET)
    const s1 = await call('/api/sites', { session: 'owner' })
    expect(
      (s1.body.data as Array<{ id: string; status: string }>).find(x => x.id === seed.siteId)?.status,
    ).toBe('ACTIVE')

    const p2 = await call(`/api/milestones/${seed.milestoneId}`, {
      method: 'PATCH', session: 'owner', body: { status: 'COMPLETED' },
    })
    expect(p2.status).toBe(200)
    const s2 = await call('/api/sites', { session: 'owner' })
    expect(
      (s2.body.data as Array<{ id: string; status: string }>).find(x => x.id === seed.siteId)?.status,
    ).toBe('COMPLETED')
  })

  test('01 direct PATCH cannot reopen a COMPLETED site (422 authored)', async () => {
    const res = await call(`/api/sites/${seed.siteId}`, {
      method: 'PATCH', session: 'owner', body: { status: 'PLANNING' },
    })
    expect(res.status).toBe(422)
    expect(res.body.error.message).toContain('COMPLETED')
    expect(res.body.error.message).toContain('terminal')
  })

  test('02 idempotent status COMPLETED patch stays 200', async () => {
    const res = await call(`/api/sites/${seed.siteId}`, {
      method: 'PATCH', session: 'owner', body: { status: 'COMPLETED' },
    })
    expect(res.status).toBe(200)
    expect((res.body.data as { status: string }).status).toBe('COMPLETED')
  })

  test('03 non-status fields remain editable on a COMPLETED site', async () => {
    const res = await call(`/api/sites/${seed.siteId}`, {
      method: 'PATCH', session: 'owner', body: { location: 'Kilimani, Nairobi (updated)' },
    })
    expect(res.status).toBe(200)
    expect((res.body.data as { location: string }).location).toContain('updated')
    const s = await call('/api/sites', { session: 'owner' })
    expect(
      (s.body.data as Array<{ id: string; status: string }>).find(x => x.id === seed.siteId)?.status,
    ).toBe('COMPLETED')
  })

  test('04 non-terminal transitions remain OWNER/SUPERVISOR decisions', async () => {
    const s2 = await call('/api/sites', {
      method: 'POST', session: 'owner',
      body: { name: 'Open Site', location: 'Lavington, Nairobi' },
    })
    expect(s2.status).toBe(201)
    const openId = s2.body.data.id
    const toActive = await call(`/api/sites/${openId}`, {
      method: 'PATCH', session: 'owner', body: { status: 'ACTIVE' },
    })
    expect(toActive.status).toBe(200)
    expect((toActive.body.data as { status: string }).status).toBe('ACTIVE')
    const toHold = await call(`/api/sites/${openId}`, {
      method: 'PATCH', session: 'owner', body: { status: 'ON_HOLD' },
    })
    expect(toHold.status).toBe(200)
    const backToPlanning = await call(`/api/sites/${openId}`, {
      method: 'PATCH', session: 'owner', body: { status: 'PLANNING' },
    })
    expect(backToPlanning.status).toBe(200)
  })

  test('05 WORKER PATCH still 403 (MJG-075 gate intact); cross-tenant 404', async () => {
    const w = await call(`/api/sites/${seed.siteId}`, {
      method: 'PATCH', session: 'worker', body: { status: 'PLANNING' },
    })
    expect(w.status).toBe(403)
    const x = await call(`/api/sites/${seed.siteId}`, {
      method: 'PATCH', session: 'owner2', body: { status: 'PLANNING' },
    })
    expect(x.status).toBe(404)
  })
})
