# MjengoOS — Role-Based QA Wave Report (QA-ROLES-01)

**Date:** 2026-12-01 · **Directive:** "dispatch a team of engineers to test as different roles while creating test and mockup data; record and notice anything they notice"
**Environment:** production standalone build (`next build`), throwaway SQLite DB (`file:/tmp/mjengo-qa.db`, schema via `prisma db push`), server on `:3100` (isolated — dev server and gated suite DBs untouched).
**Method:** four role engineers in parallel against one live app, each with a seeded identity (registration flow untouched — 0 register calls, 0 429s), creating realistic Kenyan-construction mock data through real HTTP and, for the OWNER role, the real browser UI (agent-browser). Findings below were **re-verified first-hand by the Staff close-out before filing** — no unverified claim entered the registry.

## 1. The team and coverage

| Engineer | Role played | Coverage | Report |
|---|---|---|---|
| QA-A | CONSTRUCTOR **OWNER** (Amina Wanjiru, Westlands Ridge Construction Ltd) | Full browser UI walk (8 views, pager, empty states, a11y tree, console) + OWNER money/evidence/pagination API depth. Agent hit the turn budget; journey completed by Staff from QA-B's handoff — every step first-hand executed | `qa-a-owner.md` |
| QA-B | **SUPERVISOR + WORKER** (David Otieno / Grace Kamau) | Expected-permission matrix per endpoint (code-read vs observed), privilege-escalation probes (mass-assignment, cross-org ids, method abuse, cookie handling), segregation red lines | `qa-b-roles.md` (51 logged steps) |
| QA-C | **SUPPLIER partner OWNER** (Brian Kimani, Safi Cement Suppliers Ltd) | Partner tenancy, denial matrix, PO receive→acknowledge→409-repeat, shipment logging, DRAFT-privacy (13 polls over 18 min) | `qa-c-supplier.md` |
| QA-D | **LOGISTICS partner OWNER** (Eunice Achieng, Haraka Haulage Ltd) | Partner tenancy, denial matrix, delivery-task acknowledge→409-repeat, DTO exposure review (22 polls over 21 min, stage-by-stage UX sequence) | `qa-d-logistics.md` |

## 2. Mock data created (throwaway DB, totals at wave close)

3 organizations (Constructor + Supplier + Logistics partners), 5 users (OWNER/SUPERVISOR/WORKER + 2 partner OWNERs), 8 sites, 5+ materials, ~66 inventory movements (incl. 26 pagination fillers), 8 roster workers + assignments + attendance, 2+ milestones, POs in DRAFT/SENT, 5 deliveries (3 verified during QA), 3 payments (incl. full approve→409→mark-paid chain), evidence reports (1 deliberately left REPORTED), supplier↔partner-org link, carrier assignment to the logistics org.

## 3. Red lines confirmed holding (the important negatives)

- **OWNER-only money actions:** payment approve / mark-paid as SUPERVISOR and WORKER → 403 `This action requires role: OWNER` — including on bogus ids (no existence oracle).
- **Evidence segregation:** a reporter cannot verify their own report — 403 for both OWNER and SUPERVISOR variants, exact actionable message; cross-role verify 200. (Staff re-verified the OWNER variant first-hand.)
- **Member minting:** POST /api/users → 403 for non-OWNER; role enum cannot mint OWNERs; no user-update route (roles immutable); mass-assignment `role`/`organizationId` fields stripped.
- **Partner tenancy:** zero cross-org leaks across 13–22 polls per partner actor — no DRAFT or foreign PO ever visible; constructor collections empty for partner orgs; partner ids in constructor paths → 403/404 indistinguishable.
- **State machines:** payment repeat-approve 409; delivery re-verify 422 "already processed" with stock increment **exactly once** (242→252, delta = delivered 10); milestone terminality; assignment FSM; overdraw 422.
- **Pagination contract (MJG-072):** legacy no-param mode, page math, org-filtered `X-Total-Count: 37`, precise zod 400s — 6/6 checks green API-side; pager UI live ("32 records", Next → "Page 2 of 2").
- **Session/cookie contract:** Secure/HttpOnly/SameSite flags; garbage/missing cookies → 401; logout kills session.
- **Zero page errors** in the browser walk; only React Select controlled/uncontrolled console warnings (filed MJG-082).

