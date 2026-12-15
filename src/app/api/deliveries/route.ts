import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { db } from '@/lib/db'
import {
  ApiError,
  findOrgRecord,
  handle,
  ok,
  parseBody,
  parseQuery,
  requireUser,
} from '@/lib/api-helpers'
import {
  DELIVERY_STATUS_VALUES,
  type DeliveryDTO,
  type DeliveryStatus,
  type MaterialUnit,
} from '@/lib/types'

// ─── DTO mapping ──────────────────────────────────────────────────────────────
// NOTE: Delivery carries verifiedById but no verifiedBy relation in the schema,
// so verifier names are resolved with a separate org-scoped User query.
// MJG-085: acknowledgedById points at the carrier org's user (cross-org by
// design — the hauler's session acks the task), so the acknowledger map is
// resolved by id across orgs; the ids originate from THIS org's own delivery
// rows, and only the display name is exposed.

const deliveryInclude = {
  items: { include: { material: true } },
  site: true,
  supplier: true,
  // MJG-016: deliveries created against a PO may carry no explicit supplier;
  // the PO's supplier is the display fallback (also repairs legacy rows).
  purchaseOrder: { include: { supplier: true } },
} satisfies Prisma.DeliveryInclude

type DeliveryWithRelations = Prisma.DeliveryGetPayload<{ include: typeof deliveryInclude }>

function toDeliveryDTO(
  delivery: DeliveryWithRelations,
  verifiedByName: string | null,
  acknowledgedByName: string | null,
): DeliveryDTO {
  return {
    id: delivery.id,
    siteId: delivery.siteId,
    siteName: delivery.site.name,
    purchaseOrderId: delivery.purchaseOrderId,
    // MJG-016: explicit supplier wins, then the linked PO's supplier, then null.
    supplierName: delivery.supplier?.name ?? delivery.purchaseOrder?.supplier?.name ?? null,
    status: delivery.status as DeliveryStatus,
    deliveredAt: delivery.deliveredAt.toISOString(),
    verifiedByName,
    verifiedAt: delivery.verifiedAt ? delivery.verifiedAt.toISOString() : null,
    // MJG-085 — carrier ack stamp + acknowledger display name (null until the
    // LOGISTICS partner acknowledges the pickup).
    acknowledgedAt: delivery.acknowledgedAt ? delivery.acknowledgedAt.toISOString() : null,
    acknowledgedByName,
    notes: delivery.notes,
    items: delivery.items.map(item => ({
      materialId: item.materialId,
      materialName: item.material.name,
      unit: item.material.unit as MaterialUnit,
      quantityDelivered: item.quantityDelivered,
      quantityAccepted: item.quantityAccepted,
    })),
  }
}

async function verifierNameMap(ids: (string | null)[], organizationId: string): Promise<Map<string, string>> {
  const uniqueIds = [...new Set(ids.filter((id): id is string => id !== null))]
  if (uniqueIds.length === 0) return new Map()
  const verifiers = await db.user.findMany({
    where: { organizationId, id: { in: uniqueIds } },
    select: { id: true, name: true },
  })
  return new Map(verifiers.map(v => [v.id, v.name]))
}

// MJG-085 — acknowledgers belong to the carrier (LOGISTICS) organization, so
// unlike verifierNameMap this lookup is NOT org-scoped. That is safe: the ids
// come from this org's own deliveries (acknowledge is carrier-org guarded),
// and the only value surfaced is the display name.
async function acknowledgerNameMap(ids: (string | null)[]): Promise<Map<string, string>> {
  const uniqueIds = [...new Set(ids.filter((id): id is string => id !== null))]
  if (uniqueIds.length === 0) return new Map()
  const acknowledgers = await db.user.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, name: true },
  })
  return new Map(acknowledgers.map(a => [a.id, a.name]))
}

// ─── Validation ───────────────────────────────────────────────────────────────

const listQuerySchema = z.object({
  siteId: z.string().min(1).optional(),
  status: z.enum(DELIVERY_STATUS_VALUES).optional(),
  // MJG-072 — optional page/pageSize pagination (see GET below).
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
})

const deliveryItemSchema = z.object({
  materialId: z.string().min(1, 'materialId is required'),
  quantityDelivered: z.number().positive('quantityDelivered must be greater than 0'),
})

const createDeliverySchema = z.object({
  siteId: z.string().min(1, 'siteId is required'),
  purchaseOrderId: z.union([z.string().min(1), z.literal('')]).nullish().transform(v => (v ? v : null)),
  supplierId: z.union([z.string().min(1), z.literal('')]).nullish().transform(v => (v ? v : null)),
  // MJG-036 — optional LOGISTICS partner org assigned to haul this delivery.
  // Cross-org reference is deliberate (same pattern as partner PO visibility).
  carrierOrganizationId: z.union([z.string().min(1), z.literal('')]).nullish().transform(v => (v ? v : null)),
  notes: z.string().nullish().transform(v => v ?? ''),
  items: z.array(deliveryItemSchema).min(1, 'At least one item is required'),
})

