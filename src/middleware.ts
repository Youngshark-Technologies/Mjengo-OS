import { NextRequest, NextResponse } from 'next/server'

// MJG-081 — JSON 405 for method mismatches on EXISTING API routes.
//
// Why middleware: when a method doesn't match any handler a route.ts exports,
// Next.js intercepts the request before it reaches routing (and before the
// /api/[...slug] 404 catch-all), returning its own non-JSON 405. This
// middleware converts those cases to the standard error envelope
// { error: { message } } with an Allow header, matching every other API
// error response.
//
// MAINTAINERS: this map is a hand-maintained mirror of the API surface.
// WHEN YOU ADD OR CHANGE A ROUTE (new path, renamed segment, new/removed
// HTTP method), UPDATE API_METHODS BELOW in the same PR — otherwise valid
// requests will start 405-ing (or stop being guarded). Derive entries from
// the actual `export async function GET/POST/PATCH/...` handlers in
// src/app/api/**/route.ts.
//
// Semantics (dependency-free, DB-free — middleware must stay cheap):
//   - Keys are route patterns relative to /api, one segment per key part;
//     ':id' is a wildcard for any single dynamic segment.
//   - A request matches when its path segments align 1:1 with a pattern
//     (same length, static parts equal). All matching patterns' methods are
//     unioned, so nested definitions can't under-report the Allow header.
//   - Matched + allowed method (HEAD counts as GET, mirroring Next's own
//     HEAD-from-GET behavior) → NextResponse.next(): the real route runs.
//   - Matched + not allowed → JSON 405 envelope + Allow header.
//   - NOT matched → NextResponse.next(): real unmapped routes still run and
//     unknown paths fall through to the /api/[...slug] JSON 404 catch-all.
//   - The matcher config below limits this middleware to /api/* so normal
//     page navigation never passes through it.
const API_METHODS: Record<string, string[]> = {
  // GET /api — health/index route
  '': ['GET'],

  // auth
  'auth/login': ['POST'],
  'auth/logout': ['POST'],
  'auth/me': ['GET'],
  'auth/register': ['POST'],

  // constructor operations
  'assignments': ['GET', 'POST'],
  'assignments/:id': ['PATCH'],
  'attendance': ['GET', 'POST'],
  'dashboard': ['GET'],
  'deliveries': ['GET', 'POST'],
  'deliveries/:id/acknowledge': ['POST'],
  'deliveries/:id/verify': ['POST'],
  'evidence': ['GET', 'POST'],
  'evidence/:id/verify': ['POST'],
  'inventory': ['GET'],
  'inventory/movements': ['GET', 'POST'],
  'materials': ['GET', 'POST'],
  'milestones': ['GET', 'POST'],
  'milestones/:id': ['PATCH'],
  'payments': ['GET', 'POST'],
  'payments/:id/approve': ['POST'],
  'payments/:id/mark-paid': ['POST'],
  'purchase-orders': ['GET', 'POST'],
  'purchase-orders/:id': ['GET', 'PATCH'],
  'sites': ['GET', 'POST'],
  'sites/:id': ['PATCH'],
  'suppliers': ['GET', 'POST'],
  'suppliers/:id': ['PATCH'],
  'users': ['GET', 'POST'],
  'workers': ['GET', 'POST'],

  // partner portal (MJG-035/036)
  'partner/delivery-tasks': ['GET'],
  'partner/purchase-orders': ['GET'],
  'partner/purchase-orders/:id/acknowledge': ['POST'],
  'partner/purchase-orders/:id/shipments': ['GET', 'POST'],
  'partners': ['GET'],
}

// Cache parsed patterns once at module load (Edge/Node middleware cold start).
const PATTERNS = Object.entries(API_METHODS).map(([pattern, methods]) => ({
  parts: pattern === '' ? [] : pattern.split('/'),
  methods,
}))

export function middleware(req: NextRequest) {
  // '/api/a/b' → ['a', 'b'] (drop the leading 'api'; empty strings filtered,
  // so trailing slashes never distort the shape).
  const segments = req.nextUrl.pathname.split('/').filter(Boolean).slice(1)

  let allowed: string[] | null = null
  for (const { parts, methods } of PATTERNS) {
    if (parts.length !== segments.length) continue
    const matches = parts.every(
      (part, i) => part.startsWith(':') || part === segments[i],
    )
    if (!matches) continue
    allowed = allowed ? [...new Set([...allowed, ...methods])] : methods
  }

  // Unmapped path → routing decides (existing routes run; unknown paths hit
  // the /api/[...slug] catch-all 404).
  if (!allowed) return NextResponse.next()

  const method = req.method.toUpperCase()
  const effective = method === 'HEAD' ? 'GET' : method
  if (allowed.includes(effective)) return NextResponse.next()

  return NextResponse.json(
    { error: { message: `Method ${req.method} is not allowed for this API route` } },
    { status: 405, headers: { Allow: allowed.join(', ') } },
  )
}

export const config = {
  // API surface only — page navigation is never intercepted.
  matcher: '/api/:path*',
}
