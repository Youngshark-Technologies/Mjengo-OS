// MJG-081 — API-consistency regression suite (bun:test, self-contained).
//
// Mirrors the helper style of tests/api-mjengo.test.ts but ships its own
// copies so it can run against any isolated server:
//   MJENGO_API_BASE=http://localhost:<port> bun test tests/api-mjg081.test.ts
//
// Covered:
//   1. JSON 404 catch-all: unmatched /api/* paths return the standard
//      { error: { message } } envelope (GET and mutating methods).
//   2. JSON 405 via middleware: unsupported methods on EXISTING routes get
//      the envelope + Allow header; GET flows and HEAD are untouched; normal
//      pages/unknown paths still fall through (catch-all 404, auth 401s).
//   3. MJG-072 pagination parity on GET /api/partner/purchase-orders
//      (default legacy list, page/pageSize slices, X-Total-Count, 400s).
//   4. GET /api/partners never lists the caller's own organization.
//   5. optionalDate: date-only '2026-03-01' means EAT midnight —
//      2026-02-28T21:00:00.000Z as an ISO string.
//
// Uses ≤3 register calls (limit 8), far below the register rate limit.

/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'

const BASE = process.env.MJENGO_API_BASE ?? 'http://localhost:3111'

type Jar = Record<string, string>
const jars: Record<string, Jar> = {
  ctor: {}, // OWNER of the constructor org
  supplier: {}, // OWNER of the linked supplier org (partner portal user)
  supplier2: {}, // OWNER of a second supplier org (directory filler)
}

interface Res {
  status: number
  body: any
  headers: Headers
}

function sessionHeader(session: keyof typeof jars | null): string {
  if (!session) return ''
  return Object.entries(jars[session])
    .map(([k, v]) => `${k}=${v}`)
    .join('; ')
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
  const body = await res.json().catch(() => null)
  return { status: res.status, body, headers: res.headers }
}

const data = (r: Res) => r.body?.data
const errMsg = (r: Res) => r.body?.error?.message

// Journey state shared across the ordered tests.
const S: {
  ctorOrgId?: string
  supplierOrgId?: string
  supplier2OrgId?: string
  siteId?: string
  materialId?: string
  supplierRecordId?: string
  poIds: string[]
} = { poIds: [] }