// ─── GET /api/deliveries — list deliveries, optional siteId/status filters ────
// MJG-072: with page, returns that slice and an org-filtered X-Total-Count
// header; without page params the legacy behavior (array, take: 500, no
// header) is unchanged. id tiebreaker keeps slices deterministic on ties.
export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser()
    const query = await parseQuery(req, listQuerySchema)

    const where: Prisma.DeliveryWhereInput = {
      organizationId: user.organizationId,
      ...(query.siteId ? { siteId: query.siteId } : {}),
      ...(query.status ? { status: query.status } : {}),
    }
    // pageSize only applies when page is present; no params → legacy take: 500.
    const paged = query.page !== undefined
    const take = paged ? (query.pageSize ?? 25) : 500

    const [deliveries, total] = await Promise.all([
      db.delivery.findMany({
        where,
        include: deliveryInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: paged ? (query.page! - 1) * take : undefined,
        take,
      }),
      paged ? db.delivery.count({ where }) : Promise.resolve(0),
    ])

    const [names, ackNames] = await Promise.all([
      verifierNameMap(deliveries.map(d => d.verifiedById), user.organizationId),
      // MJG-085 — carrier acknowledgers resolve cross-org (see above).
      acknowledgerNameMap(deliveries.map(d => d.acknowledgedById)),
    ])
    const rows = deliveries.map(d =>
      toDeliveryDTO(
        d,
        (d.verifiedById && names.get(d.verifiedById)) || null,
        (d.acknowledgedById && ackNames.get(d.acknowledgedById)) || null,
      ),
    )
    if (!paged) return ok(rows)
    return NextResponse.json(
      { data: rows },
      { headers: { 'X-Total-Count': String(total) } },
    )
  })
}

// ─── POST /api/deliveries — anyone records an incoming delivery ───────────────

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(['OWNER', 'SUPERVISOR', 'WORKER'], { orgType: ['CONSTRUCTOR'] })
    const body = await parseBody(req, createDeliverySchema)

    // Org-ownership checks (404 keeps cross-tenant ids indistinguishable).
    await findOrgRecord(db.site, body.siteId, user.organizationId, 'Site')
    let poSupplierId: string | null = null
    if (body.purchaseOrderId) {
      // MJG-016: the PO is loaded anyway for the ownership check — capture its
      // supplier so the delivery denormalizes it when none is explicitly given.
      const po = await findOrgRecord(db.purchaseOrder, body.purchaseOrderId, user.organizationId, 'Purchase order')
      poSupplierId = po.supplierId
    }
    if (body.supplierId) {
      await findOrgRecord(db.supplier, body.supplierId, user.organizationId, 'Supplier')
    }
    // MJG-036 — the carrier must be a real LOGISTICS organization. Unknown
    // reference → 404 (like every other referenced entity above, keeping
    // cross-tenant ids indistinguishable); wrong org type → 422.
    if (body.carrierOrganizationId) {
      const carrier = await db.organization.findUnique({
        where: { id: body.carrierOrganizationId },
        select: { id: true, type: true },
      })
      if (!carrier) throw new ApiError(404, 'Carrier organization not found')
      if (carrier.type !== 'LOGISTICS') {
        throw new ApiError(422, 'Only LOGISTICS organizations can be assigned as the delivery carrier')
      }
    }

    const materialIds = [...new Set(body.items.map(item => item.materialId))]
    const materials = await db.material.findMany({
      where: { organizationId: user.organizationId, id: { in: materialIds } },
      select: { id: true },
    })
    if (materials.length !== materialIds.length) {
      throw new ApiError(404, 'Material not found')
    }

    const delivery = await db.delivery.create({
      data: {
        organizationId: user.organizationId,
        siteId: body.siteId,
        purchaseOrderId: body.purchaseOrderId,
        // MJG-016: explicit supplier wins; otherwise inherit the PO's supplier.
        supplierId: body.supplierId ?? poSupplierId,
        carrierOrganizationId: body.carrierOrganizationId,
        status: 'PENDING',
        notes: body.notes,
        items: {
          create: body.items.map(item => ({
            materialId: item.materialId,
            quantityDelivered: item.quantityDelivered,
          })),
        },
      },
      include: deliveryInclude,
    })
    return ok(toDeliveryDTO(delivery, null, null), 201)
  })
}
