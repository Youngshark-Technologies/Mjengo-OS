import { z } from 'zod'
import type { Milestone } from '@prisma/client'
import { db } from '@/lib/db'
import { ApiError, ok, handle, parseBody, requireUser, findOrgRecord } from '@/lib/api-helpers'
import type { MilestoneDTO, MilestoneStatus } from '@/lib/types'
import { MILESTONE_STATUS_VALUES } from '@/lib/types'

export const dynamic = 'force-dynamic'

function toMilestoneDTO(milestone: Milestone & { site: { name: string } }): MilestoneDTO {
  return {
    id: milestone.id,
    siteId: milestone.siteId,
    siteName: milestone.site.name,
    name: milestone.name,
    status: milestone.status as MilestoneStatus,
    dueDate: milestone.dueDate ? milestone.dueDate.toISOString() : null,
    order: milestone.order,
  }
}

const patchSchema = z.object({
  status: z.enum(MILESTONE_STATUS_VALUES),
})

// PATCH /api/milestones/[id] — update milestone status.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    // MJG-076 — milestone writes are OWNER/SUPERVISOR-only; reads stay any-role.
    const user = await requireUser(['OWNER', 'SUPERVISOR'], { orgType: ['CONSTRUCTOR'] })
    const { id } = await params
    const body = await parseBody(req, patchSchema)

    const milestone = await findOrgRecord(db.milestone, id, user.organizationId, 'Milestone')

    // MJG-051 — COMPLETED is terminal: a completed milestone cannot be reopened.
    if (milestone.status === 'COMPLETED' && body.status !== 'COMPLETED') {
      throw new ApiError(422, 'Completed milestones are terminal and cannot be reopened')
    }

    const updated = await db.$transaction(async tx => {
      const row = await tx.milestone.update({
        where: { id: milestone.id },
        data: { status: body.status },
        include: { site: { select: { name: true } } },
      })

      // MJG-076 — milestone→site status coupling (minimal semantics):
      //   1. While the site is PLANNING, a milestone moving to IN_PROGRESS or
      //      COMPLETED means work has started → site.status advances to ACTIVE.
      //   2. When ALL milestones of the site are COMPLETED → site.status = COMPLETED.
      //   3. Never downgrade: only PLANNING→ACTIVE→COMPLETED advances are applied;
      //      a COMPLETED (or ON_HOLD) site is never moved back, and PLANNING is
      //      never restored. Site status stays fully writable via PATCH
      //      /api/sites/[id] — this only fires on milestone transitions.
      const site = await tx.site.findUnique({
        where: { id: row.siteId },
        select: { id: true, status: true },
      })
      if (site && site.status !== 'COMPLETED') {
        let nextSiteStatus: string | null = null
        if (site.status === 'PLANNING' && (body.status === 'IN_PROGRESS' || body.status === 'COMPLETED')) {
          nextSiteStatus = 'ACTIVE'
        }
        if (body.status === 'COMPLETED') {
          const remaining = await tx.milestone.count({
            where: { siteId: row.siteId, status: { not: 'COMPLETED' } },
          })
          if (remaining === 0) nextSiteStatus = 'COMPLETED'
        }
        if (nextSiteStatus && nextSiteStatus !== site.status) {
          await tx.site.update({ where: { id: site.id }, data: { status: nextSiteStatus } })
        }
      }

      return row
    })

    return ok(toMilestoneDTO(updated))
  })
}
