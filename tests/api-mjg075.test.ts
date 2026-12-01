// MJG-075 — RBAC write-gate regression suite (bun:test, self-contained).
//
// Central RBAC decision (wave-wide): constructor master-data & custody-changing
// writes are restricted to ['OWNER','SUPERVISOR'] with orgType ['CONSTRUCTOR'];
// reads stay open to every org role.
//
// Journey (2 register calls total — the server's in-memory register budget is
// 20/hour per IP, so this file must stay lean):
//   register org-1 OWNER → register org-2 OWNER (cross-tenant actor)
//   → OWNER adds SUPERVISOR + WORKER members (POST /api/users) + logins
//   → OWNER seeds site + material
//   → WORKER write attempts on all four gated endpoints → 403 (role message)
//   → WORKER reads still open (sites / materials / inventory / movements → 200)
//   → SUPERVISOR write attempts → succeed (201/200), stock IN 220
//   → OWNER write attempts → succeed, stock OUT 5 → 215
//   → cross-tenant: org-2 OWNER PATCH org-1's site → 404 (tenancy unchanged)
//
// Run against an isolated dev server:
//   MJENGO_API_BASE=http://localhost:3301 bun test tests/api-mjg075.test.ts

/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'

const BASE = process.env.MJENGO_API_BASE ?? 'http://localhost:3111'

type Jar = Record<string, string>
const jars: Record<string, Jar> = {
  owner: {},
  supervisor: {},
  worker: {},
  owner2: {}, // MJG-075 — second constructor org (cross-tenancy check)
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
  // Capture every set-cookie into the named jar (simple k=v parsing is enough:
  // mjengo_session is opaque and the only cookie the app sets).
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
  ownerOrgId?: string
  siteId?: string
  materialId?: string
  supervisorSiteId?: string
} = {}

