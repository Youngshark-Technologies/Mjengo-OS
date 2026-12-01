// MJG-079 — logistics delivery-task DTO regression suite (bun:test,
// self-contained; helper block mirrors tests/api-mjengo.test.ts).
//
// Journey (3 register calls total, well under the 10-call budget):
//   register constructor → site + material → register logistics org-1 +
//   org-2 → seed three carrier deliveries (two for org-1, one for org-2)
//   → MJG-079 enrichment asserts (items[] + site location, zero cost keys)
//   → MJG-072-parity pagination asserts (legacy no-param list, slices,
//   X-Total-Count, 400s on garbage params) → tenancy assert (org-2 sees none
//   of org-1's tasks).
//
// Run against an isolated server, e.g.:
//   MJENGO_API_BASE=http://localhost:3305 bun test tests/api-mjg079.test.ts

/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'

const BASE = process.env.MJENGO_API_BASE ?? 'http://localhost:3111'

type Jar = Record<string, string>
const jars: Record<string, Jar> = {
  owner: {},
  logistics: {}, // MJG-079 — carrier org-1 (the tasks' hauler)
  logistics2: {}, // MJG-079 — carrier org-2 (tenancy isolation probe)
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
    if (eq > 0 && opts.session) {
      jars[opts.session][pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim()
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

// MJG-072 — GET variant that also exposes response headers so the
// org-filtered X-Total-Count pagination header can be asserted.
async function callWithHeaders(
  path: string,
  session: keyof typeof jars,
): Promise<{ status: number; body: any; headers: Headers }> {
  const cookie = sessionHeader(session)
  const res = await fetch(`${BASE}${path}`, {
    headers: cookie ? { cookie } : {},
  })
  const body = await res.json().catch(() => null)
  return { status: res.status, body, headers: res.headers }
}

const data = (r: Res) => r.body?.data
const errMsg = (r: Res) => r.body?.error?.message

// MJG-079 — every key anywhere in the (deep) response payload, so financial
// key absence can be asserted even inside nested items[] rows.
function collectKeys(value: unknown, acc: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const v of value) collectKeys(v, acc)
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      acc.push(k)
      collectKeys(v, acc)
    }
  }
  return acc
}

// Journey state shared across the ordered tests.
const S: {
  siteId?: string
  materialId?: string
  logisticsOrgId?: string
  logistics2OrgId?: string
  task1Id?: string // carrier org-1, 40 BAG
  task2Id?: string // carrier org-1, 25 BAG
  task3Id?: string // carrier org-2 (tenancy probe)
} = {}

const SITE_NAME = 'MJG079 Tower'
const SITE_LOCATION = 'Test Valley Road, Nairobi'
const MATERIAL_NAME = 'MJG079 Cement'

