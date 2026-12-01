import { Prisma } from '@prisma/client'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, handle, ok, parseQuery, requireUser } from '@/lib/api-helpers'
import type { DeliveryStatus, MaterialUnit, POStatus, PartnerDeliveryTaskDTO } from '@/lib/types'

export const dynamic = 'force-dynamic'

// MJG-036 (b) — logistics partner portal: delivery tasks assigned to this
// organization. A constructor picks the carrier at delivery creation
// (Delivery.carrierOrganizationId — a deliberate cross-org reference, like
// partner PO visibility). Read-only listing here; the only partner-side write
// is the delivery acknowledge endpoint, which NEVER touches the constructor's
// human delivery-verification / stock flow.
//
// MJG-079 — a hauler must see WHAT and WHERE to haul. Each task row now
// carries:
//   - siteLocation: the Site model stores a single free-form `location`
//     string (prisma/schema.prisma Site.location) — that is what we expose;
//     there is no structured street/city address on the model to surface.
//   - items[]: the delivery's load contents — materialId, materialName,
//     unit (Material carries a `unit` enum-ish string) and quantityDelivered.
//     Financial fields (Material.unitCost, PO line unitCost/total) are
//     deliberately NOT mapped: the hauler needs logistics facts, not money.

const taskInclude = {
  site: { select: { name: true, location: true } },
  purchaseOrder: { select: { status: true } },
  organization: { select: { name: true } },
  items: { include: { material: { select: { name: true, unit: true } } } },
} satisfies Prisma.DeliveryInclude

type DeliveryWithRelations = Prisma.DeliveryGetPayload<{ include: typeof taskInclude }>

// MJG-079 — enriched task row. Declared LOCALLY (this file only) as the
// shared PartnerDeliveryTaskDTO plus the new logistics-facts fields, because
// src/lib/types.ts is consumed by the acknowledge route and the partner view,
// which are outside this change's file reservation.
export interface PartnerDeliveryTaskItemDTO {
  materialId: string
  materialName: string
  unit: MaterialUnit
  quantityDelivered: number
}

export type EnrichedPartnerDeliveryTaskDTO = PartnerDeliveryTaskDTO & {
  siteLocation: string
  items: PartnerDeliveryTaskItemDTO[]
}

function toDeliveryTaskDTO(delivery: DeliveryWithRelations): EnrichedPartnerDeliveryTaskDTO {
  return {
    id: delivery.id,
    siteId: delivery.siteId,
    siteName: delivery.site.name,
    siteLocation: delivery.site.location,
    purchaseOrderId: delivery.purchaseOrderId,
    purchaseOrderStatus: (delivery.purchaseOrder?.status as POStatus) ?? null,
    constructorName: delivery.organization.name,
    status: delivery.status as DeliveryStatus,
    deliveredAt: delivery.deliveredAt.toISOString(),
    acknowledgedAt: delivery.acknowledgedAt ? delivery.acknowledgedAt.toISOString() : null,
    notes: delivery.notes,
    items: delivery.items.map(item => ({
      materialId: item.materialId,
      materialName: item.material.name,
      unit: item.material.unit as MaterialUnit,
      quantityDelivered: item.quantityDelivered,
    })),
  }
}

// MJG-072 parity — optional page/pageSize pagination mirroring the
// constructor list endpoints (/api/payments, /api/deliveries): page >= 1,
// pageSize 1..100 (default 25 when only page is given). Garbage values → 400
// with the offending parameter named in the message. WITHOUT `page` the
// legacy behavior is byte-identical: single array, take 500, no header.
const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
})

// ─── GET /api/partner/delivery-tasks — newest first; MJG-072 pagination ───────

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser()
    if (user.organizationType !== 'LOGISTICS') {
      throw new ApiError(403, 'The partner portal is available to logistics organizations')
    }
    const { page, pageSize } = parseQuery(req, listQuerySchema)

    // Tenancy scoping UNCHANGED (MJG-036): this logistics org sees only the
    // deliveries it was picked to haul — never another carrier's tasks.
    const where: Prisma.DeliveryWhereInput = { carrierOrganizationId: user.organizationId }

    // pageSize only applies when page is present; no params → legacy take: 500.
    const paged = page !== undefined
    const take = paged ? (pageSize ?? 25) : 500

    const [deliveries, total] = await Promise.all([
      db.delivery.findMany({
        where,
        include: taskInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: paged ? (page - 1) * take : undefined,
        take,
      }),
      paged ? db.delivery.count({ where }) : Promise.resolve(0),
    ])

    const rows = deliveries.map(toDeliveryTaskDTO)
    if (!paged) return ok(rows)
    // X-Total-Count is the carrier-org-filtered total, not the page size.
    return NextResponse.json(
      { data: rows },
      { headers: { 'X-Total-Count': String(total) } },
    )
  })
}