describe('MJG-075 — OWNER/SUPERVISOR write gates on sites/materials/stock', () => {
  test('01 health: /api reports ok + connected database', async () => {
    const r = await call('/api')
    expect(r.status).toBe(200)
    expect(r.body.status).toBe('ok')
    expect(r.body.database).toBe('connected')
  })

  test('02 register constructor org-1 OWNER → 200 + session cookie', async () => {
    const r = await call('/api/auth/register', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG075 Owner',
        email: 'mjg075-owner@mjengo-test.test',
        password: 'OwnerPass#075!',
        organizationName: 'MJG075 Constructors',
        organizationType: 'CONSTRUCTOR',
      },
    })
    expect(r.status).toBe(200)
    expect(data(r)?.role).toBe('OWNER')
    expect(data(r)?.organizationType).toBe('CONSTRUCTOR')
    S.ownerOrgId = data(r)?.organizationId
    expect(Object.keys(jars.owner)).toContain('mjengo_session')
  })

  test('03 register constructor org-2 OWNER (cross-tenant actor) → 200', async () => {
    const r = await call('/api/auth/register', {
      method: 'POST',
      session: 'owner2',
      body: {
        name: 'MJG075 Owner Two',
        email: 'mjg075-owner2@mjengo-test.test',
        password: 'Owner2Pass#075!',
        organizationName: 'MJG075 Rival Builders',
        organizationType: 'CONSTRUCTOR',
      },
    })
    expect(r.status).toBe(200)
    expect(data(r)?.organizationType).toBe('CONSTRUCTOR')
    expect(data(r)?.organizationId).toBeTruthy()
    expect(data(r)?.organizationId).not.toBe(S.ownerOrgId) // distinct org for tenancy checks
    expect(Object.keys(jars.owner2)).toContain('mjengo_session')
  })

  test('04 OWNER adds SUPERVISOR + WORKER members to org-1; both log in', async () => {
    const supervisor = await call('/api/users', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG075 Supervisor',
        email: 'mjg075-supervisor@mjengo-test.test',
        password: 'SupPass#075!',
        role: 'SUPERVISOR',
      },
    })
    expect(supervisor.status).toBe(201)
    expect(data(supervisor)?.role).toBe('SUPERVISOR')

    const worker = await call('/api/users', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG075 Worker',
        email: 'mjg075-worker@mjengo-test.test',
        password: 'WorkerPass#075!',
        role: 'WORKER',
      },
    })
    expect(worker.status).toBe(201)
    expect(data(worker)?.role).toBe('WORKER')

    const supLogin = await call('/api/auth/login', {
      method: 'POST',
      session: 'supervisor',
      body: { email: 'mjg075-supervisor@mjengo-test.test', password: 'SupPass#075!' },
    })
    expect(supLogin.status).toBe(200)
    expect(data(supLogin)?.role).toBe('SUPERVISOR')

    const workerLogin = await call('/api/auth/login', {
      method: 'POST',
      session: 'worker',
      body: { email: 'mjg075-worker@mjengo-test.test', password: 'WorkerPass#075!' },
    })
    expect(workerLogin.status).toBe(200)
    expect(data(workerLogin)?.role).toBe('WORKER')
  })

  test('05 OWNER seeds site + material → 201/201', async () => {
    const site = await call('/api/sites', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG075 Tower', location: 'Nairobi, Test' },
    })
    expect(site.status).toBe(201)
    S.siteId = data(site)?.id
    expect(S.siteId).toBeTruthy()

    const material = await call('/api/materials', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG075 Cement', unit: 'BAG', unitCost: 700 },
    })
    expect(material.status).toBe(201)
    S.materialId = data(material)?.id
    expect(S.materialId).toBeTruthy()
  })

  test('06 WORKER write attempts → 403 on all four gated endpoints (message names the role)', async () => {
    const postSite = await call('/api/sites', {
      method: 'POST',
      session: 'worker',
      body: { name: 'Worker Rogue Site', location: 'Nairobi, Test' },
    })
    expect(postSite.status).toBe(403)
    expect(errMsg(postSite)).toMatch(/role/i)
    expect(errMsg(postSite)).toMatch(/OWNER|SUPERVISOR/)

    const patchSite = await call(`/api/sites/${S.siteId}`, {
      method: 'PATCH',
      session: 'worker',
      body: { name: 'Worker Hijacked Site' },
    })
    expect(patchSite.status).toBe(403)
    expect(errMsg(patchSite)).toMatch(/role/i)

    const postMaterial = await call('/api/materials', {
      method: 'POST',
      session: 'worker',
      body: { name: 'Worker Rogue Sand', unit: 'TON', unitCost: 1500 },
    })
    expect(postMaterial.status).toBe(403)
    expect(errMsg(postMaterial)).toMatch(/role/i)

    const postMovement = await call('/api/inventory/movements', {
      method: 'POST',
      session: 'worker',
      body: { siteId: S.siteId, materialId: S.materialId, type: 'IN', quantity: 100 },
    })
    expect(postMovement.status).toBe(403)
    expect(errMsg(postMovement)).toMatch(/role/i)

    // No side effects leaked past the gate: org still has exactly the OWNER site…
    const sites = await call('/api/sites', { session: 'worker' })
    expect(sites.status).toBe(200)
    expect(data(sites)).toHaveLength(1)
    expect(data(sites)[0].name).toBe('MJG075 Tower')
    // …and no worker-authored material.
    const materials = await call('/api/materials', { session: 'worker' })
    expect(materials.status).toBe(200)
    expect(data(materials).map((m: any) => m.name)).not.toContain('Worker Rogue Sand')
  })

  test('07 WORKER reads remain open → 200 on sites/materials/inventory/movements', async () => {
    const sites = await call('/api/sites', { session: 'worker' })
    expect(sites.status).toBe(200)
    expect(Array.isArray(data(sites))).toBe(true)

    const materials = await call('/api/materials', { session: 'worker' })
    expect(materials.status).toBe(200)
    expect(Array.isArray(data(materials))).toBe(true)

    const inventory = await call('/api/inventory', { session: 'worker' })
    expect(inventory.status).toBe(200)
    expect(Array.isArray(data(inventory))).toBe(true)

    const movements = await call('/api/inventory/movements', { session: 'worker' })
    expect(movements.status).toBe(200)
    expect(Array.isArray(data(movements))).toBe(true)
  })

  test('08 SUPERVISOR write attempts succeed → site 201, PATCH 200, material 201, movement 201', async () => {
    const postSite = await call('/api/sites', {
      method: 'POST',
      session: 'supervisor',
      body: { name: 'Supervisor Estate', location: 'Mombasa, Test' },
    })
    expect(postSite.status).toBe(201)
    S.supervisorSiteId = data(postSite)?.id
    expect(S.supervisorSiteId).toBeTruthy()

    const patchSite = await call(`/api/sites/${S.siteId}`, {
      method: 'PATCH',
      session: 'supervisor',
      body: { name: 'MJG075 Tower (renamed by supervisor)' },
    })
    expect(patchSite.status).toBe(200)
    expect(data(patchSite)?.name).toBe('MJG075 Tower (renamed by supervisor)')

    const postMaterial = await call('/api/materials', {
      method: 'POST',
      session: 'supervisor',
      body: { name: 'Supervisor Ballast', unit: 'TON', unitCost: 2200 },
    })
    expect(postMaterial.status).toBe(201)

    // Custody-changing write: 220 bags IN at the owner's site.
    const movement = await call('/api/inventory/movements', {
      method: 'POST',
      session: 'supervisor',
      body: { siteId: S.siteId, materialId: S.materialId, type: 'IN', quantity: 220, reason: 'delivery' },
    })
    expect(movement.status).toBe(201)
    expect(data(movement)?.quantity).toBe(220)
  })

  test('09 OWNER write attempts succeed → OUT 5 applies; stock 220 → 215', async () => {
    const postSite = await call('/api/sites', {
      method: 'POST',
      session: 'owner',
      body: { name: 'Owner Depot', location: 'Kisumu, Test' },
    })
    expect(postSite.status).toBe(201)

    const patchSite = await call(`/api/sites/${S.supervisorSiteId}`, {
      method: 'PATCH',
      session: 'owner',
      body: { status: 'ACTIVE' },
    })
    expect(patchSite.status).toBe(200)
    expect(data(patchSite)?.status).toBe('ACTIVE')

    const postMaterial = await call('/api/materials', {
      method: 'POST',
      session: 'owner',
      body: { name: 'Owner Timber', unit: 'PCS', unitCost: 480 },
    })
    expect(postMaterial.status).toBe(201)

    const movement = await call('/api/inventory/movements', {
      method: 'POST',
      session: 'owner',
      body: { siteId: S.siteId, materialId: S.materialId, type: 'OUT', quantity: 5, reason: 'slab pour' },
    })
    expect(movement.status).toBe(201)
    expect(data(movement)?.type).toBe('OUT')
    expect(data(movement)?.quantity).toBe(5)

    // The worker's (any-role) view of stock confirms the ledger math: 220 - 5.
    const inventory = await call('/api/inventory', { session: 'worker' })
    expect(inventory.status).toBe(200)
    const level = data(inventory).find(
      (l: any) => l.siteId === S.siteId && l.materialId === S.materialId,
    )
    expect(level?.quantity).toBe(215)
  })

  test('10 cross-tenant: org-2 OWNER touches org-1 site → 404 (tenancy unchanged)', async () => {
    const patchSite = await call(`/api/sites/${S.siteId}`, {
      method: 'PATCH',
      session: 'owner2',
      body: { name: 'Rival Takeover' },
    })
    expect(patchSite.status).toBe(404)
    expect(errMsg(patchSite)).toMatch(/not found/i)

    // The gated movement path is equally org-scoped behind its new role gate.
    const movement = await call('/api/inventory/movements', {
      method: 'POST',
      session: 'owner2',
      body: { siteId: S.siteId, materialId: S.materialId, type: 'IN', quantity: 999 },
    })
    expect(movement.status).toBe(404)

    // org-1 site is untouched by both attempts.
    const sites = await call('/api/sites', { session: 'owner' })
    expect(data(sites).find((s: any) => s.id === S.siteId)?.name).toBe(
      'MJG075 Tower (renamed by supervisor)',
    )
  })
})
