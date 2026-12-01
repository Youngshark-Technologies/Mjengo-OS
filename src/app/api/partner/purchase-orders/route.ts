import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { handle, ok, ApiError, parseQuery, requireUser } from '@/lib/api-helpers'
import type { MaterialUnit, POStatus, PartnerPurchaseOrderDTO } from '@/lib/types'

export const dynamic = 'force-dynamic'

// MJG-035 — partner portal: a SUPPLIER organization's view of the purchase
// orders addressed to it. Visibility rules:
//   - only POs whose supplier record is LINKED to this organization;
//   - only POs that actually left the constructor's desk: DRAFT never leaves
//     the constructor org (SENT / RECEIVED / CANCELLED are visible);
//   - read-only: the constructor's human workflow (verify delivery, pay)
//     remains untouched in this phase (MJG-036 tracks accept/acknowledge).

const poInclude = {
  items: { include: { material: true } },
  site: true,
  supplier: { include: { organization: { select: { name: true } } } },
} satisfies Prisma.PurchaseOrderInclude

type PurchaseOrderWithRelations = Prisma.PurchaseOrderGetPayload<{ include: typeof poInclude }>

function toPartnerPODTO(po: PurchaseOrderWithRelations): PartnerPurchaseOrderDTO {
  const total = po.items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0)
  return {
    id: po.id,
    siteId: po.siteId,
    siteName: po.site.name,
    supplierId: po.supplierId,
    supplierName: po.supplier.name,
    status: po.status as POStatus,
    orderDate: po.orderDate.toISOString(),
    expectedDate: po.expectedDate ? po.expectedDate.toISOString() : null,
    notes: po.notes,
    total,
    // MJG-036 — partner ack scalars ride along for the portal UI (cheap).
    acknowledgedAt: po.acknowledgedAt ? po.acknowledgedAt.toISOString() : null,
    acknowledgedByOrganizationId: po.acknowledgedByOrganizationId,
    organizationName: po.supplier.organization.name,
    items: po.items.map(item => ({
      materialId: item.materialId,
      quantity: item.quantity,
      unitCost: item.unitCost,
      materialName: item.material.name,
      unit: item.material.unit as MaterialUnit,
    })),
  }
}

// MJG-072 parity (MJG-081) — optional page/pageSize pagination, exactly like
// the constructor list endpoints (see src/app/api/payments/route.ts):
// page >= 1, pageSize 1..100 (default 25); without page params the legacy
// behavior (single array, take: 500, no X-Total-Count header) is unchanged.
// Garbage values (page=0, pageSize=abc, …) fail parseQuery with a 400 whose
// message names the offending parameter.
const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
})

// GET /api/partner/purchase-orders?[&page=&pageSize=] — newest first. With
// page, the response carries an org-filtered X-Total-Count (total across ALL
// linked suppliers of this partner org) and returns that slice
// (skip=(page-1)*pageSize, take=pageSize); the id tiebreaker keeps slices
// deterministic when orderDate ties (same ms).
export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser()
    if (user.organizationType !== 'SUPPLIER') {
      throw new ApiError(403, 'The partner portal is available to supplier organizations')
    }

    const { page, pageSize } = parseQuery(req, querySchema)

    // Supplier records across ALL constructor orgs that point at this partner org.
    const linkedSupplierIds = await db.supplier.findMany({
      where: { partnerOrganizationId: user.organizationId },
      select: { id: true },
    })

    const where: Prisma.PurchaseOrderWhereInput = {
      supplierId: { in: linkedSupplierIds.map(s => s.id) },
      status: { not: 'DRAFT' },
    }
    // pageSize only applies when page is present; no params → legacy take: 500.
    const paged = page !== undefined
    const take = paged ? (pageSize ?? 25) : 500

    const [pos, total] = await Promise.all([
      db.purchaseOrder.findMany({
        where,
        orderBy: [{ orderDate: 'desc' }, { id: 'desc' }],
        include: poInclude,
        skip: paged ? (page - 1) * take : undefined,
        take,
      }),
      paged ? db.purchaseOrder.count({ where }) : Promise.resolve(0),
    ])

    const rows = pos.map(toPartnerPODTO)
    if (!paged) return ok(rows)
    return NextResponse.json(
      { data: rows },
      { headers: { 'X-Total-Count': String(total) } },
    )
  })
}