describe('MJG-079 — partner delivery-task DTO (items + site location + pagination)', () => {
  test('01 seed: constructor + 2 logistics orgs; two carrier tasks for org-1, one for org-2', async () => {
    const health = await call('/api')
    expect(health.status).toBe(200)

    const owner = await call('/api/auth/register', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG079 Owner',
        email: 'mjg079-owner@mjengo-test.test',
        password: 'SuitePass#2026!',
        organizationName: 'MJG079 Constructors',
      },
    })
    expect(owner.status).toBe(200)

    const site = await call('/api/sites', {
      method: 'POST',
      session: 'owner',
      body: { name: SITE_NAME, location: SITE_LOCATION },
    })
    expect(site.status).toBe(201)
    S.siteId = data(site)?.id
    expect(S.siteId).toBeTruthy()

    const material = await call('/api/materials', {
      method: 'POST',
      session: 'owner',
      body: { name: MATERIAL_NAME, unit: 'BAG', unitCost: 700 },
    })
    expect(material.status).toBe(201)
    S.materialId = data(material)?.id
    expect(S.materialId).toBeTruthy()

    const logistics = await call('/api/auth/register', {
      method: 'POST',
      session: 'logistics',
      body: {
        name: 'MJG079 Haulage Owner',
        email: 'mjg079-logistics@mjengo-test.test',
        password: 'PartnerPass#2026!',
        organizationName: 'MJG079 Haulage Ltd',
        organizationType: 'LOGISTICS',
      },
    })
    expect(logistics.status).toBe(200)
    S.logisticsOrgId = data(logistics)?.organizationId
    expect(data(logistics)?.organizationType).toBe('LOGISTICS')

    const logistics2 = await call('/api/auth/register', {
      method: 'POST',
      session: 'logistics2',
      body: {
        name: 'MJG079 Rival Haulage Owner',
        email: 'mjg079-logistics2@mjengo-test.test',
        password: 'PartnerPass#2026!',
        organizationName: 'MJG079 Rival Haulage Ltd',
        organizationType: 'LOGISTICS',
      },
    })
    expect(logistics2.status).toBe(200)
    S.logistics2OrgId = data(logistics2)?.organizationId

    // Two deliveries hauled by org-1 (pagination fixture), one by org-2.
    for (const [key, qty, carrier] of [
      ['task1Id', 40, S.logisticsOrgId],
      ['task2Id', 25, S.logisticsOrgId],
      ['task3Id', 7, S.logistics2OrgId],
    ] as const) {
      const r = await call('/api/deliveries', {
        method: 'POST',
        session: 'owner',
        body: {
          siteId: S.siteId,
          carrierOrganizationId: carrier,
          items: [{ materialId: S.materialId, quantityDelivered: qty }],
        },
      })
      expect(r.status).toBe(201)
      S[key] = data(r)?.id
      expect(S[key]).toBeTruthy()
    }
  })

  test('02 MJG-079 — task rows expose items[] (name/unit/qty) + site location; zero cost keys', async () => {
    const list = await call('/api/partner/delivery-tasks', { session: 'logistics' })
    expect(list.status).toBe(200)
    const rows = data(list) as Array<Record<string, any>>
    expect(rows).toHaveLength(2) // only ITS carrier deliveries

    const byId = new Map(rows.map((r) => [r.id, r]))
    expect(byId.get(S.task1Id)).toBeTruthy()
    expect(byId.get(S.task2Id)).toBeTruthy()

    for (const row of rows) {
      // WHERE — the site's location now rides along (Site.location).
      expect(row.siteName).toBe(SITE_NAME)
      expect(row.siteLocation).toBe(SITE_LOCATION)
      expect(row.constructorName).toBe('MJG079 Constructors')
      expect(row.status).toBe('PENDING')

      // WHAT — the load contents (parity with the supplier PO DTO items[]).
      expect(Array.isArray(row.items)).toBe(true)
      expect(row.items).toHaveLength(1)
      const item = row.items[0]
      expect(item.materialId).toBe(S.materialId)
      expect(item.materialName).toBe(MATERIAL_NAME)
      expect(item.unit).toBe('BAG') // Material carries a unit → exposed
      expect(typeof item.quantityDelivered).toBe('number')
    }
    expect(byId.get(S.task1Id)!.items[0].quantityDelivered).toBe(40)
    expect(byId.get(S.task2Id)!.items[0].quantityDelivered).toBe(25)

    // Deep key absence: no financial keys anywhere in the whole payload —
    // the hauler sees logistics facts, never money.
    const keys = collectKeys(list.body).map((k) => k.toLowerCase())
    for (const banned of ['unitcost', 'amount', 'cost', 'total']) {
      expect(keys.filter((k) => k.includes(banned))).toHaveLength(0)
    }
  })

  test('03 MJG-072 — no-params legacy list; page slices + org-filtered X-Total-Count', async () => {
    const full = await callWithHeaders('/api/partner/delivery-tasks', 'logistics')
    expect(full.status).toBe(200)
    const allIds = (full.body.data as Array<{ id: string }>).map((r) => r.id)
    expect(allIds).toHaveLength(2)
    // Legacy no-param behavior unchanged: full array, NO pagination header.
    expect(full.headers.get('x-total-count')).toBeNull()

    const p1 = await callWithHeaders('/api/partner/delivery-tasks?page=1&pageSize=1', 'logistics')
    expect(p1.status).toBe(200)
    expect(p1.body.data).toHaveLength(1)
    expect(p1.headers.get('x-total-count')).toBe('2')

    const p2 = await callWithHeaders('/api/partner/delivery-tasks?page=2&pageSize=1', 'logistics')
    expect(p2.status).toBe(200)
    expect(p2.body.data).toHaveLength(1)
    expect(p2.headers.get('x-total-count')).toBe('2')

    // Slices reproduce the un-paged order exactly (createdAt desc, id
    // tiebreaker) and pages never overlap.
    const p1Id = (p1.body.data as Array<{ id: string }>)[0].id
    const p2Id = (p2.body.data as Array<{ id: string }>)[0].id
    expect([p1Id, p2Id]).toEqual(allIds.slice(0, 2))
    expect(p1Id).not.toBe(p2Id)

    // A page beyond the end is an empty array, not an error; total still set.
    const beyond = await callWithHeaders('/api/partner/delivery-tasks?page=9&pageSize=1', 'logistics')
    expect(beyond.status).toBe(200)
    expect(beyond.body.data).toHaveLength(0)
    expect(beyond.headers.get('x-total-count')).toBe('2')
  })

  test('04 MJG-072 — garbage page/pageSize → 400 with the param named in the message', async () => {
    for (const qs of ['page=0', 'page=abc', 'page=1.5', 'pageSize=0', 'pageSize=abc', 'pageSize=101']) {
      const r = await call(`/api/partner/delivery-tasks?${qs}`, { session: 'logistics' })
      expect(r.status).toBe(400)
      const param = qs.split('=')[0]
      expect(typeof errMsg(r)).toBe('string')
      expect(errMsg(r)!.toLowerCase()).toContain(param.toLowerCase())
    }
  })

  test('05 tenancy — logistics org-2 sees only its own task; zero of org-1 tasks leak', async () => {
    const own = await callWithHeaders('/api/partner/delivery-tasks?page=1&pageSize=5', 'logistics2')
    expect(own.status).toBe(200)
    const rows = own.body.data as Array<{ id: string }>
    expect(rows).toHaveLength(1)
    const task3Id = S.task3Id as string // seed guarantees assignment
    expect(rows[0]?.id).toBe(task3Id)
    expect(own.headers.get('x-total-count')).toBe('1') // its own total, not org-1's

    const org1Ids = new Set([S.task1Id, S.task2Id])
    for (const row of rows) {
      expect(org1Ids.has(row.id)).toBe(false)
    }

    // No-param list agrees with the paged view.
    const ownAll = await call('/api/partner/delivery-tasks', { session: 'logistics2' })
    expect(ownAll.status).toBe(200)
    expect((data(ownAll) as Array<{ id: string }>).map((r) => r.id)).toEqual([task3Id])
  })
})
