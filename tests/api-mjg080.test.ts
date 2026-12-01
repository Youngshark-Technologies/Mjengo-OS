// MJG-080 — regression suite: optional per-line delivered quantities on the
// partner shipment log (POST /api/partner/purchase-orders/[id]/shipments).
//
// Self-contained (bun:test, zero new deps), mirroring the MJG-036 partner
// setup from tests/api-mjengo.test.ts but trimmed to the minimal journey:
//   constructor registers → supplier partner registers (2 register calls —
//   the shared in-memory rate-limit bucket stays far below its cap) →
//   site + material + supplier record → link supplier record to the partner
//   org → PO created + sent → supplier acknowledges → shipments logged.
//
// Asserts the MJG-080 contract:
//   • valid items[] → 201, persisted + enriched
//     [{ materialId, materialName, quantityOrdered, quantityDelivered }]
//   • unknown materialId → 400 authored
//   • quantityDelivered beyond 10× the ordered quantity → 400 authored
//     (the bound is inclusive: exactly 10× is accepted)
//   • legacy flat top-level `quantity` → 400 authored MJG-080 message
//   • missing carrierName → 400 'carrierName is required'
//   • shipment WITHOUT items[] → 201 (backward compatible, items === null)
//
// Run against an isolated dev server:
//   MJENGO_API_BASE=http://localhost:3306 bun test tests/api-mjg080.test.ts

/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'

const BASE = process.env.MJENGO_API_BASE ?? 'http://localhost:3111'

