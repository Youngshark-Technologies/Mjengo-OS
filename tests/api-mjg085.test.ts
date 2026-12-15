// MJG-085 — delivery acknowledgment surfaced to the constructor (regression suite).
//
// Self-contained bun:test journey against a REAL server (default :3111, the
// golden-suite orchestrator port; point MJENGO_API_BASE at any other boot).
// Fixed fixture emails → needs an isolated/fresh database per run (the
// orchestrating harness removes the SQLite file before boot).
//
// Basis (QA-LOGISTICS seat): POST /api/deliveries/[id]/acknowledge sets
// acknowledgedAt (409 on repeat) and the hauler sees it in delivery-tasks,
// but GET /api/deliveries exposed no acknowledged* fields — the dispatch
// loop dead-ended (hauler acks, dispatcher never learns).
//
// Covers:
//   1. Pre-ack: constructor rows carry acknowledgedAt/acknowledgedByName
//      explicitly null (shape, not absence).
//   2. LOGISTICS partner org acks the pickup → 200 with the stamp.
//   3. Repeat ack → 409 (conditioned write, MJG-036 idempotency intact).
//   4. A foreign LOGISTICS org cannot ack someone else's task → 404
//      (cross-tenant ids indistinguishable).
//   5. Constructor GET /api/deliveries → acknowledgedAt non-null and
//      acknowledgedByName equals the hauler user's display name.
//   6. WORKER seat sees the same ack fields (read scope: any role).
//   7. The verify response preserves the ack fields (hauler acked BEFORE the
//      constructor processes the delivery — the normal dispatch order).

/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'

const BASE = process.env.MJENGO_API_BASE ?? 'http://localhost:3111'

type Jar = Record<string, string>
const jars: Record<string, Jar> = {
  owner: {},
  hauler: {},
  otherHauler: {},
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
  materialId?: string
  deliveryId?: string
  carrierOrgId?: string
  otherCarrierOrgId?: string
  haulerName?: string
  workerUserId?: string
} = {}

