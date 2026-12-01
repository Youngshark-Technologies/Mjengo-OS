// MJG-082 — shared user-facing display labels so views and API-driven feeds
// render the same copy. The dashboard activity feed's "Delivery from …" title
// (src/app/api/dashboard/route.ts) is expected to adopt this exact string for
// deliveries recorded without a supplier.
export const NO_SUPPLIER_LABEL = 'No supplier recorded'
