import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z, ZodSchema } from 'zod'
import { db } from '@/lib/db'
import { SESSION_COOKIE, hashToken } from '@/lib/auth'
import type { OrganizationType, Role, SessionUser } from '@/lib/types'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export function ok(data: unknown, status = 200) {
  return NextResponse.json({ data }, { status })
}

export function fail(status: number, message: string) {
  return NextResponse.json({ error: { message } }, { status })
}

// Uniform error envelope for every route handler body.
export async function handle(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof ApiError) return fail(err.status, err.message)
    console.error('[api] unexpected error:', err)
    return fail(500, 'Internal server error')
  }
}

export async function parseBody<T>(req: Request, schema: ZodSchema<T>): Promise<T> {
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    throw new ApiError(400, 'Request body must be valid JSON')
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    const where = first?.path?.length ? `${first.path.join('.')}: ` : ''
    throw new ApiError(400, `${where}${first?.message ?? 'Invalid request body'}`)
  }
  return parsed.data
}

export function parseQuery<T>(req: Request, schema: ZodSchema<T>): T {
  const url = new URL(req.url)
  const obj: Record<string, string> = {}
  url.searchParams.forEach((v, k) => { obj[k] = v })
  const parsed = schema.safeParse(obj)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    const where = first?.path?.length ? `${first.path.join('.')}: ` : ''
    throw new ApiError(400, `${where}${first?.message ?? 'Invalid query parameters'}`)
  }
  return parsed.data
}

// Loads the session user (joined with organization) from the httpOnly cookie.
// Throws 401 when missing/expired. Pass roles to enforce server-side
// authorization; pass opts.orgType to additionally restrict the organization
// type (e.g. partner-only endpoints).
export async function requireUser(
  roles?: Role[],
  opts?: { orgType?: OrganizationType[] },
): Promise<SessionUser> {
  const jar = await cookies()
  const token = jar.get(SESSION_COOKIE)?.value
  if (!token) throw new ApiError(401, 'Authentication required')

  const session = await db.session.findUnique({
    where: { token: hashToken(token) }, // MJG-042 — tokens are stored hashed
    include: { user: { include: { organization: { select: { name: true, type: true } } } } },
  })
  if (!session) throw new ApiError(401, 'Session is invalid — sign in again')
  if (session.expiresAt.getTime() < Date.now()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => undefined)
    throw new ApiError(401, 'Session expired — sign in again')
  }

  const { user } = session
  const sessionUser: SessionUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role as Role,
    organizationId: user.organizationId,
    organizationName: user.organization.name,
    organizationType: user.organization.type as OrganizationType,
  }
  if (roles && !roles.includes(sessionUser.role)) {
    throw new ApiError(403, `This action requires role: ${roles.join(' or ')}`)
  }
  if (opts?.orgType && opts.orgType.length > 0 && !opts.orgType.includes(sessionUser.organizationType)) {
    throw new ApiError(403, `This action requires a ${opts.orgType.join(' or ')} organization`)
  }
  return sessionUser
}

// Fetches an org-scoped row by id or throws 404. Prevents cross-tenant access.
export async function findOrgRecord<T>(
  model: { findFirst: (args: { where: Record<string, unknown> }) => Promise<T | null> },
  id: string,
  organizationId: string,
  label = 'Record',
): Promise<T> {
  const row = await model.findFirst({ where: { id, organizationId } })
  if (!row) throw new ApiError(404, `${label} not found`)
  return row
}

export const idSchema = z.string().min(1, 'id is required')
// Accepts absent key (outer z.optional when wrapped), explicit null, '' or an ISO date/datetime string.
// MJG-081 — a date-only string ('2026-03-01') is a CALENDAR date in
// Africa/Nairobi, not a UTC instant: bare `new Date('2026-03-01')` parses to
// UTC midnight (2026-03-01T00:00:00.000Z) which renders as 03:00 EAT — an
// off-by-one day on any UI that formats in local (EAT) time. Africa/Nairobi
// is fixed at UTC+03:00 year-round (no DST), so we can pin midnight with a
// numeric offset instead of the IANA zone name. Full ISO datetimes already
// carry their own offset and parse unchanged.
export const optionalDate = z
  .union([
    z.string().datetime({ offset: true }),
    z.string().date(),
    z.literal(''),
    z.null(),
  ])
  .optional()
  .transform(v => {
    if (!v) return null
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T00:00:00+03:00`) // EAT midnight
    return new Date(v)
  })

// MJG-081 — notes columns come in two shapes in the Prisma schema:
//   - NOT NULL DEFAULT "" (PurchaseOrder.notes, Delivery.notes): the stored
//     value is always a string, so '' / null / undefined all normalize to ''
//     (trimmed) — never write null into a non-null column.
//   - NULLABLE (Shipment.notes): '' / null / undefined all normalize to null so
//     "no notes" is one canonical value.
// Adoption note: ENG-7's MJG-081 routes are read-only for notes (partner PO
// list, partners directory), so today nothing consumes these at a request-body
// boundary. Call them right after parseBody in routes that accept notes
// fields, e.g. `notes: normalizeNotes(body.notes)` — later route owners
// (ENG-5/ENG-6 scopes) should adopt these instead of ad-hoc `?? ''` spreads.
export function normalizeNotes(v: string | null | undefined): string {
  return (v ?? '').trim()
}

export function normalizeOptionalNotes(v: string | null | undefined): string | null {
  const trimmed = (v ?? '').trim()
  return trimmed === '' ? null : trimmed
}