describe('MJG-085 — delivery ack visible to the constructor (isolated server)', () => {
  test('01 register constructor OWNER + LOGISTICS carrier orgs (suite’s only registers)', async () => {
    const owner = await call('/api/auth/register', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG085 Dispatcher',
        email: 'mjg085-owner@mjengo-test.test',
        password: 'OwnerPass#2026!',
        organizationName: 'MJG085 Constructors',
      },
    })
    expect(owner.status).toBe(200)
    expect(Object.keys(jars.owner)).toContain('mjengo_session')

    const hauler = await call('/api/auth/register', {
      method: 'POST',
      session: 'hauler',
      body: {
        name: 'MJG085 Hauler',
        email: 'mjg085-hauler@mjengo-test.test',
        password: 'HaulerPass#2026!',
        organizationName: 'MJG085 Haulage Ltd',
        organizationType: 'LOGISTICS',
      },
    })
    expect(hauler.status).toBe(200)
    S.carrierOrgId = data(hauler)?.organizationId
    S.haulerName = data(hauler)?.name
    expect(S.carrierOrgId).toBeTruthy()

    const other = await call('/api/auth/register', {
      method: 'POST',
      session: 'otherHauler',
      body: {
        name: 'MJG085 Other Hauler',
        email: 'mjg085-other@mjengo-test.test',
        password: 'HaulerPass#2026!',
        organizationName: 'MJG085 Rival Transport',
        organizationType: 'LOGISTICS',
      },
    })
    expect(other.status).toBe(200)
    S.otherCarrierOrgId = data(other)?.organizationId
    expect(S.otherCarrierOrgId).not.toBe(S.carrierOrgId)
  })

  test('02 seed: site + material, delivery assigned to the carrier org', async () => {
    const site = await call('/api/sites', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG085 Tower', location: 'Nairobi, Test' },
    })
    expect(site.status).toBe(201)
    S.siteId = data(site)?.id

    const material = await call('/api/materials', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG085 Cement', unit: 'BAG', unitCost: 700 },
    })
    expect(material.status).toBe(201)
    S.materialId = data(material)?.id

    const delivery = await call('/api/deliveries', {
      method: 'POST',
      session: 'owner',
      body: {
        siteId: S.siteId,
        carrierOrganizationId: S.carrierOrgId,
        notes: 'hauler picks up from the yard',
        items: [{ materialId: S.materialId, quantityDelivered: 40 }],
      },
    })
    expect(delivery.status).toBe(201)
    S.deliveryId = data(delivery)?.id
  })

  test('03 MJG-085 #1: pre-ack constructor row carries null ack fields explicitly', async () => {
    const r = await call('/api/deliveries', { session: 'owner' })
    expect(r.status).toBe(200)
    const row = (data(r) as Array<Record<string, unknown>>).find((d) => d.id === S.deliveryId)
    expect(row).toBeTruthy()
    expect(row).toHaveProperty('acknowledgedAt', null)
    expect(row).toHaveProperty('acknowledgedByName', null)
  })

  test('04 MJG-085 #2: hauler sees the task and acknowledges the pickup → 200', async () => {
    const tasks = await call('/api/partner/delivery-tasks', { session: 'hauler' })
    expect(tasks.status).toBe(200)
    const task = (data(tasks) as Array<Record<string, unknown>>).find((t) => t.id === S.deliveryId)
    expect(task).toBeTruthy()

    const ack = await call(`/api/deliveries/${S.deliveryId}/acknowledge`, {
      method: 'POST',
      session: 'hauler',
    })
    expect(ack.status).toBe(200)
    expect(data(ack)?.acknowledgedAt).toBeTruthy()
  })

  test('05 MJG-085 #2b: repeat ack → 409; foreign logistics org → 404', async () => {
    const repeat = await call(`/api/deliveries/${S.deliveryId}/acknowledge`, {
      method: 'POST',
      session: 'hauler',
    })
    expect(repeat.status).toBe(409)
    expect(errMsg(repeat)).toContain('already been acknowledged')

    const foreign = await call(`/api/deliveries/${S.deliveryId}/acknowledge`, {
      method: 'POST',
      session: 'otherHauler',
    })
    expect(foreign.status).toBe(404)
    expect(errMsg(foreign)).toContain('Delivery not found')
  })

  test('06 MJG-085 #3: constructor sees acknowledgedAt + acknowledger name', async () => {
    const r = await call('/api/deliveries', { session: 'owner' })
    expect(r.status).toBe(200)
    const row = (data(r) as Array<Record<string, unknown>>).find((d) => d.id === S.deliveryId)
    expect(typeof row?.acknowledgedAt).toBe('string')
    expect(row?.acknowledgedByName).toBe(S.haulerName)
  })

  test('07 MJG-085 #4: WORKER seat sees the same ack fields (any-role read scope)', async () => {
    const worker = await call('/api/users', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG085 Site Worker',
        email: 'mjg085-worker@mjengo-test.test',
        password: 'WorkerPass#2026!',
        role: 'WORKER',
      },
    })
    expect(worker.status).toBe(201)
    S.workerUserId = data(worker)?.id

    const login = await call('/api/auth/login', {
      method: 'POST',
      session: 'worker',
      body: { email: 'mjg085-worker@mjengo-test.test', password: 'WorkerPass#2026!' },
    })
    expect(login.status).toBe(200)

    const r = await call('/api/deliveries', { session: 'worker' })
    expect(r.status).toBe(200)
    const row = (data(r) as Array<Record<string, unknown>>).find((d) => d.id === S.deliveryId)
    expect(typeof row?.acknowledgedAt).toBe('string')
    expect(row?.acknowledgedByName).toBe(S.haulerName)
  })

  test('08 MJG-085 #5: verify response preserves the ack stamp + name', async () => {
    const verify = await call(`/api/deliveries/${S.deliveryId}/verify`, {
      method: 'POST',
      session: 'owner',
      body: { decision: 'VERIFIED' },
    })
    expect(verify.status).toBe(200)
    expect(data(verify)?.status).toBe('VERIFIED')
    expect(typeof data(verify)?.acknowledgedAt).toBe('string')
    expect(data(verify)?.acknowledgedByName).toBe(S.haulerName)
  })
})
