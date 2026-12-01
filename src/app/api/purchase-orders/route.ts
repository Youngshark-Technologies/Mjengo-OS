import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { db } from '@/lib/db'
import {
  ApiError,
  findOrgRecord,
  handle,
  ok,
  optionalDate,
  parseBody,
  parseQuery,
  requireUser,
} from '@/lib/api-helpers'
import { PO_STATUS_VALUES, type MaterialUnit, type POStatus, type PurchaseOrderDTO } from '@/lib/types'

// ─── DTO mapping ──────────────────────────────────────────────────────────────

const poInclude = {
  items: { include: { material: true } },
  site: true,
  supplier: true,
} satisfies Prisma.PurchaseOrderInclude

type PurchaseOrderWithRelations = Prisma.PurchaseOrderGetPayload<{ include: typeof poInclude }>

function toPurchaseOrderDTO(po: PurchaseOrderWithRelations): PurchaseOrderDTO {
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
    // MJG-036 — partner-ack scalars are cheap columns on the row itself.
    acknowledgedAt: po.acknowledgedAt ? po.acknowledgedAt.toISOString() : null,
    acknowledgedByOrganizationId: po.acknowledgedByOrganizationId,
    items: po.items.map(item => ({
      materialId: item.materialId,
      quantity: item.quantity,
      unitCost: item.unitCost,
      materialName: item.material.name,
      unit: item.material.unit as MaterialUnit,
    })),
  }
}

// MJG-077 — INTERIM least-privilege read scope (pending product sign-off):
// POs stay operationally visible to WORKER (deliveries reference them), but
// money never leaves the server: the row `total` and items[].unitCost are
// stripped and items are projected to material name + quantity only.
// OWNER/SUPERVISOR keep the full PurchaseOrderDTO; the { data } envelope and
// pagination behavior (X-Total-Count, slice math) are unchanged for all roles.
type Mjg077WorkerPoItem = { materialName: string; quantity: number }
type Mjg077WorkerPurchaseOrderDTO = Omit<PurchaseOrderDTO, 'total' | 'items'> & {
  items: Mjg077WorkerPoItem[]
}

function mjg077StripPoFinancials(po: PurchaseOrderDTO): Mjg077WorkerPurchaseOrderDTO {
  const { total: _mjg077Total, items, ...rest } = po
  return {
    ...rest,
    items: items.map((item) => ({ materialName: item.materialName, quantity: item.quantity })),
  }
}

// ─── Validation ───────────────────────────────────────────────────────────────

const listQuerySchema = z.object({
  siteId: z.string().min(1).optional(),
  status: z.enum(PO_STATUS_VALUES).optional(),
  // MJG-072 — optional page/pageSize pagination (see GET below).
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
})

const poItemSchema = z.object({
  materialId: z.string().min(1, 'materialId is required'),
  quantity: z.number().positive('quantity must be greater than 0'),
  unitCost: z.number().min(0, 'unitCost must be 0 or greater'),
})

const createPOSchema = z.object({
  siteId: z.string().min(1, 'siteId is required'),
  supplierId: z.string().min(1, 'supplierId is required'),
  expectedDate: optionalDate,
  notes: z.string().nullish().transform(v => v ?? ''),
  items: z.array(poItemSchema).min(1, 'At least one item is required'),
})

// ─── GET /api/purchase-orders — list POs, optional siteId/status filters ──────
// MJG-072: with page, returns that PO-row slice (items stay nested per row)
// plus an org-filtered X-Total-Count header; without page params the legacy
// behavior (array, take: 500, no header) is unchanged. id tiebreaker keeps
// slices deterministic on ties.
export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser()
    const query = await parseQuery(req, listQuerySchema)

    const where: Prisma.PurchaseOrderWhereInput = {
      organizationId: user.organizationId,
      ...(query.siteId ? { siteId: query.siteId } : {}),
      ...(query.status ? { status: query.status } : {}),
    }
    // pageSize only applies when page is present; no params → legacy take: 500.
    const paged = query.page !== undefined
    const take = paged ? (query.pageSize ?? 25) : 500

    const [purchaseOrders, total] = await Promise.all([
      db.purchaseOrder.findMany({
        where,
        include: poInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: paged ? (query.page! - 1) * take : undefined,
        take,
      }),
      paged ? db.purchaseOrder.count({ where }) : Promise.resolve(0),
    ])

    const rows = purchaseOrders.map((po) => {
      const dto = toPurchaseOrderDTO(po)
      // MJG-077 — INTERIM least-privilege read scope (pending product sign-off).
      return user.role === 'WORKER' ? mjg077StripPoFinancials(dto) : dto
    })
    if (!paged) return ok(rows)
    return NextResponse.json(
      { data: rows },
      { headers: { 'X-Total-Count': String(total) } },
    )
  })
}

// ─── POST /api/purchase-orders — create DRAFT order with line items ───────────

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(['OWNER', 'SUPERVISOR'], { orgType: ['CONSTRUCTOR'] })
    const body = await parseBody(req, createPOSchema)

    // Org-ownership checks (404 keeps cross-tenant ids indistinguishable).
    await findOrgRecord(db.site, body.siteId, user.organizationId, 'Site')
    await findOrgRecord(db.supplier, body.supplierId, user.organizationId, 'Supplier')

    const materialIds = [...new Set(body.items.map(item => item.materialId))]
    const materials = await db.material.findMany({
      where: { organizationId: user.organizationId, id: { in: materialIds } },
      select: { id: true },
    })
    if (materials.length !== materialIds.length) {
      throw new ApiError(404, 'Material not found')
    }

    const purchaseOrder = await db.purchaseOrder.create({
      data: {
        organizationId: user.organizationId,
        siteId: body.siteId,
        supplierId: body.supplierId,
        status: 'DRAFT',
        expectedDate: body.expectedDate,
        notes: body.notes,
        items: {
          create: body.items.map(item => ({
            materialId: item.materialId,
            quantity: item.quantity,
            unitCost: item.unitCost,
          })),
        },
      },
      include: poInclude,
    })
    return ok(toPurchaseOrderDTO(purchaseOrder), 201)
  })
}