describe('MJG-081 — API consistency (404/405, partner pagination, partners self-exclusion, EAT dates)', () => {
  test('01 health: /api index still responds through the middleware', async () => {
    const r = await call('/api')
    expect(r.status).toBe(200)
    expect(r.body.status).toBe('ok')
    expect(r.body.database).toBe('connected')

    // Auth guards intact: GET /api/sites unauthenticated → JSON 401.
    const unauth = await call('/api/sites')
    expect(unauth.status).toBe(401)
    expect(typeof errMsg(unauth)).toBe('string')
  })

  test('02 registers (3 total): constructor owner + two supplier orgs', async () => {
    const ctor = await call('/api/auth/register', {
      method: 'POST',
      session: 'ctor',
      body: {
        name: 'MJG081 Builder',
        email: 'mjg081-ctor@mjengo-test.test',
        password: 'SuitePass#2026!',
        organizationName: 'MJG081 Constructors Ltd',
      },
    })
    expect(ctor.status).toBe(200)
    S.ctorOrgId = data(ctor)?.organizationId
    expect(typeof S.ctorOrgId).toBe('string')

    const supplier = await call('/api/auth/register', {
      method: 'POST',
      session: 'supplier',
      body: {
        name: 'MJG081 Steel Owner',
        email: 'mjg081-supplier@mjengo-test.test',
        password: 'PartnerPass#2026!',
        organizationName: 'MJG081 Steel Partners',
        organizationType: 'SUPPLIER',
      },
    })
    expect(supplier.status).toBe(200)
    S.supplierOrgId = data(supplier)?.organizationId
    expect(data(supplier)?.organizationType).toBe('SUPPLIER')

    const supplier2 = await call('/api/auth/register', {
      method: 'POST',
      session: 'supplier2',
      body: {
        name: 'MJG081 Aggregate Owner',
        email: 'mjg081-supplier2@mjengo-test.test',
        password: 'PartnerPass#2026!',
        organizationName: 'MJG081 Aggregates Co',
        organizationType: 'SUPPLIER',
      },
    })
    expect(supplier2.status).toBe(200)
    S.supplier2OrgId = data(supplier2)?.organizationId
  })

  test('03 404 catch-all: unmatched /api/* paths return the JSON error envelope', async () => {
    const get = await call('/api/definitely-not-a-route')
    expect(get.status).toBe(404)
    expect(get.body.error).toBeTruthy()
    expect(typeof errMsg(get)).toBe('string')
    expect(errMsg(get)).toBe('API route not found')
    // Standard envelope — no stray top-level keys.
    expect(Object.keys(get.body)).toEqual(['error'])

    // Mutating methods on unknown paths get the same JSON 404 (not Next's HTML).
    const post = await call('/api/definitely-not-a-route', { method: 'POST', body: {} })
    expect(post.status).toBe(404)
    expect(typeof errMsg(post)).toBe('string')
    const del = await call('/api/definitely-not-a-route/extra', { method: 'DELETE' })
    expect(del.status).toBe(404)
    expect(typeof errMsg(del)).toBe('string')
  })

  test('04 405 middleware: unsupported methods on existing routes → JSON envelope + Allow', async () => {
    const put = await call('/api/sites', { method: 'PUT', body: {}, session: 'ctor' })
    expect(put.status).toBe(405)
    expect(typeof errMsg(put)).toBe('string')
    expect(Object.keys(put.body)).toEqual(['error'])
    const allow = put.headers.get('allow')
    expect(allow).toBeTruthy()
    expect(allow!.toUpperCase()).toContain('GET')
    expect(allow!.toUpperCase()).toContain('POST')

    // Dynamic segment shape: DELETE /api/sites/:id → only PATCH is allowed.
    const del = await call('/api/sites/some-site-id', { method: 'DELETE', session: 'ctor' })
    expect(del.status).toBe(405)
    expect(del.headers.get('allow')).toBe('PATCH')

    // PUT on a nested action path is rejected too (matched prefix, POST-only).
    const nested = await call('/api/payments/abc/approve', { method: 'PUT', session: 'ctor' })
    expect(nested.status).toBe(405)
    expect(nested.headers.get('allow')).toBe('POST')
  })

  test('05 middleware passthrough: HEAD rides GET; unknown methods on unknown paths still 404', async () => {
    // HEAD is treated as GET (mirrors Next's HEAD-from-GET route behavior).
    const head = await fetch(`${BASE}/api`, { method: 'HEAD' })
    expect(head.status).toBe(200)

    // Unmapped path + unmatched method → catch-all 404, never a middleware 405.
    const weird = await call('/api/definitely-not-a-route', { method: 'PATCH', body: {} })
    expect(weird.status).toBe(404)
    expect(typeof errMsg(weird)).toBe('string')
  })

  test('06 fixtures: site, material, supplier record linked to the partner org', async () => {
    const site = await call('/api/sites', {
      method: 'POST',
      session: 'ctor',
      body: { name: 'MJG081 Tower', location: 'Nairobi CBD' },
    })
    expect(site.status).toBe(201)
    S.siteId = data(site)?.id

    // Authed GET /api/sites works normally through the middleware.
    const list = await call('/api/sites', { session: 'ctor' })
    expect(list.status).toBe(200)
    expect(list.body.data).toHaveLength(1)

    const material = await call('/api/materials', {
      method: 'POST',
      session: 'ctor',
      body: { name: 'MJG081 Cement', unit: 'BAG', category: 'Cement', unitCost: 700 },
    })
    expect(material.status).toBe(201)
    S.materialId = data(material)?.id

    const supplierRecord = await call('/api/suppliers', {
      method: 'POST',
      session: 'ctor',
      body: { name: 'MJG081 Steel Traders', category: 'Steel' },
    })
    expect(supplierRecord.status).toBe(201)
    S.supplierRecordId = data(supplierRecord)?.id

    const linked = await call(`/api/suppliers/${S.supplierRecordId}`, {
      method: 'PATCH',
      session: 'ctor',
      body: { partnerOrganizationId: S.supplierOrgId },
    })
    expect(linked.status).toBe(200)
    expect(data(linked)?.partnerOrganizationId).toBe(S.supplierOrgId)
  })

  test('07 optionalDate EAT: date-only expectedDate 2026-03-01 → 2026-02-28T21:00:00.000Z', async () => {
    const po1 = await call('/api/purchase-orders', {
      method: 'POST',
      session: 'ctor',
      body: {
        siteId: S.siteId,
        supplierId: S.supplierRecordId,
        expectedDate: '2026-03-01',
        items: [{ materialId: S.materialId, quantity: 5, unitCost: 700 }],
      },
    })
    expect(po1.status).toBe(201)
    // Africa/Nairobi is fixed UTC+03:00: calendar-day '2026-03-01' is stored as
    // EAT midnight, which is 2026-02-28T21:00:00.000Z in UTC — exact equality.
    expect(data(po1)?.expectedDate).toBe('2026-02-28T21:00:00.000Z')
    S.poIds.push(data(po1)?.id)

    const po2 = await call('/api/purchase-orders', {
      method: 'POST',
      session: 'ctor',
      body: {
        siteId: S.siteId,
        supplierId: S.supplierRecordId,
        expectedDate: '2026-03-10',
        items: [{ materialId: S.materialId, quantity: 2, unitCost: 700 }],
      },
    })
    expect(po2.status).toBe(201)
    expect(data(po2)?.expectedDate).toBe('2026-03-09T21:00:00.000Z')
    S.poIds.push(data(po2)?.id)

    const po3 = await call('/api/purchase-orders', {
      method: 'POST',
      session: 'ctor',
      body: {
        siteId: S.siteId,
        supplierId: S.supplierRecordId,
        items: [{ materialId: S.materialId, quantity: 1, unitCost: 700 }],
      },
    })
    expect(po3.status).toBe(201)
    expect(data(po3)?.expectedDate).toBeNull()
    S.poIds.push(data(po3)?.id)

    // ISO datetime inputs parse unchanged (offset preserved → same instant).
    const po4 = await call('/api/purchase-orders', {
      method: 'POST',
      session: 'ctor',
      body: {
        siteId: S.siteId,
        supplierId: S.supplierRecordId,
        expectedDate: '2026-03-05T09:30:00.000Z',
        items: [{ materialId: S.materialId, quantity: 1, unitCost: 100 }],
      },
    })
    expect(po4.status).toBe(201)
    expect(data(po4)?.expectedDate).toBe('2026-03-05T09:30:00.000Z')

    // All three POs must be SENT before the partner portal can see them
    // (DRAFT never leaves the constructor's desk).
    for (const id of S.poIds.slice(0, 3)) {
      const sent = await call(`/api/purchase-orders/${id}`, {
        method: 'PATCH',
        session: 'ctor',
        body: { status: 'SENT' },
      })
      expect(sent.status).toBe(200)
    }
  })

  test('08 partner PO pagination: legacy default, slices, X-Total-Count, 400s', async () => {
    // Default (no params) list keeps the legacy shape: full array, NO header.
    const all = await call('/api/partner/purchase-orders', { session: 'supplier' })
    expect(all.status).toBe(200)
    expect(Array.isArray(all.body.data)).toBe(true)
    expect(all.body.data).toHaveLength(3)
    expect(all.headers.get('x-total-count')).toBeNull()
    const allIds = (all.body.data as Array<{ id: string }>).map(p => p.id)
    expect(new Set(allIds).size).toBe(3)
    // The expectedDate survives the roundtrip in partner DTOs too.
    const po1 = (all.body.data as Array<{ id: string; expectedDate: string | null }>)
      .find(p => p.id === S.poIds[0])!
    expect(po1.expectedDate).toBe('2026-02-28T21:00:00.000Z')

    // page=1&pageSize=2 → first slice + org-filtered total.
    const p1 = await call('/api/partner/purchase-orders?page=1&pageSize=2', { session: 'supplier' })
    expect(p1.status).toBe(200)
    expect(p1.body.data).toHaveLength(2)
    expect(p1.headers.get('x-total-count')).toBe('3')
    const p1Ids = (p1.body.data as Array<{ id: string }>).map(p => p.id)
    expect(p1Ids).toEqual(allIds.slice(0, 2))

    // page=2&pageSize=2 → the remaining row; slices reproduce the full order.
    const p2 = await call('/api/partner/purchase-orders?page=2&pageSize=2', { session: 'supplier' })
    expect(p2.status).toBe(200)
    expect(p2.body.data).toHaveLength(1)
    expect(p2.headers.get('x-total-count')).toBe('3')
    const p2Ids = (p2.body.data as Array<{ id: string }>).map(p => p.id)
    expect([...p1Ids, ...p2Ids]).toEqual(allIds)
    expect(p1Ids.filter(id => p2Ids.includes(id))).toHaveLength(0)

    // Page beyond the end → empty array, total still set.
    const beyond = await call('/api/partner/purchase-orders?page=999&pageSize=2', { session: 'supplier' })
    expect(beyond.status).toBe(200)
    expect(beyond.body.data).toHaveLength(0)
    expect(beyond.headers.get('x-total-count')).toBe('3')

    // pageSize alone (no page) is ignored — legacy behavior, no header.
    const noPage = await call('/api/partner/purchase-orders?pageSize=2', { session: 'supplier' })
    expect(noPage.status).toBe(200)
    expect(noPage.body.data).toHaveLength(3)
    expect(noPage.headers.get('x-total-count')).toBeNull()

    // Authored 400 on garbage pageSize (MJG-072 constructor wording via parseQuery).
    const bad = await call('/api/partner/purchase-orders?pageSize=abc', { session: 'supplier' })
    expect(bad.status).toBe(400)
    expect(typeof errMsg(bad)).toBe('string')
    expect(errMsg(bad)!.toLowerCase()).toContain('pagesize')

    const zero = await call('/api/partner/purchase-orders?page=0', { session: 'supplier' })
    expect(zero.status).toBe(400)
    expect(errMsg(zero)!.toLowerCase()).toContain('page')

    // DRAFT privacy still applies with pagination in place: a fresh DRAFT
    // never changes the partner-visible total.
    const draft = await call('/api/purchase-orders', {
      method: 'POST',
      session: 'ctor',
      body: {
        siteId: S.siteId,
        supplierId: S.supplierRecordId,
        items: [{ materialId: S.materialId, quantity: 9, unitCost: 100 }],
      },
    })
    expect(draft.status).toBe(201)
    const stillThree = await call('/api/partner/purchase-orders?page=1&pageSize=2', { session: 'supplier' })
    expect(stillThree.status).toBe(200)
    expect(stillThree.headers.get('x-total-count')).toBe('3')
  })

  test('09 /api/partners never lists the caller org; OWNER gate intact', async () => {
    const dir = await call('/api/partners', { session: 'ctor' })
    expect(dir.status).toBe(200)
    const ids = (data(dir) as Array<{ id: string; type: string }>).map(p => p.id)
    expect(ids).not.toContain(S.ctorOrgId)
    expect(ids).toContain(S.supplierOrgId!)
    expect(ids).toContain(S.supplier2OrgId!)
    expect((data(dir) as Array<{ type: string }>).every(p => p.type === 'SUPPLIER')).toBe(true)

    // The actual bug shape: a SUPPLIER browsing type=SUPPLIER must not see
    // itself — but still sees the other supplier org.
    const selfView = await call('/api/partners', { session: 'supplier' })
    expect(selfView.status).toBe(200)
    const selfIds = (data(selfView) as Array<{ id: string }>).map(p => p.id)
    expect(selfIds).not.toContain(S.supplierOrgId)
    expect(selfIds).toContain(S.supplier2OrgId!)

    // LOGISTICS filter still works and still excludes the caller defensively.
    const logistics = await call('/api/partners?type=LOGISTICS', { session: 'ctor' })
    expect(logistics.status).toBe(200)
    expect((data(logistics) as Array<{ id: string }>).map(p => p.id)).not.toContain(S.ctorOrgId!)

    // No session → 401 (auth, not 405/404) through the middleware.
    const unauth = await call('/api/partners')
    expect(unauth.status).toBe(401)
  })
})
