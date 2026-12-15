// MJG-077 — Interim least-privilege read scope for WORKER (regression suite).
//
// Self-contained bun:test journey against a REAL server (default :3111, the
// golden-suite orchestrator port; point MJENGO_API_BASE at any other boot,
// e.g. http://localhost:3303 for a per-agent dev server). Mirrors the golden
// suite's payment/site/material/PO fixture math exactly so OWNER/SUPERVISOR
// numbers are byte-for-byte the values tests/api-mjengo.test.ts asserts.
//
// Register-call budget: exactly ONE /api/auth/register call (the OWNER).
// SUPERVISOR and WORKER are added via OWNER-only POST /api/users (not register).
//
// Like the golden journey, the fixture emails are fixed, so this suite needs
// an isolated/fresh database per run (the orchestrating harness removes the
// SQLite file before boot).
//
// Covers the four binding interim decisions:
//   1. GET /api/payments → 403 for WORKER; OWNER/SUPERVISOR unchanged (200).
//   2. GET /api/users → WORKER sees only { id, name }; OWNER/SUPERVISOR keep
//      { id, name, email, role, createdAt }.
//   3. GET /api/dashboard → WORKER payload has NO money-derived metric keys
//      (monthlySpend, stockValue) and no PAYMENT activity entries (their
//      titles embed the amount); operational counts stay; OWNER/SUPERVISOR
//      metrics keep the exact golden-suite math (stockValue 154,000,
//      monthlySpend 84,000, workforceToday 1, …).
//   4. GET /api/purchase-orders (+ /:id detail) → WORKER payload has no
//      `total`, no items[].unitCost; items are material name + quantity only.
//      OWNER sees unitCost/total unchanged.
//
// MJG-077 — INTERIM least-privilege read scope (pending product sign-off).
// MJG-087 — RATIFIED: the four interim defaults above are now the permanent
// least-privilege read scope for WORKER, extended to the residual money
// surfaces: GET /api/inventory and GET /api/materials strip unitCost, and a
// money-field key walk audits every WORKER-visible payload. Documented
// exception: worker directory dailyRate stays visible (shared operational
// context for site planning — ratified as-is).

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
  materialId?: string
  supplierId?: string
  poId?: string
  deliveryId?: string
  workerRecordId?: string
  assignmentId?: string
  supervisorUserId?: string
  workerUserId?: string
  paymentId?: string
} = {}

const today = () => new Date().toISOString().slice(0, 10)

