import { z } from 'zod'
import { db } from '@/lib/db'
import { hashPassword } from '@/lib/auth'
import { handle, ok, parseBody, requireUser, ApiError } from '@/lib/api-helpers'
import { ROLE_VALUES } from '@/lib/types'
import type { Role } from '@/lib/types'

// MJG-077 — INTERIM least-privilege read scope (pending product sign-off):
// WORKER members receive the directory projected to identity only ({ id, name }
// per user — no email, no role, no timestamps); OWNER/SUPERVISOR keep the full
// OrgMemberDTO shape. Envelope shape ({ data }) is unchanged for every role.
type Mjg077MemberRow = {
  id: string
  name: string
  email: string
  role: string // Prisma's scalar select type; narrowed to Role inside the mapper
  createdAt: Date
}
type Mjg077WorkerDirectoryEntry = { id: string; name: string }

function mjg077ToFullMemberDTO(m: Mjg077MemberRow) {
  return {
    id: m.id,
    name: m.name,
    email: m.email,
    role: m.role as Role,
    createdAt: m.createdAt.toISOString(),
  }
}

// GET /api/users — org member directory (any member).
export async function GET() {
  return handle(async () => {
    const user = await requireUser()
    const members = await db.user.findMany({
      where: { organizationId: user.organizationId },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    })
    // MJG-077 — INTERIM least-privilege read scope (pending product sign-off).
    if (user.role === 'WORKER') {
      return ok(members.map((m): Mjg077WorkerDirectoryEntry => ({ id: m.id, name: m.name })))
    }
    return ok(members.map(mjg077ToFullMemberDTO))
  })
}

const createMemberSchema = z.object({
  name: z.string().min(1, 'name is required'),
  email: z.string().email('a valid email is required'),
  password: z.string().min(8, 'password must be at least 8 characters'),
  role: z.enum(['SUPERVISOR', 'WORKER']),
})

// POST /api/users — OWNER adds members to their organization (server-enforced).
export async function POST(req: Request) {
  return handle(async () => {
    const owner = await requireUser(['OWNER'])
    const body = await parseBody(req, createMemberSchema)
    const email = body.email.trim().toLowerCase()

    const existing = await db.user.findUnique({ where: { email } })
    if (existing) throw new ApiError(409, 'An account with this email already exists')
    if (!ROLE_VALUES.includes(body.role as Role)) throw new ApiError(400, 'Invalid role')

    const member = await db.user.create({
      data: {
        name: body.name.trim(),
        email,
        passwordHash: hashPassword(body.password),
        role: body.role,
        organizationId: owner.organizationId,
      },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    })
    return ok(
      {
        id: member.id,
        name: member.name,
        email: member.email,
        role: member.role as Role,
        createdAt: member.createdAt.toISOString(),
      },
      201,
    )
  })
}