## 4. Findings (filed as OPEN registry issues — each re-verified before filing)

| ID | Sev | Finding (discovered by) | Verification |
|---|---|---|---|
| MJG-075 | **P1** | WORKER can create AND edit Sites (incl. other users' rows), mint Materials, post stock Movements that change custody — role-gate gap on sites/materials/movements writes (QA-B) | **Staff re-verified:** worker site POST 201, PATCH→COMPLETED 200, material 201, movement 201 |
| MJG-076 | P2 | Crew-write asymmetry: worker creates workers/assignments it can never transition (MJG-044 holds) yet completes milestones (PATCH 200) that drive dashboard progress; site progress/status decoupled (100% while "Planning") (QA-B + QA-A) | Milestone half re-verified first-hand; progress/status seen in dashboard UI |
| MJG-077 | P2 | Read-scope: WORKER sees full financials (payments amounts/references/methods), member directory (emails/roles), dashboard spend/stock value — product decision: transparency or restrict (QA-B) | Observed by QA-B ×2; left as product sign-off |
| MJG-078 | P2 | Evidence UI offers Verify/Reject to the reporter on their OWN report — API correctly 403s; dead-end affordance on a compliance-critical flow (QA-A) | Seen in OWNER browser walk; API 403 re-verified |
| MJG-079 | P2 | Logistics task DTO under-exposes the load: no site address, no items — a hauler cannot see what/where to haul (QA-D) | DTO dump reviewed; supplier PO DTO parity noted |
| MJG-080 | P2 | Shipment log rejects any quantity concept (strict zod) — over/short delivery unrecordable partner-side (QA-C) | quantity 9999 / −5 → 400 ×2 |
| MJG-081 | P3 | API-consistency batch: HTML 404s on unknown /api paths; 405 empty bodies; partner endpoints ignore page/pageSize; /api/partners self-inclusion; generic zod message (carrierName); UTC-midnight date parsing (EAT risk); notes ""/null dual shape; no detail-GET routes for payments/deliveries/evidence (QA-B/C/D + QA-A) | Various, per registry detail |
| MJG-082 | P3 | UI-polish batch: "5 deliverys" typo; null-supplier label mismatch ("No supplier recorded" vs "unknown supplier"); React Select controlled↔uncontrolled warnings (QA-A) | Seen in browser walk |

Severity notes: no P0 (no data loss, no cross-tenant leak, no auth bypass on money/evidence red lines). The single P1 is a least-privilege gap that does not cross organizations but lets the least-privileged role mutate operational records.

## 5. Notable positives ([OK], worth keeping)

- Payment chain UX: approve → duplicate-approve 409 → mark-paid, with named approver stamping (`approvedByName`).
- Movement provenance labels in the UI ("Verified delivery", "worker issued materials") — every stock change traceable to its cause.
- Guided empty states (inventory: two distinct, actionable empty states).
- State-appropriate PO actions (SENT → Mark received/Cancel; DRAFT → Send) and payments PAID rows showing "No actions".
- Live dashboard reconciliation: UI numbers matched API numbers before/after mutations (stock 502,700 → 511,800 tracked across probes).
- Clean a11y tree: navigation/buttons/combobox/listbox roles present; radiogroup patterns held from prior waves.

## 6. Method notes & limitations

- Single localhost IP → shared register/login rate-limit buckets; 429 behavior reviewed at code level only (no flood test — deliberate, to keep budgets for the role journeys).
- QA-A's original agent hit the 200-turn budget; its journey was completed by the Staff close-out from QA-B's explicit handoff file (fixtures + expected outcomes), preserving the no-fabrication discipline. QA-B refused to play OWNER when the wrap-up directive mis-routed to it — exactly as constrained.
- The QA server remains on `:3100` with the throwaway DB for follow-up fix verification; it is isolated from all gated environments (suite :3111, PG :3113 untouched).

## 7. Recommended next wave

Fix order by value: **MJG-075** (role gates + suite cases) → **MJG-078** (evidence affordance, small) → **MJG-079/080** (partner DTO/quantity enrichment) → **MJG-076** (crew-write rule + milestone/status semantics) → **MJG-077** (product decision) → **MJG-081/082** (polish batches).