describe('MJG-077 — interim WORKER read scope (isolated server)', () => {
  test('01 register constructor OWNER (the suite’s only register call)', async () => {
    const r = await call('/api/auth/register', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG077 Owner',
        email: 'mjg077-owner@mjengo-test.test',
        password: 'OwnerPass#2026!',
        organizationName: 'MJG077 Constructors',
      },
    })
    expect(r.status).toBe(200)
    expect(Object.keys(jars.owner)).toContain('mjengo_session')
  })

  test('02 seed: site + material @700 + stock IN 100 + supplier', async () => {
    const site = await call('/api/sites', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG077 Tower', location: 'Nairobi, Test' },
    })
    expect(site.status).toBe(201)
    S.siteId = data(site)?.id

    const material = await call('/api/materials', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG077 Cement', unit: 'BAG', unitCost: 700 },
    })
    expect(material.status).toBe(201)
    S.materialId = data(material)?.id

    const stockIn = await call('/api/inventory/movements', {
      method: 'POST',
      session: 'owner',
      body: {
        siteId: S.siteId,
        materialId: S.materialId,
        type: 'IN',
        quantity: 100,
        reason: 'opening stock',
      },
    })
    expect([200, 201]).toContain(stockIn.status)

    const supplier = await call('/api/suppliers', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG077 Supplies Ltd',
        phone: '+254 700 100 001',
        email: 'sales@mjg077supplies.test',
        category: 'Cement',
      },
    })
    expect(supplier.status).toBe(201)
    S.supplierId = data(supplier)?.id
  })

  test('03 seed: PO 120 @700 + delivery verified → on hand 220', async () => {
    const po = await call('/api/purchase-orders', {
      method: 'POST',
      session: 'owner',
      body: {
        siteId: S.siteId,
        supplierId: S.supplierId,
        items: [{ materialId: S.materialId, quantity: 120, unitCost: 700 }],
      },
    })
    expect(po.status).toBe(201)
    S.poId = data(po)?.id
    expect(data(po)?.total).toBe(120 * 700) // 84,000 — OWNER sees the total
    expect(data(po)?.items?.[0]?.unitCost).toBe(700)

    const delivery = await call('/api/deliveries', {
      method: 'POST',
      session: 'owner',
      body: {
        siteId: S.siteId,
        purchaseOrderId: S.poId,
        items: [{ materialId: S.materialId, quantityDelivered: 120 }],
      },
    })
    expect(delivery.status).toBe(201)
    S.deliveryId = data(delivery)?.id

    const verify = await call(`/api/deliveries/${S.deliveryId}/verify`, {
      method: 'POST',
      session: 'owner',
      body: { decision: 'VERIFIED' },
    })
    expect(verify.status).toBe(200)
  })

  test('04 seed: worker record → assignment ACTIVE → attendance 8h', async () => {
    const worker = await call('/api/workers', {
      method: 'POST',
      session: 'owner',
      body: { name: 'MJG077 Site Worker', phone: '+254 700 100 002', trade: 'MASON' },
    })
    expect(worker.status).toBe(201)
    S.workerRecordId = data(worker)?.id

    const assignment = await call('/api/assignments', {
      method: 'POST',
      session: 'owner',
      body: { workerId: S.workerRecordId, siteId: S.siteId },
    })
    expect(assignment.status).toBe(201)
    S.assignmentId = data(assignment)?.id

    const activate = await call(`/api/assignments/${S.assignmentId}`, {
      method: 'PATCH',
      session: 'owner',
      body: { status: 'ACTIVE' },
    })
    expect(activate.status).toBe(200)

    const attendance = await call('/api/attendance', {
      method: 'POST',
      session: 'owner',
      body: {
        siteId: S.siteId,
        date: today(),
        entries: [{ workerId: S.workerRecordId, status: 'PRESENT', hoursWorked: 8 }],
      },
    })
    expect([200, 201]).toContain(attendance.status)
  })

  test('05 OWNER adds SUPERVISOR + WORKER members; both can sign in', async () => {
    const sup = await call('/api/users', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG077 Supervisor',
        email: 'mjg077-supervisor@mjengo-test.test',
        password: 'SupPass#2026!',
        role: 'SUPERVISOR',
      },
    })
    expect(sup.status).toBe(201)
    S.supervisorUserId = data(sup)?.id

    const worker = await call('/api/users', {
      method: 'POST',
      session: 'owner',
      body: {
        name: 'MJG077 Member Worker',
        email: 'mjg077-worker@mjengo-test.test',
        password: 'WorkerPass#2026!',
        role: 'WORKER',
      },
    })
    expect(worker.status).toBe(201)
    S.workerUserId = data(worker)?.id

    const supLogin = await call('/api/auth/login', {
      method: 'POST',
      session: 'supervisor',
      body: { email: 'mjg077-supervisor@mjengo-test.test', password: 'SupPass#2026!' },
    })
    expect(supLogin.status).toBe(200)

    const workerLogin = await call('/api/auth/login', {
      method: 'POST',
      session: 'worker',
      body: { email: 'mjg077-worker@mjengo-test.test', password: 'WorkerPass#2026!' },
    })
    expect(workerLogin.status).toBe(200)
  })

  test('06 seed: payment 84,000 → supervisor approve 403 → OWNER approves → paid', async () => {
    const payment = await call('/api/payments', {
      method: 'POST',
      session: 'owner',
      body: {
        siteId: S.siteId,
        purchaseOrderId: S.poId,
        category: 'MATERIAL',
        method: 'BANK',
        amount: 84000,
        reference: 'MJG077-INV-001',
      },
    })
    expect(payment.status).toBe(201)
    S.paymentId = data(payment)?.id
    expect(data(payment)?.status).toBe('PENDING')

    const supApprove = await call(`/api/payments/${S.paymentId}/approve`, {
      method: 'POST',
      session: 'supervisor',
      body: {},
    })
    expect(supApprove.status).toBe(403)

    const ownerApprove = await call(`/api/payments/${S.paymentId}/approve`, {
      method: 'POST',
      session: 'owner',
      body: { decision: 'APPROVED' },
    })
    expect(ownerApprove.status).toBe(200)

    const markPaid = await call(`/api/payments/${S.paymentId}/mark-paid`, {
      method: 'POST',
      session: 'owner',
      body: {},
    })
    expect(markPaid.status).toBe(200)
    expect(data(markPaid)?.status).toBe('PAID')
  })

  test('07 MJG-077 #1: WORKER GET /api/payments → 403; OWNER + SUPERVISOR keep the ledger', async () => {
    const denied = await call('/api/payments', { session: 'worker' })
    expect(denied.status).toBe(403)
    expect(errMsg(denied)).toContain('OWNER or SUPERVISOR')

    const ownerLedger = await call('/api/payments', { session: 'owner' })
    expect(ownerLedger.status).toBe(200)
    const ownerRows = data(ownerLedger) as Array<Record<string, unknown>>
    expect(Array.isArray(ownerRows)).toBe(true)
    const paid = ownerRows.find((p) => p.id === S.paymentId)
    expect(paid?.amount).toBe(84000) // OWNER still sees amounts
    expect(paid?.reference).toBe('MJG077-INV-001')
    expect(paid?.status).toBe('PAID')

    const supLedger = await call('/api/payments', { session: 'supervisor' })
    expect(supLedger.status).toBe(200)
    expect((data(supLedger) as unknown[]).some((p: any) => p.id === S.paymentId)).toBe(true)
  })

  test('08 MJG-077 #2: WORKER directory = { id, name } only; OWNER keeps full shape', async () => {
    const workerView = await call('/api/users', { session: 'worker' })
    expect(workerView.status).toBe(200)
    const workerRows = data(workerView) as Array<Record<string, unknown>>
    expect(workerRows.length).toBeGreaterThanOrEqual(3) // owner + supervisor + worker
    for (const row of workerRows) {
      expect(Object.keys(row).sort()).toEqual(['id', 'name'])
      expect(row).not.toHaveProperty('email')
      expect(row).not.toHaveProperty('role')
      expect(row).not.toHaveProperty('createdAt')
    }
    expect(workerRows.some((row) => row.id === S.workerUserId)).toBe(true)

    const ownerView = await call('/api/users', { session: 'owner' })
    expect(ownerView.status).toBe(200)
    const ownerRows = data(ownerView) as Array<Record<string, unknown>>
    expect(ownerRows.length).toBe(workerRows.length) // same directory, wider scope
    for (const row of ownerRows) {
      expect(row).toHaveProperty('email')
      expect(row).toHaveProperty('role')
      expect(row).toHaveProperty('createdAt')
    }
    const supervisorRow = ownerRows.find((row) => row.id === S.supervisorUserId)
    expect(supervisorRow?.role).toBe('SUPERVISOR')
    expect(supervisorRow?.email).toBe('mjg077-supervisor@mjengo-test.test')

    const supView = await call('/api/users', { session: 'supervisor' })
    expect(supView.status).toBe(200)
    for (const row of data(supView) as Array<Record<string, unknown>>) {
      expect(row).toHaveProperty('email')
      expect(row).toHaveProperty('role')
    }
  })

  test('09 MJG-077 #3: OWNER/SUPERVISOR dashboard keeps the golden-suite math', async () => {
    const ownerDash = await call('/api/dashboard', { session: 'owner' })
    expect(ownerDash.status).toBe(200)
    const om = data(ownerDash)?.metrics
    expect(om?.totalSites).toBe(1)
    expect(om?.activeSites).toBe(0)
    expect(om?.stockValue).toBe(220 * 700) // 154,000 — identical to golden test 19
    expect(om?.pendingDeliveries).toBe(0)
    expect(om?.evidenceAwaiting).toBe(0)
    expect(om?.paymentsAwaiting).toBe(0)
    expect(om?.workforceToday).toBe(1)
    expect(om?.monthlySpend).toBe(84000) // identical to golden test 19
    // OWNER feed still carries payment entries (amount-bearing titles allowed).
    const ownerRecent = data(ownerDash)?.recent as Array<Record<string, unknown>>
    expect(ownerRecent.some((entry) => entry.kind === 'PAYMENT')).toBe(true)

    const supDash = await call('/api/dashboard', { session: 'supervisor' })
    expect(supDash.status).toBe(200)
    const sm = data(supDash)?.metrics
    expect(sm?.stockValue).toBe(220 * 700)
    expect(sm?.monthlySpend).toBe(84000)
    expect(sm?.totalSites).toBe(1)
  })

  test('10 MJG-077 #3: WORKER dashboard has NO money metrics, keeps operations', async () => {
    const r = await call('/api/dashboard', { session: 'worker' })
    expect(r.status).toBe(200)
    const m = data(r)?.metrics
    expect(m?.monthlySpend).toBeUndefined() // money aggregate stripped
    expect(m?.stockValue).toBeUndefined() // money aggregate stripped
    // Operational counts/progress stay intact.
    expect(m?.totalSites).toBe(1)
    expect(m?.activeSites).toBe(0)
    expect(m?.pendingDeliveries).toBe(0)
    expect(m?.evidenceAwaiting).toBe(0)
    expect(m?.paymentsAwaiting).toBe(0)
    expect(m?.workforceToday).toBe(1)
    // Activity feed: PAYMENT entries embed amounts in their titles — stripped.
    const recent = data(r)?.recent as Array<Record<string, unknown>>
    expect(recent.some((entry) => entry.kind === 'PAYMENT')).toBe(false)
    // Site progress cards stay.
    expect(data(r)?.sites?.[0]?.name).toBe('MJG077 Tower')
    expect(data(r)?.sites?.[0]?.milestonesTotal).toBe(0)
  })

  test('11 MJG-077 #4: WORKER PO list/detail have no unitCost/total; OWNER does', async () => {
    const workerList = await call('/api/purchase-orders', { session: 'worker' })
    expect(workerList.status).toBe(200)
    const workerRows = data(workerList) as Array<Record<string, unknown>>
    expect(workerRows.length).toBeGreaterThanOrEqual(1)
    for (const row of workerRows) {
      expect(row).not.toHaveProperty('total')
      for (const item of row.items as Array<Record<string, unknown>>) {
        expect(item).not.toHaveProperty('unitCost')
        expect(item).toHaveProperty('materialName')
        expect(item).toHaveProperty('quantity')
      }
    }

    const workerDetail = await call(`/api/purchase-orders/${S.poId}`, { session: 'worker' })
    expect(workerDetail.status).toBe(200)
    expect(data(workerDetail)).not.toHaveProperty('total')
    for (const item of data(workerDetail)?.items as Array<Record<string, unknown>>) {
      expect(item).not.toHaveProperty('unitCost')
      expect(item?.materialName).toBe('MJG077 Cement')
      expect(item?.quantity).toBe(120)
    }

    const ownerList = await call('/api/purchase-orders', { session: 'owner' })
    expect(ownerList.status).toBe(200)
    const ownerRows = data(ownerList) as Array<Record<string, unknown>>
    const own = ownerRows.find((row) => row.id === S.poId)
    expect(own?.total).toBe(84000) // OWNER unchanged
    expect((own?.items as Array<Record<string, unknown>>)[0]?.unitCost).toBe(700)

    const ownerDetail = await call(`/api/purchase-orders/${S.poId}`, { session: 'owner' })
    expect(ownerDetail.status).toBe(200)
    expect(data(ownerDetail)?.total).toBe(84000)
    expect(data(ownerDetail)?.items?.[0]?.unitCost).toBe(700)
  })

  // ─── MJG-087 — RATIFIED read scope: residuals + money-field key walk ────────

  test('12 MJG-087 #1: WORKER inventory rows carry NO unitCost; OWNER keeps values', async () => {
    const workerRows = await call('/api/inventory', { session: 'worker' })
    expect(workerRows.status).toBe(200)
    const rows = data(workerRows) as Array<Record<string, unknown>>
    expect(rows.length).toBeGreaterThanOrEqual(1)
    for (const row of rows) {
      expect(row).not.toHaveProperty('unitCost') // money ingredient stripped
      expect(row).toHaveProperty('materialName')
      expect(row).toHaveProperty('quantity')
      expect(row).toHaveProperty('unit')
      expect(row).toHaveProperty('siteName')
    }

    const ownerRows = await call('/api/inventory', { session: 'owner' })
    expect(ownerRows.status).toBe(200)
    const own = (data(ownerRows) as Array<Record<string, unknown>>)[0]
    expect(own?.unitCost).toBe(700) // OWNER byte-unchanged
    expect(own?.quantity).toBe(220)

    const supRows = await call('/api/inventory', { session: 'supervisor' })
    expect(supRows.status).toBe(200)
    for (const row of data(supRows) as Array<Record<string, unknown>>) {
      expect(row).toHaveProperty('unitCost')
    }
  })

  test('13 MJG-087 #2: WORKER materials directory has no unitCost; OWNER does', async () => {
    const workerRows = await call('/api/materials', { session: 'worker' })
    expect(workerRows.status).toBe(200)
    const rows = data(workerRows) as Array<Record<string, unknown>>
    expect(rows.length).toBeGreaterThanOrEqual(1)
    for (const row of rows) {
      expect(row).not.toHaveProperty('unitCost')
      expect(row).toHaveProperty('name')
      expect(row).toHaveProperty('unit')
      expect(row).toHaveProperty('category')
    }

    const ownerRows = await call('/api/materials', { session: 'owner' })
    expect(ownerRows.status).toBe(200)
    expect((data(ownerRows) as Array<Record<string, unknown>>)[0]?.unitCost).toBe(700)
  })

  test('14 MJG-087 #3: money-field key walk over every WORKER-visible payload', async () => {
    const MONEY_KEYS = new Set([
      'unitCost',
      'total',
      'stockValue',
      'monthlySpend',
      'amount',
    ])

    const walk = (node: unknown, path: string, violations: string[]) => {
      if (Array.isArray(node)) {
        node.forEach((entry, i) => walk(entry, `${path}[${i}]`, violations))
        return
      }
      if (node !== null && typeof node === 'object') {
        for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
          if (MONEY_KEYS.has(key)) violations.push(`${path}.${key}`)
          walk(value, `${path}.${key}`, violations)
        }
      }
    }

    // Ratified WORKER-visible surfaces (payments is 403 → covered by #1).
    const surfaces: Array<[string, string]> = [
      ['deliveries', '/api/deliveries'],
      ['purchase-orders', '/api/purchase-orders'],
      ['inventory', '/api/inventory'],
      ['materials', '/api/materials'],
      ['dashboard', '/api/dashboard'],
      ['users', '/api/users'],
      ['sites', '/api/sites'],
      ['milestones', `/api/milestones?siteId=${S.siteId}`],
    ]
    for (const [label, path] of surfaces) {
      const r = await call(path, { session: 'worker' })
      expect([200, 403]).toContain(r.status)
      if (r.status === 200) {
        const violations: string[] = []
        walk(data(r), label, violations)
        expect(violations).toEqual([])
      }
    }

    // Documented exception (ratified as-is): the worker directory keeps
    // dailyRate — shared operational context, not a financial ledger field.
    const workers = await call('/api/workers', { session: 'worker' })
    expect(workers.status).toBe(200)
  })
})