type Jar = Record<string, string>
const jars: Record<string, Jar> = {
  owner: {}, // constructor org
  supplier: {}, // supplier partner org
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

const data = (r: Res) => r.body?.data
const errMsg = (r: Res) => r.body?.error?.message

// Journey state shared across the ordered tests.
const S: {
  siteId?: string
  materialId?: string
  supplierId?: string
  partnerOrgId?: string
  poId?: string
} = {}

describe('MJG-080 — shipment per-line delivered quantities', () => {
  test('01 setup: constructor + supplier partner register (2 register calls)', async () => {
    const owner = await call('/api/auth/register', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'M80 Owner',
        email: 'mjg080-owner@mjengo-test.test',
        password: 'SuitePass#2026!',
        organizationName: 'MJG080 Constructors',
      },
    })
    expect(owner.status).toBe(200)
    expect(Object.keys(jars.owner)).toContain('mjengo_session')

    const supplier = await call('/api/auth/register', {
      method: 'POST',
      session: 'supplier',
      body: {
        name: 'M80 Supply Owner',
        email: 'mjg080-supplier@mjengo-test.test',
        password: 'PartnerPass#2026!',
        organizationName: 'MJG080 Supply Partners',
        organizationType: 'SUPPLIER',
      },
    })
    expect(supplier.status).toBe(200)
    S.partnerOrgId = data(supplier)?.organizationId
    expect(data(supplier)?.organizationType).toBe('SUPPLIER')
  })

  test('02 setup: site + material + supplier record linked to the partner org', async () => {
    const site = await call('/api/sites', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG080 Tower', location: 'Nairobi, Test' },
    })
    expect(site.status).toBe(201)
    S.siteId = data(site)?.id

    const material = await call('/api/materials', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG080 Cement', unit: 'BAG', unitCost: 700 },
    })
    expect(material.status).toBe(201)
    S.materialId = data(material)?.id

    const supplier = await call('/api/suppliers', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG080 Steel Traders', category: 'Cement' },
    })
    expect(supplier.status).toBe(201)
    S.supplierId = data(supplier)?.id

    const linked = await call(`/api/suppliers/${S.supplierId}`, {
      method: 'PATCH',
      session: 'owner',
      body: { partnerOrganizationId: S.partnerOrgId },
    })
    expect(linked.status).toBe(200)
    expect(data(linked)?.partnerOrganizationId).toBe(S.partnerOrgId)
  })

  test('03 setup: PO created (10 BAG @ 700), sent, acknowledged by the supplier', async () => {
    const po = await call('/api/purchase-orders', {
      method: 'POST',
      session: 'owner',
      body: {
        siteId: S.siteId,
        supplierId: S.supplierId,
        items: [{ materialId: S.materialId, quantity: 10, unitCost: 700 }],
      },
    })
    expect(po.status).toBe(201)
    S.poId = data(po)?.id

    const send = await call(`/api/purchase-orders/${S.poId}`, {
      method: 'PATCH',
      session: 'owner',
      body: { status: 'SENT' },
    })
    expect(send.status).toBe(200)

    const ack = await call(`/api/partner/purchase-orders/${S.poId}/acknowledge`, {
      method: 'POST',
      session: 'supplier',
    })
    expect(ack.status).toBe(200)
    expect(data(ack)?.acknowledgedAt).toBeTruthy()
  })

  test('04 MJG-080: shipment with valid items[] → 201, enriched echo', async () => {
    const logged = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      method: 'POST',
      session: 'supplier',
      body: {
        carrierName: 'MJG080 Haulage A',
        trackingNo: 'M80-A-001',
        items: [{ materialId: S.materialId, quantityDelivered: 8 }],
      },
    })
    expect(logged.status).toBe(201)
    expect(data(logged)?.carrierName).toBe('MJG080 Haulage A')
    // Enriched for display: materialName + quantityOrdered from the PO line.
    expect(data(logged)?.items).toEqual([
      {
        materialId: S.materialId,
        materialName: 'MJG080 Cement',
        quantityOrdered: 10,
        quantityDelivered: 8,
      },
    ])
  })

  test('05 MJG-080: GET partner log surfaces the persisted items (persistence proof)', async () => {
    const list = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      session: 'supplier',
    })
    expect(list.status).toBe(200)
    expect(data(list)).toHaveLength(1)
    expect(data(list)[0].items).toEqual([
      {
        materialId: S.materialId,
        materialName: 'MJG080 Cement',
        quantityOrdered: 10,
        quantityDelivered: 8,
      },
    ])
  })

  test('06 MJG-080: materialId not in PO → 400 authored message', async () => {
    const r = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      method: 'POST',
      session: 'supplier',
      body: {
        carrierName: 'MJG080 Haulage X',
        items: [{ materialId: 'not-a-po-line', quantityDelivered: 1 }],
      },
    })
    expect(r.status).toBe(400)
    expect(errMsg(r)).toBe('materialId not-a-po-line is not a line of this purchase order')
  })

  test('07 MJG-080: quantityDelivered 11× ordered → 400 over-delivery rejected', async () => {
    const r = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      method: 'POST',
      session: 'supplier',
      body: {
        carrierName: 'MJG080 Haulage X',
        items: [{ materialId: S.materialId, quantityDelivered: 110 }], // ordered 10
      },
    })
    expect(r.status).toBe(400)
    expect(errMsg(r)).toContain('Over-delivery beyond 10× the ordered quantity rejected')
  })

  test('08 MJG-080: exactly 10× ordered is accepted (inclusive bound) → 201', async () => {
    const r = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      method: 'POST',
      session: 'supplier',
      body: {
        carrierName: 'MJG080 Haulage B',
        items: [{ materialId: S.materialId, quantityDelivered: 100 }], // 10 × ordered
      },
    })
    expect(r.status).toBe(201)
    expect(data(r)?.items[0].quantityDelivered).toBe(100)
  })

  test('09 MJG-080: legacy top-level quantity → 400 authored MJG-080 message', async () => {
    const r = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      method: 'POST',
      session: 'supplier',
      body: { carrierName: 'MJG080 Haulage X', quantity: 8 },
    })
    expect(r.status).toBe(400)
    expect(errMsg(r)).toBe(
      'Use items[] for per-line delivered quantities (MJG-080); a single quantity is not accepted',
    )
  })

  test("10 MJG-081: missing carrierName → 400 'carrierName is required'", async () => {
    const missing = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      method: 'POST',
      session: 'supplier',
      body: { trackingNo: 'X', items: [{ materialId: S.materialId, quantityDelivered: 1 }] },
    })
    expect(missing.status).toBe(400)
    expect(errMsg(missing)).toBe('carrierName is required')

    const empty = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      method: 'POST',
      session: 'supplier',
      body: { carrierName: '', items: [{ materialId: S.materialId, quantityDelivered: 1 }] },
    })
    expect(empty.status).toBe(400)
    expect(errMsg(empty)).toBe('carrierName is required')
  })

  test('11 strict body: unknown top-level key still rejected → 400', async () => {
    const r = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      method: 'POST',
      session: 'supplier',
      body: { carrierName: 'MJG080 Haulage X', trakingNo: 'typo' },
    })
    expect(r.status).toBe(400)
  })

  test('12 MJG-080: shipment WITHOUT items → 201, items null (backward compatible)', async () => {
    const r = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      method: 'POST',
      session: 'supplier',
      body: { carrierName: 'MJG080 Haulage C', notes: 'carrier/tracking only, MJG-036 shape' },
    })
    expect(r.status).toBe(201)
    expect(data(r)?.items).toBeNull()
  })

  test('13 MJG-080: partner log holds 3 entries; constructor detail sees items too', async () => {
    const list = await call(`/api/partner/purchase-orders/${S.poId}/shipments`, {
      session: 'supplier',
    })
    expect(list.status).toBe(200)
    expect(data(list)).toHaveLength(3) // A (items), B (10× bound), C (no items)
    const byCarrier = new Map<string, any>((data(list) as any[]).map(s => [s.carrierName, s]))
    expect(byCarrier.get('MJG080 Haulage C')?.items).toBeNull()
    expect(byCarrier.get('MJG080 Haulage B')?.items).toEqual([
      {
        materialId: S.materialId,
        materialName: 'MJG080 Cement',
        quantityOrdered: 10,
        quantityDelivered: 100,
      },
    ])

    // Persistence proof across routes: the constructor's PO detail DTO
    // (GET /api/purchase-orders/[id]) surfaces the partner-logged lines.
    const detail = await call(`/api/purchase-orders/${S.poId}`, { session: 'owner' })
    expect(detail.status).toBe(200)
    const detailByCarrier = new Map<string, any>(
      (data(detail)?.shipments as any[]).map(s => [s.carrierName, s]),
    )
    expect(detailByCarrier.get('MJG080 Haulage A')?.items).toEqual([
      {
        materialId: S.materialId,
        materialName: 'MJG080 Cement',
        quantityOrdered: 10,
        quantityDelivered: 8,
      },
    ])
    expect(detailByCarrier.get('MJG080 Haulage C')?.items).toBeNull()
    expect(data(detail)?.status).toBe('SENT') // partner writes never move the FSM
  })
})
