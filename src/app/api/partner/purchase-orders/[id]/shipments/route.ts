import { Prisma, type Shipment } from '@prisma/client'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ApiError, handle, ok, optionalDate, parseBody, requireUser } from '@/lib/api-helpers'
import type { POStatus, ShipmentDTO, ShipmentItemLineDTO } from '@/lib/types'

export const dynamic = 'force-dynamic'

// MJG-036 (c) — supplier partner shipment log. A SUPPLIER partner org logs
// carrier/tracking facts against a purchase order it can see (MJG-035 rules:
// supplier record LINKED to this org; DRAFT never left the constructor →
// indistinguishable 404). Logging rides a live order: the PO FSM must be
// SENT or RECEIVED — CANCELLED is a terminal dead order → 422. Shipments are
// a partner-side log: no stock, no PO status change, no payment effect.
// MJG-080 — the same log entry may carry an OPTIONAL items[] array with
// per-line delivered quantities ([{ materialId, quantityDelivered }]), so
// over/short delivery is recorded partner-side and persists as a JSON column
// (Shipment.items) enriched for display; the carrier-only MJG-036 shape stays
// valid unchanged.

function toShipmentDTO(shipment: Shipment): ShipmentDTO {
  return {
    id: shipment.id,
    purchaseOrderId: shipment.purchaseOrderId,
    organizationId: shipment.organizationId,
    carrierName: shipment.carrierName,
    trackingNo: shipment.trackingNo,
    shippedAt: shipment.shippedAt ? shipment.shippedAt.toISOString() : null,
    estimatedArrival: shipment.estimatedArrival ? shipment.estimatedArrival.toISOString() : null,
    notes: shipment.notes,
    items: toShipmentItemLines(shipment.items), // MJG-080
    createdAt: shipment.createdAt.toISOString(),
  }
}

// MJG-080 — defensively normalize the persisted JSON column into typed display
// lines. NULL (legacy MJG-036 rows, or shipments logged without items[])
// surfaces as null; anything not matching the stored shape is surfaced as null
// rather than leaking malformed data to clients.
function toShipmentItemLines(items: Shipment['items']): ShipmentItemLineDTO[] | null {
  if (!Array.isArray(items)) return null
  const lines: ShipmentItemLineDTO[] = []
  for (const raw of items) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
    const line = raw as Record<string, unknown>
    if (
      typeof line.materialId !== 'string' ||
      typeof line.materialName !== 'string' ||
      typeof line.quantityOrdered !== 'number' ||
      typeof line.quantityDelivered !== 'number'
    ) {
      return null
    }
    lines.push({
      materialId: line.materialId,
      materialName: line.materialName,
      quantityOrdered: line.quantityOrdered,
      quantityDelivered: line.quantityDelivered,
    })
  }
  return lines
}

// ─── Validation ───────────────────────────────────────────────────────────────
// .strict() rejects unknown fields outright (silent stripping would hide typos
// like `trakingNo`); optionalDate accepts ISO date/datetime, '' or null.
// MJG-080 — because the body stays STRICT, a legacy flat `quantity` key would
// die as a generic zod "Unrecognized key" error. The authored preprocess below
// intercepts the raw body first and points partners at items[] instead.

const createShipmentSchema = z.preprocess(
  raw => {
    if (raw !== null && typeof raw === 'object') {
      const candidate = raw as Record<string, unknown>
      // MJG-080 — authored migration guard: the strict body would reject a
      // legacy flat `quantity` with a generic zod "Unrecognized key" error;
      // intercept it first and point partners at items[] instead.
      if ('quantity' in candidate) {
        throw new ApiError(
          400,
          'Use items[] for per-line delivered quantities (MJG-080); a single quantity is not accepted',
        )
      }
      // MJG-081 — authored guard so a missing/empty/non-string carrierName
      // surfaces EXACTLY 'carrierName is required' (parseBody prepends the
      // issue path to field-level zod issues, which would dilute the message).
      if (typeof candidate.carrierName !== 'string' || candidate.carrierName.length === 0) {
        throw new ApiError(400, 'carrierName is required')
      }
    }
    return raw
  },
  z
    .object({
      // MJG-081 — field-level authored messages stay as defense-in-depth for
      // shapes the preprocess guard does not intercept.
      carrierName: z.string({ error: 'carrierName is required' }).min(1, 'carrierName is required'),
      trackingNo: z.string().nullish().transform(v => (v && v.length > 0 ? v : null)),
      shippedAt: optionalDate,
      estimatedArrival: optionalDate,
      notes: z.string().nullish().transform(v => (v && v.length > 0 ? v : null)),
      // MJG-080 — optional per-line delivered quantities, ≤ 50 lines per log entry.
      items: z
        .array(
          z.object({
            materialId: z.string().min(1),
            quantityDelivered: z.number().positive(),
          }),
        )
        .max(50)
        .optional(),
    })
    .strict(),
)

