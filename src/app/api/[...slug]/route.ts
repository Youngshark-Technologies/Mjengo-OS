import { fail, handle } from '@/lib/api-helpers'

// MJG-081 — JSON 404 catch-all. Every handler below only runs for /api/*
// paths that NO specific route matched (App Router precedence: explicit
// segments win, required catch-alls fire last), so each simply returns the
// standard error envelope instead of Next's non-JSON default 404. The
// handle() wrapper keeps the same structure as every other route; it cannot
// realistically throw, but uniformity beats cleverness.
//
// NOTE: unmatched methods on MATCHED paths (e.g. PUT /api/sites) never reach
// this file — Next intercepts those before routing, which is why the 405
// contract lives in src/middleware.ts.
export const dynamic = 'force-dynamic'

const notFound = async () => fail(404, 'API route not found')

export async function GET() {
  return handle(notFound)
}

export async function POST() {
  return handle(notFound)
}

export async function PATCH() {
  return handle(notFound)
}

export async function PUT() {
  return handle(notFound)
}

export async function DELETE() {
  return handle(notFound)
}