async function findVisiblePartnerPO(id: string, partnerOrganizationId: string) {
  return db.purchaseOrder.findFirst({
    where: {
      id,
      status: { not: 'DRAFT' },
      supplier: { partnerOrganizationId },
    },
    select: {
      id: true,
      status: true,
      // MJG-080 — the ordered lines back the items[] validation below.
      items: { select: { materialId: true, quantity: true, material: { select: { name: true } } } },
    },
  })
}

// ─── POST /api/partner/purchase-orders/[id]/shipments — log a shipment ────────

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params
    const user = await requireUser()
    if (user.organizationType !== 'SUPPLIER') {
      throw new ApiError(403, 'The partner portal is available to supplier organizations')
    }
    const body = await parseBody(req, createShipmentSchema)

    const po = await findVisiblePartnerPO(id, user.organizationId)
    if (!po) throw new ApiError(404, 'Purchase order not found')

    const status = po.status as POStatus
    if (status !== 'SENT' && status !== 'RECEIVED') {
      throw new ApiError(
        422,
        `Shipments can only be logged against a SENT or RECEIVED purchase order (current status: ${status})`,
      )
    }

    // MJG-080 — validate items[] against the PO's ordered lines, then persist
    // the enriched display shape [{ materialId, materialName, quantityOrdered,
    // quantityDelivered }] into the additive JSON column.
    let items: ShipmentItemLineDTO[] | null = null
    if (body.items) {
      const seen = new Set<string>()
      items = body.items.map(line => {
        if (seen.has(line.materialId)) {
          throw new ApiError(
            400,
            `materialId ${line.materialId} is repeated in items[] — log one line per material`,
          )
        }
        seen.add(line.materialId)

        const ordered = po.items.find(item => item.materialId === line.materialId)
        if (!ordered) {
          throw new ApiError(400, `materialId ${line.materialId} is not a line of this purchase order`)
        }

        // MJG-080 over-delivery bound: a logged line may not exceed 10× the
        // PO line's ordered quantity. Legitimate partial over-shipments pass
        // (the bound is inclusive at exactly 10×); anything beyond 10× is
        // treated as a unit mismatch (e.g. pallets vs bags) and rejected so
        // the constructor's over/short picture stays trustworthy.
        if (line.quantityDelivered > ordered.quantity * 10) {
          throw new ApiError(
            400,
            `Over-delivery beyond 10× the ordered quantity rejected (material ${ordered.material.name}: ordered ${ordered.quantity}, delivered ${line.quantityDelivered})`,
          )
        }

        return {
          materialId: line.materialId,
          materialName: ordered.material.name,
          quantityOrdered: ordered.quantity,
          quantityDelivered: line.quantityDelivered,
        }
      })
    }

    const shipment = await db.shipment.create({
      data: {
        purchaseOrderId: po.id,
        organizationId: user.organizationId, // tenancy anchor: the logging supplier org
        carrierName: body.carrierName,
        trackingNo: body.trackingNo,
        shippedAt: body.shippedAt,
        estimatedArrival: body.estimatedArrival,
        notes: body.notes,
        items: items ?? Prisma.DbNull, // MJG-080 — JSON column; SQL NULL when items[] omitted (backward compatible)
      },
    })
    return ok(toShipmentDTO(shipment), 201)
  })
}

// ─── GET /api/partner/purchase-orders/[id]/shipments — own log, newest first ──

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params
    const user = await requireUser()
    if (user.organizationType !== 'SUPPLIER') {
      throw new ApiError(403, 'The partner portal is available to supplier organizations')
    }

    const po = await findVisiblePartnerPO(id, user.organizationId)
    if (!po) throw new ApiError(404, 'Purchase order not found')

    const shipments = await db.shipment.findMany({
      where: { purchaseOrderId: po.id, organizationId: user.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    return ok(shipments.map(toShipmentDTO))
  })
}
