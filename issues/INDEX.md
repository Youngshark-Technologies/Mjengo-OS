# MjengoOS — Production Readiness Issue Registry

Single source of truth for task status, ownership, and evidence. Workflow per issue:
`issue → temp branch from main → implement + tests → PR review → local QA gates → merge to dev (then main)` — no direct commits to `main`.

**Local QA gates (CI disabled — see ISSUE-098-style billing lock; local gates are the real gates):**
1. `bun run lint` 2. `bunx tsc --noEmit` 3. `bunx prisma db push` + integrity 4. security review (secrets, authz) 5. browser E2E golden paths 6. regression pass 7. independent code review 8. Principal acceptance.

| ID | Title | Team | Branch | Status |
|----|-------|------|--------|--------|
| MJG-001 | Construction-domain database schema (Prisma/SQLite) | Database | infra/db-schema | DONE |
| MJG-002 | Real authentication & server-side authorization (sessions, scrypt) | Security | feat/auth-api | DONE |
| MJG-003 | Dashboard API — metrics computed from live records (zero hardcoded stats) | Backend | feat/dashboard-api | DONE |
| MJG-004 | Sites, materials, inventory & milestones APIs (org-scoped, zod-validated) | Backend | feat/api-sites-materials | DONE |
| MJG-005 | Suppliers, purchase orders & deliveries APIs (human verification) | Backend | feat/api-procurement | DONE |
| MJG-006 | Workforce, site evidence & payments APIs (human-only verification/approval red line) | Backend | feat/api-workforce-evidence-payments | DONE |
| MJG-007 | Marketing landing + 17s six-scene hero animation (original choreography, a11y, reduced-motion) | Frontend | feat/marketing-hero | DONE |
| MJG-008 | App shell + dashboard/sites/inventory views (live data, real empty/error states) | Frontend | feat/views-operations | DONE |
| MJG-009 | Procurement/deliveries/payments views + workforce/evidence views + auth view | Frontend | feat/views-commerce | DONE |
| MJG-010 | SPA integration, page wiring, navigation & session routing | Frontend | feat/spa-integration | DONE |
| MJG-011 | Hardcoded-data elimination audit & report | QA | chore/hardcoded-audit | DONE |
| MJG-012 | End-to-end browser QA (golden journeys), regression & gates evidence | QA | chore/e2e-qa | DONE |
| MJG-013 | Git consolidation: exactly `dev` + `main`, temp branch cleanup, final report | DevOps | chore/git-consolidation | DONE |
| MJG-014 | Org member management: OWNER creates SUPERVISOR/WORKER members (discovered via E2E planning — without it the evidence segregation-of-duties journey is unreachable) | Security+Frontend | feat/org-members | DONE |
| MJG-015 | Material catalogue UI: add-material dialog in inventory view (E2E gap — stock-in was impossible without catalogue entries) | Frontend | feat/material-ui | DONE |
| MJG-016 | Delivery supplier inherited from PO: server denormalization + display fallback (discovered in live walkthrough — PO-linked deliveries showed "No supplier recorded") | Backend | feat/delivery-supplier | DONE |
| MJG-017 | Attendance save-bar visibility: dirty-state emphasis + aria-live (discovered in live walkthrough — queued changes were easy to miss; batch save stays by design) | Frontend | feat/attendance-savebar | DONE |
| MJG-018 | SQLite backup & restore drill kit: VACUUM INTO backup, integrity check, count-verified restore, cron doc (report §7 item 2) | DevOps | chore/backup-kit | DONE |
| MJG-019 | Deployment kit: Dockerfile + entrypoint, .env.example, docs/DEPLOYMENT.md, scripts/smoke.sh, /api health log typo (report §7 item 1 — sandbox-testable parts) | DevOps | chore/deploy-kit | DONE |
| MJG-020 | Replayable API integration suite: bun:test against production server + isolated DB on :3111 (report §7 item 3) | QA | test/api-suite | DONE |
| MJG-021 | Gate determinism: lint-green + bare-tsc-green restored (recursive audit — MJG-020's bun-types path reference broke lint; sandbox artifact dirs broke bare tsc) | QA | fix/gate-determinism | DONE |
| MJG-022 | Repo hygiene: untrack sandbox artifact dirs (`examples/`, `tool-results/`) committed by environment checkpoint commits | DevOps | chore/repo-hygiene | DONE |
| MJG-023 | Production demo/test data wipe: read-only audit tooling, backup-mandatory guarded reset, zero-residual verification, runbook (62→0 rows) | Database | chore/prod-data-cleanup | DONE |
| MJG-024 | Production hardening: type-enforced builds (`ignoreBuildErrors:false`), strict mode, baseline security headers | Security | security/prod-hardening | DONE |
| MJG-025 | GitHub publish (non-destructive branch + reconciliation PR — remote main is a divergent Supabase-lineage state) + Vercel redeploy handoff | DevOps | chore/github-release | DONE |
| MJG-026 | PostgreSQL migration track: dual-schema + versioned migrations + `migrate deploy` pipeline (hosting prerequisite — no migrations existed, `db push` only) | Database | feat/pg-migrations | DONE |
| MJG-027 | Hosted deployment: Vercel (frontend/website) + Render (backend/Postgres), API proxy rewrites, env matrix, deploy-from-main-only policy | DevOps | feat/hosting-configs | DONE |
| MJG-028 | CTA routing: Get Started / Sign in navigate to the app (NEXT_PUBLIC_APP_URL) + `#get-started`/`#signin` deep links | Frontend | feat/cta-routing | DONE |
| MJG-029 | Runtime hygiene: gate SQL query logging to development; untrack `.env` + runtime `db/custom.db` from git | Security | chore/runtime-hygiene | DONE |
| MJG-030 | Partner access model: supplier & logistics registration (design proposal — product decision required) | Product | — | DONE |
| MJG-031 | GitHub lineage adoption: push hosting-ready tree as PR #414 head, close reconciliation per product-owner direction, align local main/dev | DevOps | release/pull-415 | DONE |
| MJG-032 | Assignment status FSM: PATCH /api/assignments/[id] accepts any status jump (POs have a guarded FSM; assignments do not) | Backend | feat/partner-access | DONE |
| MJG-033 | Role policy inconsistency: POST /api/suppliers is any-role while PO create is OWNER/SUPERVISOR | Backend | feat/partner-access | DONE |
| MJG-034 | Remove unused dependencies (next-auth, uuid, z-ai-web-dev-sdk — installed, never imported) | Backend | chore/dep-hygiene | DONE |
| MJG-035 | Partner access model implementation: org types (CONSTRUCTOR\|SUPPLIER\|LOGISTICS), partner self-registration, supplier↔partner-org linking, supplier PO-visibility portal | Product/Backend/Frontend | feat/partner-access | DONE |
| MJG-036 | Partner phase-2 remainder: logistics delivery-task model + partner PO acknowledge/shipment logging (part (a) = MJG-058) | Backend | feat/partner-phase2 | DONE |
| MJG-037 | Split-deploy API shadowing: /api rewrites must be beforeFiles (Vercel→Render) | DevOps | chore/deploy-hardening | DONE |
| MJG-038 | Vercel build: prisma generate + bun trustedDependencies | DevOps | chore/deploy-hardening | DONE |
| MJG-039 | Render build: npm ci --include=dev (NODE_ENV=production skips devDeps) | DevOps | chore/deploy-hardening | DONE |
| MJG-040 | Build-time env traps: NEXT_PUBLIC_APP_URL/BACKEND_URL must be set at BUILD time on Vercel | DevOps | chore/deploy-hardening | DONE |
| MJG-041 | Reproducible Render installs: commit package-lock.json (npm ignores bun.lock) | DevOps | chore/deploy-hardening | DONE |
| MJG-042 | Hash session tokens at rest (SHA-256; DB stores digest, cookie keeps raw) | Security | fix/auth-security | DONE |
| MJG-043 | Rate limiting on auth endpoints (login fails, register per-IP) | Security | fix/auth-security | DONE |
| MJG-044 | PATCH /api/assignments/[id] role gate (OWNER/SUPERVISOR) | Backend | fix/api-hardening | DONE |
| MJG-045 | Root README.md + correct the mjengoos-website/ premise (marketing is in-app) | Docs | chore/docs-ci | DONE |
| MJG-046 | CI workflow file ready for GitHub billing unlock (local gates stay authoritative) | DevOps | chore/docs-ci | DONE |
| MJG-047 | GitHub PAT rotation (USER ACTION) + main-tip daemon purge at release | Security | release | DONE |
| MJG-048 | .gitignore gaps: download/, worklog-entries/ | DevOps | chore/registry-mjg037 | DONE |
| MJG-049 | Route-level error boundaries (error.tsx, global-error.tsx, not-found.tsx) | Frontend | fix/frontend-resilience | DONE |
| MJG-050 | GET /api/partners bad query param returns 500 (raw parse) instead of 400 | Backend | fix/api-hardening | DONE |
| MJG-051 | Milestone PATCH has no terminal-state guard (COMPLETED reopenable) | Backend | fix/api-hardening | DONE |
| MJG-052 | Payment approve: PENDING check→update not transactional | Backend | fix/api-hardening | DONE |
| MJG-053 | Unbounded list queries on payments/deliveries/evidence/purchase-orders/assignments | Backend | fix/api-hardening | DONE |
| MJG-054 | Expired-session pruning (Session table growth on hosted deploys) | Security | fix/auth-security | DONE |
| MJG-055 | Boot-failure retry UI + #get-started opens register mode + radiogroup a11y | Frontend | fix/frontend-resilience | DONE |
| MJG-056 | Suite extensions: cookie flags, malformed payloads 400, org-type guard 403, rate-limit 429, cross-constructor tenancy | QA | test/suite-extensions | DONE |
| MJG-057 | Docs/config hygiene batch: engines>=20, portable .env.example, DEPLOYMENT intro, BACKUPS path, start-script drift note | Docs | chore/docs-ci | DONE |
| MJG-058 | MJG-036(a): org-type guard on constructor-domain writes (16 endpoints via requireUser orgType) | Backend | fix/api-hardening | DONE |
| MJG-059 | PG gate ordering: standalone build embedded the pre-generate (SQLite) Prisma client → PG health check false-failed unless a prior failed attempt left a PG client | QA/DevOps | chore/pg-gate-order | DONE |
| MJG-060 | PG verify failure paths process.exit()'d past teardown → leaked :3113 server + :3112 Postgres → EADDRINUSE on later runs | QA/DevOps | chore/pg-gate-order | DONE |
| MJG-061 | Rate-limit IP derivation trusts leftmost X-Forwarded-For (spoofable; Render APPENDS the real client IP) — use rightmost-untrusted entry + IP-format check + 'unknown' fallback | Security | fix/security-hardening | DONE |
| MJG-062 | CI workflow: reviewed push-trigger "typo" was an ANSI artifact (file already `branches: [main]`); real gap was missing permissions block → added `permissions: contents: read` | DevOps | fix/security-hardening | DONE |
| MJG-063 | Payment approve race not actually closed on Postgres (READ COMMITTED; UPDATE lacks status predicate → last-writer-wins) — conditional updateMany + 409 | Backend | fix/security-hardening | DONE |
| MJG-064 | orgType guard sweep incomplete: deliveries/[id]/verify, evidence/[id]/verify, payments/[id]/mark-paid, suppliers/[id] PATCH + approve route still manual-role pattern | Backend | fix/security-hardening | DONE |
| MJG-065 | In-memory rate limiter unbounded memory growth (no sweep, no key cap) — sweep expired buckets on write + hard cap with shared overflow bucket | Security | fix/security-hardening | DONE |
| MJG-066 | Gate/docs hygiene from review: api-tests-pg.sh cleanup restores SQLite client on early-failure paths; README fresh-clone mkdir db; DEPLOYMENT trusted-proxy note; registry 17-vs-16 fix | QA/Docs | fix/security-hardening | DONE |
| MJG-067 | SQLite gate assumes a schema-current Prisma client (twin of MJG-059) — harness now regenerates the client before db push/build | QA | chore/gate-client-sync | DONE |
| MJG-068 | Close-out: bun.lock records prisma postinstall trust (deterministic gate-install artifact) + §12 Engineering Execution Final Report | DevOps/Docs | chore/final-closeout | DONE |
| MJG-069 | P3 UX polish: hero "Get Started" button opens auth in LOGIN mode (scrolls without setting #get-started hash); hash deep-link contract itself intact | Frontend | fix/cta-intent | DONE |
| MJG-070 | History-level secret purge: daemon-era PATs (upload/sharkpush.txt, upload/ferrix.txt) reachable in UNPUSHED history commits (21beec1 et al.); GitHub push protection correctly blocked publication → targeted filter-branch scrub of unpushed ranges (tips' trees byte-identical, FF ancestry preserved, 0 junk objects) | Security | release/scrub | DONE |
| MJG-071 | Release SOP: remote main is PR-protected (GH006 observed) — docs updated; releases flow dev → release/* head branch → PR merge via generalized scripts/github-publish-pr.ts (env-token, CLI args) | DevOps/Docs | chore/release-sop | DONE |
| MJG-072 | Frontend pagination for the bounded list endpoints (MJG-053 take:500 deferral): backward-compatible page/pageSize + X-Total-Count on payments, deliveries, evidence, assignments, inventory movements, purchase orders; pager UI in views; suite cases | Backend/Frontend/QA | feat/list-pagination | DONE |
| MJG-074 | Post-release hygiene & close-out evidence refresh: repair sandbox-stripped origin remote config; verify (not assume) remote state via fetch+prune — remote already exactly {main, dev} (stale tracking refs had suggested drift); bring §12 report + worklog current through PR #416; PR-state probe helper | DevOps/Docs | chore/post-release-hygiene | DONE |
| MJG-075 | P1 role-gate gap (role-based QA wave): WORKER can create AND edit Sites (POST 201 / PATCH 200 incl. other users' rows), mint Materials (201), and post stock Movements that change custody (201, stock 220→215) — `requireUser` on these writes carries no role array. First-hand re-verified by Staff close-out | Security/Backend | fix/mjg-075-write-rbac | DONE |
| MJG-076 | P2 crew-write scope asymmetry (role-based QA wave): WORKER creates workers/assignments (201) it can never transition (PATCH 403 per MJG-044) yet completes Milestones (PATCH 200) that drive dashboard progress; site progress/status decoupled (100% while PLANNING). Single crew-write rule + milestone role gate + milestone→site-status semantics needed | Backend/Product | fix/mjg-076-crew-milestone | DONE |
| MJG-077 | P2 read-scope product decision (role-based QA wave): WORKER reads expose full financials + member directory (payments ledger amounts/references, users emails/roles, dashboard monthlySpend/stockValue). Intended transparency or restricted reads — product sign-off required | Security/Product | fix/mjg-077-read-scope | DONE |
| MJG-078 | P2 UI-affordance contradiction (role-based QA wave): Evidence view renders Verify/Reject buttons to the reporter on their OWN REPORTED evidence (OWNER and SUPERVISOR variants observed) while the API correctly 403s (segregation red line holds). Hide/disable the affordance when reporter === current user | Frontend | fix/mjg-078-evidence-ui | DONE |
| MJG-079 | P2 partner DTO under-exposure (role-based QA wave): logistics delivery-task DTO gives siteName only — no site address, no items (materials/quantities); a hauler cannot see what or where to haul (supplier PO DTO has line items — parity). Enrich task DTO with items[] + site location, nothing over-exposed | Backend | fix/mjg-079-task-dto | DONE |
| MJG-080 | P2 shipment quantity gap (role-based QA wave): shipment log rejects any quantity concept (strict zod "Unrecognized key: quantity" on quantity 9999 / -5) — over/short delivery is unrecordable partner-side; quantities live only in the constructor deliveries flow. Add optional delivered-quantities or expose read-only PO items to the supplier | Backend/Product | fix/mjg-080-shipment-qty | DONE |
| MJG-081 | P3 API-consistency batch (role-based QA wave): JSON catch-all for unknown /api paths (Next HTML 404 today) + 405 empty bodies; partner PO-list and delivery-task endpoints silently ignore page/pageSize while constructor endpoints 400 (MJG-072 parseQuery); /api/partners lists the caller's own org to itself; missing carrierName returns generic zod message instead of authored "carrierName is required"; date-only fields parse to UTC midnight (EAT+3 off-by-one display risk); notes "" vs null dual shape; no detail-GET routes for payments/deliveries/evidence (design note: list-only contract) | Backend | fix/mjg-081-api-consistency | DONE |
| MJG-082 | P3 UI-polish batch (role-based QA wave): "5 deliverys" typo (deliveries count label); unify null-supplier labels ("No supplier recorded" on deliveries view vs "unknown supplier" in dashboard recent activity); React Select controlled↔uncontrolled console warnings on the inventory site selector (progress/status coupling is tracked in MJG-076) | Frontend | fix/mjg-082-ui-polish | DONE |
| MJG-083 | COMPLETED site downgradeable via direct PATCH (multi-role QA wave): after MJG-076 coupling reached COMPLETED, `PATCH /api/sites/[id] {"status":"PLANNING"}` returned 200 — closed sites were silently reopenable | Backend | fix/mjg-083-site-status-guard | DONE |
| MJG-084 | Partner shipment form lacks per-line delivered-quantity inputs + shippedAt (backend MJG-080 contract live; UI cannot use it yet) | Frontend | fix/mjg-084-partner-shipment-ui | DONE |
| MJG-085 | Delivery acknowledge invisible to constructor: logistics ack sets acknowledgedAt but GET /api/deliveries exposes no acknowledged* fields — dispatch loop dead-ends | Backend/Product | fix/mjg-085-delivery-ack-visibility | DONE |
| MJG-086 | Milestone FSM allows forward jumps (PENDING→COMPLETED skips IN_PROGRESS; only COMPLETED-terminal enforced) — inconsistent with guarded assignment FSM (MJG-032) | Backend/Product | fix/mjg-086-milestone-fsm-guard | DONE |
| MJG-087 | WORKER read-scope residuals: unitCost still exposed on /api/inventory + /api/materials; formal product sign-off of MJG-077 interim defaults (payments 403, directory projection, dashboard stripping) | Product/Backend | fix/mjg-087-readscope-ratification | DONE |
| MJG-088 | Hosted-split deployment rehearsal: prove the Vercel→Render /api proxy contract end-to-end on a local dual-standalone rig with build-time BACKEND_URL baking (MJG-040) before real deploy | Deploy/QA | feat/mjg-088-split-rehearsal | DONE |
| MJG-089 | One-command launch verification kit extending smoke.sh: health JSON shape, landing + CTA anchors, JSON 404/401 envelopes, opt-in staging register probe | Deploy/QA | feat/mjg-089-launch-checklist | DONE |
| MJG-090 | §11 monitoring probe kit: health latency + public p95 with threshold flags, exit-coded for uptime wiring; authed checks as env-gated stubs | Ops | feat/mjg-090-monitor-probe | DONE |
| MJG-091 | CI workflow drift check: ci.yml parses, every referenced gate script exists with compatible invocation — billing-unlock day stays one click | Platform | feat/mjg-091-ci-drift-check | DONE |
| MJG-092 | Marketing Sign-in CTA absent: signInHref built (app-url.ts, MJG-028 contract) but consumed by no component; inbound /#signin works — add a marketing Sign-in entry or delete the dead export | Product | product/mjg-092-signin-cta | OPEN |

---

## MJG-001 — Construction-domain database schema
**Scope:** `prisma/schema.prisma`. Models: Organization, User, Session, Site, Supplier, Material, StockLevel, StockMovement, PurchaseOrder, POItem, Delivery, DeliveryItem, Worker, Assignment, Attendance, Milestone, EvidenceReport, Payment. SQLite (no Prisma enums — string unions validated by zod at API layer). Org-scoped multi-tenancy: every business table carries `organizationId`.
**Accept:** `bunx prisma db push` clean; unique constraints (session token, email, stock per site+material, attendance per worker+date+site); relations + `onDelete: Cascade` inside org data; empty-DB boot verified.

## MJG-002 — Authentication & authorization
**Scope:** `src/lib/auth.ts`, `src/lib/api-helpers.ts`, `/api/auth/{register,login,logout,me}`. scrypt password hashing (node:crypto, no new deps), opaque session tokens in DB, httpOnly `mjengo_session` cookie (7d, SameSite=Lax). Register creates Organization + OWNER user atomically. Roles: OWNER > SUPERVISOR > WORKER, enforced **server-side** per endpoint.
**Accept:** wrong-password 401; duplicate email 409; unauthenticated → 401 on every business API; role gating (verify evidence: OWNER/SUPERVISOR; approve payment: OWNER only); sessions expire; logout invalidates token.

## MJG-003 — Dashboard API (real metrics only)
**Scope:** `/api/dashboard` computes from persisted records: active sites, stock value (Σ stockLevel×unitCost), pending deliveries, evidence awaiting verification, payments awaiting approval, workforce on site today, monthly spend (approved payments), recent activity feed from real tables. **No fabricated numbers anywhere.**
**Accept:** empty org → zeros + empty arrays (valid state); numbers change after mutations (verified in E2E).

## MJG-004 — Sites / materials / inventory / milestones APIs
**Scope:** `/api/sites` (GET/POST/PATCH), `/api/materials` (GET/POST), `/api/inventory` (GET levels; POST movement IN/OUT/ADJUST with transactional StockLevel update + movement row), `/api/milestones` (GET by site, POST). Zod validation, org scoping, 400/401/404 envelopes.
**Accept:** OUT beyond stock → 422; stock math exact; PATCH enforces org ownership.

## MJG-005 — Suppliers / purchase orders / deliveries APIs
**Scope:** `/api/suppliers`, `/api/purchase-orders` (with items, status DRAFT→SENT→RECEIVED/CANCELLED), `/api/deliveries` (POST against PO or ad-hoc; verify endpoint flips PENDING→VERIFIED/REJECTED **by human actor**, updates stock on VERIFIED, records StockMovements). Receiving a delivery applies accepted quantities to inventory.
**Accept:** verify requires authenticated OWNER/SUPERVISOR; stock increments exactly once (idempotency guard: verified delivery cannot re-verify); invalid transitions → 422.

## MJG-006 — Workforce / evidence / payments APIs
**Scope:** `/api/workers`, `/api/assignments`, `/api/attendance`, `/api/evidence` + `/api/evidence/[id]/verify`, `/api/payments` + `/api/payments/[id]/approve`. Milestone progress via status transitions from verified UI actions.
**RED LINE (non-negotiable):** evidence verification and payment approval are **human decisions only** — no AI/auto-approval logic, no timers, no defaults. `verifiedById`/`approvedById` must be the acting session user; server rejects self-verification of evidence by the reporter (segregation of duties).
**Accept:** WORKER cannot verify/approve; reporter cannot verify own evidence; approval required before status PAID; all queries org-scoped.

## MJG-007 — Marketing landing + 17s hero
**Scope:** `src/components/marketing/**`. Landing = hero + product pillars + workflow proof section + CTA + footer. Hero: 17s timeline, 6 scenes — (1) 0–2s blueprint self-draw "Build with clarity."; (2) 2–5s materials float in "Every material. Every movement."; (3) 5–8s mini site assembles + 6 connected modules "One connected construction site."; (4) 8–11s human review Reported→Verified "Know what happened. See the evidence." (copy must NOT imply AI auto-approval); (5) 11–14s orbit + progress ring "From procurement to project completion."; (6) 14–17s end frame brand + "The evidence-backed operating system for construction." + CTAs **Explore MjengoOS / Get Started**.
**Craft:** warm-white background, deep-charcoal (stone-900/950) type, restrained amber accent, soft realistic shadows; framer-motion orchestration + CSS keyframes for idle float; IntersectionObserver pauses offscreen; `prefers-reduced-motion` → static end frame; responsive 375/768/1440; **original choreography — not a copy of any existing site's sequence/assets**.
**Decision record:** approved hybrid spec called for 3D-rendered raster assets; sandbox generation cannot guarantee the cross-object lighting/perspective consistency the spec requires, so the shipped asset layer is a premium hand-built SVG illustration system (crisp at any DPI, per-part animation, zero network cost). Choreography API accepts drop-in raster asset swap later.
**Accept:** plays 17s end-to-end; captions legible ≥WCAG AA on warm white; reduced-motion static fallback; CTA wired to register.

## MJG-008 — App shell + operations views
**Scope:** `src/components/app/app-shell.tsx`, `src/components/views/{dashboard-view,sites-view,inventory-view}.tsx`. Sidebar nav + topbar (user, org, logout). Dashboard consumes `/api/dashboard` (real numbers, skeletons, empty states). Sites CRUD with status pipeline. Inventory: site selector, levels, record movement dialog.
**Accept:** refresh preserves session+view context; all data from API; toasts on success/error; mobile-responsive.

## MJG-009 — Commerce & field views
**Scope:** `src/components/views/{procurement-view,deliveries-view,payments-view,workforce-view,evidence-view,auth-view}.tsx`. Procurement: suppliers + PO builder (line items) + status actions. Deliveries: incoming queue, verify/reject with accepted quantities (human action). Workforce: workers, site assignments, daily attendance. Evidence: report form (workers), verification queue (supervisors — **human review UI**, copy states "Verified by {name}", no AI language). Payments: record (PO/milestone/wage), OWNER approval, mark paid. Auth view: login/register with brand panel.
**Accept:** segregation of duties visible (reporter can't verify own report); approval gating enforced in UI and API; forms validate; empty states guide first use.

## MJG-010 — SPA integration
**Scope:** `src/app/page.tsx`, `src/app/layout.tsx`, `src/lib/store.ts`, `src/lib/api-client.ts`. Session boot via `/api/auth/me`; route-by-state: logged-out → landing (hero) ↔ auth; logged-in → app shell views. Metadata, favicon, footer stickiness, no other page routes (preview surface is `/`).
**Accept:** full journey register→login→work→logout→landing works; no hydration errors in dev.log.

## MJG-011 — Hardcoded-data elimination audit
**Scope:** grep-driven sweep for mock arrays, fabricated metrics, placeholder users, fake success responses, demo fallbacks in production paths; produce `docs/HARDCODED_DATA_AUDIT.md` (location → replacement → verification). Legitimate constants (UI labels, enum unions, route names, validation rules) documented as retained.
**Accept:** zero fabricated business data reachable from UI; audit report complete.

## MJG-012 — End-to-end browser QA
**Scope:** agent-browser golden journeys: register org → dashboard zeros → create site → material + stock-in → supplier + PO → delivery → verify (stock increments) → worker + assignment + attendance → evidence report → verify by supervisor → payment record → approve → mark paid → dashboard reflects every mutation → logout → hero plays. Regression: all gates re-run on merged dev.
**Accept:** every journey passes with evidence in worklog; failures fixed at root cause.

## MJG-013 — Git consolidation & final report
**Scope:** exactly `dev` + `main` remain (temp branches deleted after --no-ff merges); dev → main after full QA; `docs/PRODUCTION_READINESS_REPORT.md` with verified results vs limitations; secrets scan (no committed credentials).
**Accept:** `git branch` = dev, main; report complete; acceptance checklist answered honestly.

## MJG-014 — Org member management (added during E2E planning)
**Root cause:** registration creates OWNER only; evidence verification forbids self-verification (red line), so without SUPERVISOR accounts the verification journey could never run in production. **Fix:** `GET/POST /api/users` (POST OWNER-only, roles SUPERVISOR|WORKER, scrypt-hashed password, 409 duplicate) + "Team" tab in Workforce view (member table, add-member dialog gated to OWNER, role helper copy). **Accept:** OWNER adds supervisor → supervisor signs in → verifies worker's evidence; WORKER/SUPERVISOR see no Add-member button; API 403s non-OWNER creates.

## MJG-015 — Material catalogue UI (added during E2E planning)
**Root cause:** materials list endpoint existed and every dialog consumed it, but no view could CREATE a material — stock-in, POs and deliveries would be dead ends for a fresh org. **Fix:** "Add material" dialog in Inventory view (name, unit enum, category, unit cost) posting to `/api/materials` and invalidating the shared `['materials']` cache. **Accept:** fresh org can catalogue a material and immediately record an IN movement.

## MJG-016 — Delivery supplier inherited from PO (discovered in live walkthrough)
**Root cause:** `POST /api/deliveries` accepted `purchaseOrderId` and `supplierId` independently; a delivery created against a PO without explicitly re-picking the supplier stored `supplierId = null`, so the deliveries card rendered "No supplier recorded" even though the PO carried the supplier.
**Fix (two layers):** (1) server denormalization — when `purchaseOrderId` is provided and `supplierId` is not, the PO is loaded anyway for the org-ownership check, so capture it and inherit `po.supplierId` into the created delivery (data integrity going forward); (2) display fallback — `deliveryInclude` adds `purchaseOrder.supplier`, and `toDeliveryDTO` resolves `supplierName` as `delivery.supplier?.name ?? delivery.purchaseOrder?.supplier?.name ?? null`, which also repairs pre-existing rows without a migration.
**RED LINE:** no interaction with verification/approval flows — supplier metadata only.
**Accept:** delivery created against a PO without explicit supplier shows the PO's supplier name (old and new rows); explicit supplierId still wins when provided; cross-tenant PO still 404; `tsc`/`lint` clean; regression covered by MJG-020 suite assertion.

## MJG-017 — Attendance save-bar visibility (discovered in live walkthrough)
**Root cause (UX, not functional):** attendance is an explicit batch save by design (draft → "Save attendance (n)" bar), but during the walkthrough the queued-changes bar rendered as a neutral grey footer below the fold — the OWNER clicked around, assumed auto-save, and the dashboard briefly showed 0 workers on site. Behavior was correct; discoverability was not.
**Fix:** the sticky bar now signals dirty state with the brand's amber emphasis — when `changedEntries.length > 0`: amber-50 background, amber-300 border, amber-900 label, amber glow on the save button; neutral styling only when everything is saved. Status line gets `role="status" aria-live="polite"` so screen readers announce "N changes ready". Batch-save model itself is retained (deliberate design decision, documented in worklog WALKTHROUGH-01).
**Accept:** dirty bar visually distinct in table (desktop) and card (mobile) layouts; `aria-live` present; saved state quiet; `tsc`/`lint` clean.

## MJG-018 — SQLite backup & restore drill kit (report §7 item 2)
**Scope:** `scripts/db-backup.ts` (bun + prisma): reads `DATABASE_URL`, runs SQLite `VACUUM INTO` to `db/backups/mjengo-<timestamp>.db` (consistent online backup — safe while the dev server holds the DB), then opens the backup with a second PrismaClient (`datasourceUrl` override) and runs `PRAGMA integrity_check` + per-table row counts. `scripts/db-restore.ts <backup> [--into <path>]`: verifies the backup, copies it to the target (default: scratch path — never touches the live DB unless explicitly told). `docs/BACKUPS.md`: cron schedule, retention guidance, restore drill steps.
**Accept:** drill executed live in this sandbox: backup created → integrity ok → restored copy row counts match live DB; script exits non-zero on any check failure; cron line documented.
**Deferred (needs external infra):** off-site replication, scheduled automated runs (cron exists in docs only), PITR (SQLite has no binlog — documented).

## MJG-019 — Deployment kit (report §7 item 1 — sandbox-testable parts)
**Scope:** multi-stage `Dockerfile` (bun deps → prisma generate → next build → slim runtime with `docker-entrypoint.sh` running `prisma db push` before `server.js`), `.dockerignore` (node_modules, .next, dev DBs, logs, walkthrough assets), `.env.example`, `docs/DEPLOYMENT.md` (docker path + bare-metal bun path + smoke + backup cron), `scripts/smoke.sh <base>` (checks `/api` health JSON `status:ok database:connected`, landing 200, `/api/sites` 401 unauthenticated — exit non-zero on any failure). Investigation note: a suspected error-log typo in the `/api` health route was ruled out at byte level (the source already reads `'[health]'`; the earlier reading was a terminal-rendering artifact) — no source change required there.
**Accept:** smoke.sh executed live against :3000 → all checks pass; Dockerfile/entrypoint reviewed and consistent with the validated `build`/`start` scripts (docker daemon unavailable in sandbox — image build itself deferred to the deployment environment, documented).
**Deferred (needs external infra):** the physical deployment act, domain/TLS, secrets management.

## MJG-020 — Replayable API integration suite (report §7 item 3)
**Scope:** `tests/api-mjengo.test.ts` (bun:test, zero new deps) + `scripts/api-tests.sh` + `package.json` script `test:api`. The script boots a **production server** (`next build` → standalone) on **:3111** with an **isolated SQLite DB** (`db/api-test.db`, `prisma db push` before boot; real env `DATABASE_URL` wins over bundled `.env`), waits for `/api` health, runs the suite, kills the server, removes the test DB. The :3000 dev server is never touched.
**Suite (17 ordered cases, one linear journey):** health 200 → register org 201 (+ duplicate 409, wrong-password 401, unauthenticated 401) → site/material/stock IN (inventory math exact; OUT beyond stock 422) → supplier/PO DRAFT→SENT → **delivery against PO inherits supplier (MJG-016 regression)** → verify applies stock exactly once (re-verify 422) → worker/assignment/attendance → evidence self-verification **403** (segregation red line) → supervisor created + logs in + verifies → payment: supervisor approve 403, OWNER approve 200, mark-paid 200 → `/api/dashboard` totals assert every mutation.
**Accept:** `bun run test:api` green end-to-end in this sandbox with the dev server still healthy on :3000 afterwards; suite is the CI-replayable artifact the readiness report asked for.
**Deferred (needs external decisions):** component/E2E Playwright suite (browser CI), coverage thresholds.

## MJG-021 — Gate determinism: lint + bare tsc restored (recursive-audit finding)
**Root cause (two independent regressions):** (1) MJG-020 added `/// <reference path="../node_modules/bun-types/index.d.ts" />` to `tests/api-mjengo.test.ts`; the `@typescript-eslint/triple-slash-reference` rule forbids `path`-style references by default, so `bun run lint` exited 1 — lint was evidently not re-run after that edit, making the shipped "gates green" claim stale. (2) `tsconfig.json` `include: ["**/*.ts", "**/*.tsx"]` with only `node_modules` excluded compiles **sandbox artifact dirs** — `examples/websocket/*` (imports `socket.io`/`socket.io-client`, not installed), `skills/*`, `tool-results/*` — so the registry's documented gate command `bunx tsc --noEmit` failed for reasons unrelated to the product; earlier sessions had masked this by manually scoping tsc to `src/`.
**Fix (verified in working tree before filing):** (1) canonical Bun-documented form `/// <reference types="bun-types" />` — passes the rule's `types: "prefer-import"` option because bun-types is a types-only package; `bun:test` module resolution unchanged. (2) `tsconfig.json` exclude extended to `node_modules, examples, skills, tool-results` — bare tsc then compiles exactly the product scope (next-env, src, tests, scripts incl. db-backup/db-restore, .next/types); probe config run confirmed product dirs EXIT 0.
**Accept:** bare `bun run lint` and bare `bunx tsc --noEmit` both green with no scoping tricks; `bun run test:api` still 21/21 (suite + production build unaffected); scripts/db-*.ts remain inside the type-checked scope.
**Evidence:** lint clean; tsc clean; 21 pass / 0 fail / 63 expect() after the fix.

## MJG-022 — Repo hygiene: untrack sandbox artifact directories
**Root cause:** environment daemon checkpoint commits (UUID-named, e.g. `461dc2b`, `b946e23`) tracked non-product artifacts into the repository: `examples/websocket/{frontend,server}.tsx` (SDK samples referencing uninstalled deps — the very files that broke bare tsc) and `tool-results/read_*.txt` (raw tool output). They are not MjengoOS code, pollute `git ls-files` and future clones, and were the visible symptom behind MJG-021's tsc failure.
**Fix:** `git rm -r --cached examples tool-results` (untrack; files remain on disk, daemon-owned; no `.gitignore` entries — the daemon may legitimately re-checkpoint them). Product evidence convention stays `download/` + `worklog.md`.
**Accept:** `git ls-files examples tool-results` returns empty on both permanent branches; lint/tsc/test gates unaffected (eslint already ignored both dirs).

## MJG-023 — Production demo/test data wipe (launch hardening)
**Problem:** the runtime database carried the QA/walkthrough dataset — 62 rows across 17 tables (4 orgs, 6 users, 7 sessions, 3 sites, 3 suppliers, 5 materials, 3 POs, 3 deliveries, 2 workers, 2 evidence reports, 2 payments, stock levels/movements, attendance, assignments) — unusable for live customers and a PII liability.
**Tooling:** `scripts/db-audit-counts.ts` — read-only audit: dynamic table enumeration (cannot miss a residual table), `PRAGMA integrity_check`, `PRAGMA foreign_key_check` (orphan detection), per-table counts, `--zero-required` gate exits non-zero if any table has rows. `scripts/db-reset-with-backup.sh` — guarded reset: refuses without `--i-understand-this-wipes-the-database`; sequence = pre-audit → **verified online backup (MJG-018 kit, reversible)** → `prisma db push --force-reset` → zero-required post-audit.
**Executed live:** backup `db/backups/mjengo-2026-10-21T11-44-48.db` (integrity ok, restorable via `scripts/db-restore.ts`); wipe 62→0 rows across all 18 tables; integrity ok; 0 orphans; ZERO-RESIDUAL VERIFIED. Sweep of other sources: no seed scripts (`prisma/` has none), no uploads/object storage, no caches/queues/indexes (stack: Next standalone + SQLite), `mini-services/` empty, drill/backup artifacts gitignored, `.next` cache is build-only.
**Accept:** live DB serves smoke green on empty data (health/landing/401 guards); 21-case suite green (isolated DB); runbook documents the exact procedure; rollback = restore the backup.

## MJG-024 — Production hardening (launch)
**Fixes:** `next.config.ts` — (1) `typescript.ignoreBuildErrors: false` (type errors now fail production builds; verified: full `next build` passes with enforcement ON via the 21-case suite); (2) `reactStrictMode: true`; (3) baseline security headers on all routes: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` — verified live via curl. Cookie `secure` flag already production-correct (`NODE_ENV==='production'`, MJG-002); no demo UI/flags/test endpoints exist (MJG-011 audit; 23 routes are all business APIs + health).
**Honest gaps (documented, not blockers for launch posture):** in-app rate limiting absent — mitigate at the edge platform (Vercel firewall/WAF or reverse proxy); no external error-tracking/uptime alerting — health endpoint + `scripts/smoke.sh` provided; HSTS/CSP terminated at the edge (documented in DEPLOYMENT.md).
**Accept:** lint/tsc/test:api all green; headers present on responses; empty-DB smoke green.

## MJG-025 — GitHub publish + Vercel redeploy handoff
**Discovery:** token authenticated as `Roy-Wanyoike` (push access to `Youngshark-Technologies/Mjengo-OS`, default branch `main` @ 774f06ec). **The remote is a divergent implementation lineage: unrelated git histories** (no merge-base), remote carrying PR lineage #407–413, Supabase-based design docs (`docs/SUPABASE-DATABASE-DESIGN.md`), its own blueprint/audit/runbooks, `prisma/seed-all.ts`, `vitest` configs — ~457 src files / +89k lines not present locally, while local holds the validated Prisma/SQLite product (MJG-001..024) the remote lacks.
**Decision (Principal escalation, non-destructive):** overwriting either lineage destroys work (release-blocker class). Full-history push of `dev` was **declined by GitHub push protection** — the token entered the sandbox lineage at its initial commit (`21beec1`), tainting all ancestor blobs. Resolution: clean **squashed-tree branch** from the final validated state (secret-scan 0 hits; `upload/`, `examples/`, `tool-results/` excluded) + **history-bridge merge** (`-s ours`, tree verified identical) adopting remote main as ancestor so a PR is creatable; pushed as `sandbox/prod-readiness-2026-10-21`; **PR #414** (github.com/Youngshark-Technologies/Mjengo-OS/pull/414) documents both reconciliation options (sandbox-becomes-main adopt-merge; or selective feature adoption). Team decides via PR review — GitHub stays the source of truth.
**Security:** `upload/sharkpush.txt` (the token) was tracked locally by a daemon checkpoint — untracked in chore/prod-data-cleanup BEFORE any push; token used only via ephemeral credential helpers (nothing persisted); **rotation recommended**.
**Vercel:** no token/CLI in sandbox → redeploy cannot be executed locally. Handoff: merge the PR (or choose option) → Vercel git integration (per remote PR #408/#409 the repo is Vercel-connected) auto-deploys; note remote #409 changed `build` to plain `next build` for Vercel — reconciliation must carry that fix into whichever tree ships.
**Accept:** branch pushed; PR opened with divergence brief; no force-push; no token leakage; Vercel steps documented.

## MJG-026 — PostgreSQL migration track (hosting prerequisite)
**Problem:** schema changes ship via `prisma db push` only; **zero versioned migrations exist**. Render Postgres (and any hosted Postgres) requires replayable migration SQL; the datasource provider is `sqlite`, which cannot even connect to a hosted Postgres URL.
**Constraint (no collateral damage):** the sandbox runtime, dev DB, Docker path and the 21-case suite all run on SQLite — the switch must NOT break them (MJG-001..025 investments stay green).
**Fix (dual-schema pattern):** `prisma/schema.postgres.prisma` (provider `postgresql`, models identical) alongside the untouched SQLite `prisma/schema.prisma`; versioned migrations in `prisma/migrations/` (Postgres-owned, `migration_lock.toml` provider=postgresql) generated with `prisma migrate diff --from-empty --to-schema-datamodel`; `db:migrate:deploy` script (non-interactive `prisma migrate deploy --schema prisma/schema.postgres.prisma`); `scripts/check-schema-parity.ts` (normalized diff of both schemas, exit 1 on drift) wired into the QA gate; live verification = embedded Postgres → `migrate deploy` on a real server → full 21-case API suite against the migrated Postgres DB (fallback if binaries unavailable: SQL generation + validate + honest disclosure).
**Accept:** migration SQL generated & applied to a real Postgres; suite green against migrated PG DB; SQLite path (dev/sandbox/Docker/test suite) unchanged and green; parity gate in place; runbook documents the schema-change flow for both providers.

## MJG-027 — Hosted deployment: Vercel (frontend) + Render (backend)
**Problem:** no hosting configs exist (`vercel.json`, `render.yaml` absent); SQLite-on-Vercel is ephemeral (MJG-025 residual risk #3); the product owner requires **frontend on Vercel, backend on Render, deploys from `main` only**.
**Architecture (Solution Architect decision):** one codebase, two targets — **Vercel** serves the UI (landing/website + app views); when `BACKEND_URL` is set, `next.config.ts` rewrites `/api/:path*` → `${BACKEND_URL}/api/:path*` so the browser stays same-origin (cookie model unchanged, no CORS needed); **Render** runs the same app as the API service with Render Postgres (`DATABASE_URL`), applying versioned migrations (`prisma migrate deploy`, MJG-026) on every deploy; on Render `BACKEND_URL` is unset so `/api/*` resolves locally.
**Config:** `vercel.json` (framework nextjs, `buildCommand: next build` — carries remote PR #409's plain-build fix); `render.yaml` blueprint (runtime node, `branch: main`, autoDeploy, build = npm install + prisma generate (postgres schema) + next build, start = migrate deploy + node standalone server, health check `/api`); `.env.example` + `NEXT_PUBLIC_APP_URL` (app URL for CTAs, MJG-028) + `BACKEND_URL`; DEPLOYMENT.md hosted-deployment section with step-by-step for both platforms, env matrix, main-only policy, rollback, edge rate-limiting note.
**Accept:** configs present and internally consistent; `next build` + full gates green with rewrites code present (no-op without BACKEND_URL); smoke green; deploy-from-main-only documented and enforced by config (Render `branch: main`, Vercel production branch = main documented).

## MJG-028 — CTA routing to the app (Get Started / Sign in)
**Problem (live audit):** all five conversion CTAs (header, hero end frame ×2, footer ×2) are state-toggle buttons with no href — on a split frontend the marketing page cannot send users to the app; "mjengoupdate" (the product owner's app URL) appears nowhere in config.
**Fix:** `NEXT_PUBLIC_APP_URL` env (via new `src/lib/app-url.ts`): when set, CTAs render as anchors to `${APP_URL}/#get-started` (and `/#signin`); when unset, current in-page toggle behavior is preserved byte-for-byte (sandbox default). `page.tsx` honors the hashes on mount (`#get-started`/`#signin` → open auth view) so the deep link works both same-origin and cross-origin.
**Accept:** with env set, clicking Get Started navigates to the app and opens auth (browser-verified evidence); with env unset, landing/auth flows unchanged; lint/tsc/suite green.

## MJG-029 — Runtime hygiene: query logging + tracked secrets/DB
**Problem (FE/BE audit findings):** (1) `src/lib/db.ts` enables `log: ['query']` unconditionally — full SQL logging (with any embedded values) in production: log noise + potential data leakage; (2) `.env` is git-tracked (predates the `.env*` ignore rule) and the runtime `db/custom.db` is git-tracked — both violate secrets/data hygiene and taint clones.
**Fix:** gate query logging to `NODE_ENV === 'development'`; `git rm --cached .env db/custom.db` (files remain on disk for the sandbox runtime/packager) + explicit `.gitignore` entries; keep `.env.example` committed.
**Accept:** production server logs no SQL (verified via suite run output); `git ls-files` shows neither `.env` nor `db/custom.db`; gates green; sandbox boot unaffected (file still on disk).

## MJG-030 — Partner access model: supplier & logistics registration (DONE — design record; implemented via MJG-035/MJG-036)
**Current-state answer to the product owner's question:** roles are exactly `OWNER | SUPERVISOR | WORKER` (`src/lib/types.ts`), assigned only as: register → OWNER of a NEW org; OWNER creates SUPERVISOR/WORKER members (`POST /api/users`, OWNER-only). **Suppliers are data records, not identities** (`Supplier` model + `/api/suppliers`, managed by org staff; no login, no portal, no cross-org relationship). **Logistics/transport does not exist anywhere** in schema or code.
**Proposed design (for decision):** Phase 1 — add `Organization.type` (`CONSTRUCTOR | SUPPLIER | LOGISTICS`) + partner self-registration (creates partner-type org + OWNER); Phase 2 — cross-org PO visibility: supplier-org users see POs addressed to them, accept/acknowledge, optionally log shipments; logistics orgs receive delivery tasks. Segregation and tenancy rules carry over (partner sees only own relationships). Phased to avoid breaking the verified tenant model.
**Accept (of this issue):** design reviewed & approved by product owner → implementation issues filed. NOT implemented in this sprint (no silent scope creep).
**Decision (2026-10-22):** product owner directed "fix all issues" — design APPROVED for implementation. Implementation filed as **MJG-035** (Phase 1 + supplier PO visibility); Phase-2 remainder (constructor-endpoint org-type guard, logistics task model) filed as **MJG-036**. This issue closes as the design record.

## MJG-031 — GitHub lineage adoption & push (execution)
**Basis:** product owner directed "push the changes to GitHub" + "deployment from main only" + hosting prep — this is the PR #414 Option 1 decision (sandbox lineage becomes the product).
**Plan:** re-squash the hosting-ready tree (secret-scan first: no `.env`, no tokens, no runtime DB) onto the PR #414 head branch; comment the PR with the decision record; merge PR #414 via API (merge commit → remote main content = validated tree, remote history preserved in graph); align local `main`/`dev` to the published remote state (content-identical); push `dev`; temp branches deleted.
**Accept:** remote main = hosting-ready validated tree; PR #414 merged/closed with decision evidence; local and remote lineage converged; push protection clean (secret-scan 0 hits before push).

## MJG-032 — Assignment status FSM (DONE — feat/partner-access)
**Finding:** `PATCH /api/assignments/[id]` accepts any enum value from any current state (ASSIGNED/ACTIVE/COMPLETED jumps), unlike `PATCH /api/purchase-orders/[id]` which enforces `ALLOWED_TRANSITIONS`. Risk: completed assignments reopened, or active set on completed without `endDate` semantics. **Fix proposal:** mirror the PO FSM (ASSIGNED→ACTIVE→COMPLETED, guard endDate). Not implemented this sprint (behavior change requires product sign-off + suite coverage).
**Fixed (2026-10-22, "fix all issues" product direction):** server FSM `ASSIGNED→ACTIVE→COMPLETED` (COMPLETED terminal, endDate set exactly on completion) mirroring the PO pattern; workforce-view dropdown/mobile actions now offer only legal next statuses (client mirror of the FSM, plus explicit terminal states); suite case 29 covers jump→422, adjacent→200, endDate recorded, reopen→422. Product sign-off = the "fix all issues" directive.

## MJG-033 — Supplier creation role policy (DONE — feat/partner-access)
**Finding:** `POST /api/suppliers` accepts ANY role (WORKERs can create supplier records) while `POST /api/purchase-orders` (which consumes suppliers) is OWNER/SUPERVISOR-gated. Inconsistent privilege surface. **Decision required:** either gate supplier creation to OWNER/SUPERVISOR or document the deliberate looseness. Not changed this sprint (would alter tested behavior — suite asserts supplier creation in the golden journey under the OWNER session, so gating would pass, but policy call belongs to product).
**Fixed (2026-10-22, "fix all issues" product direction = the policy call):** `requireUser(['OWNER','SUPERVISOR'])` on POST /api/suppliers; procurement suppliers-tab manage controls hidden for WORKER (server 403 is the backstop); suite case 25 asserts WORKER→403 while the OWNER path stays 201.

## MJG-034 — Dependency hygiene (DONE — chore/dep-hygiene)
**Finding:** `next-auth@4.24.11`, `uuid@11`, `z-ai-web-dev-sdk` are declared dependencies with **zero imports** in `src/` (grep-verified). Each enlarges install surface (and `next-auth` pins old tooling). Remove in a dedicated hygiene PR after confirming no dynamic usage. Not done this sprint (install-surface change late in launch cycle = avoidable risk).
**Fixed (2026-10-22):** re-verified zero imports across `src/ tests/ scripts/` (incl. dynamic-usage grep), removed all three from `package.json`, `bun install` regenerated `bun.lock` (0 residual references); full gates re-run on the pruned tree (lint/tsc/30-case suite) — no collateral damage.

## MJG-035 — Partner access model implementation (DONE — feat/partner-access)
**Basis:** product owner approved via "fix all issues" (2026-10-22). Implements Phase 1 + the supplier half of Phase 2 of the MJG-030 design, phased so the verified tenant model is never broken.
**Schema (both prisma schemas + PG migration `20261022000000_partner_org_types`, additive-only):** `Organization.type String @default("CONSTRUCTOR")` (CONSTRUCTOR \| SUPPLIER \| LOGISTICS, zod-validated union — SQLite has no enums); `Supplier.partnerOrganizationId String?` FK → Organization ("PartnerOrgSuppliers", onDelete SetNull) + index — links a constructor's supplier *record* to the partner's real *organization*.
**API:** (1) `POST /api/auth/register` accepts optional `organizationType` (default CONSTRUCTOR) → partner self-registration creates a partner-type org + OWNER; (2) `/api/auth/*` + `requireUser` expose `organizationType` on SessionUser; (3) `POST /api/suppliers` gated OWNER\|SUPERVISOR (executes MJG-033); (4) NEW `PATCH /api/suppliers/[id]` { partnerOrganizationId: string\|null } (OWNER\|SUPERVISOR) validates the target org exists AND is type SUPPLIER; (5) NEW `GET /api/partners?type=SUPPLIER\|LOGISTICS` (OWNER\|SUPERVISOR) — partner org directory for linking; (6) NEW `GET /api/partner/purchase-orders` — SUPPLIER-org users see POs whose supplier record is linked to their org, `status != DRAFT` (only what was actually sent: SENT/RECEIVED/CANCELLED), newest first, with items + constructor org name; CONSTRUCTOR orgs → 403.
**Frontend:** register form gains an organization-type selector (Constructor / Supplier / Logistics); partner-org sessions get a dedicated read-only partner portal (supplier: PO inbox; logistics: profile + honest "task assignment ships later" note) instead of the constructor shell; suppliers tab shows the linked partner org + link/unlink dialog (OWNER\|SUPERVISOR, fed by /api/partners).
**Tenancy (unchanged invariants):** all existing queries remain org-scoped; partner orgs see only data addressed to them; DRAFT POs never leave the constructor org; no existing tested behavior changes except the MJG-033 role gate.
**Accept:** suite extended (~cases 22-30: partner registration, tenancy isolation, directory, linking, DRAFT-invisibility + SENT-visibility, FSM 422s incl., WORKER supplier-create 403, CONSTRUCTOR 403 on partner portal) green on SQLite AND migrated Postgres; parity gate green; browser E2E evidence for the partner journey; docs updated.

## MJG-036 — Partner phase-2 remainder (DONE — feat/partner-phase2; part (a) via MJG-058)
**Delivered (b):** Delivery.carrierOrganizationId (FK→Organization, SetNull, indexed) + acknowledgedAt/acknowledgedById; constructor assigns a LOGISTICS carrier at delivery creation (unknown → 404, wrong type → 422); GET /api/partner/delivery-tasks (LOGISTICS-scoped, newest first, take 500); POST /api/deliveries/[id]/acknowledge (carrier-org only; foreign → 404; repeat → 409 via write predicate). Acknowledge is a STAMP — zero stock effects, verify flow untouched.
**Delivered (c):** PurchaseOrder.acknowledgedAt/acknowledgedByOrganizationId (indexed) + new Shipment model (purchaseOrderId cascade, organizationId tenancy anchor, carrierName/trackingNo/shippedAt/estimatedArrival/notes); POST /api/partner/purchase-orders/[id]/acknowledge (MJG-035 visibility; repeat 409) + POST/GET /api/partner/purchase-orders/[id]/shipments (SENT or later; DRAFT 404, CANCELLED 422); constructor PO detail DTO carries ack + shipments; ack scalars also on list + partner-portal DTOs.
**Migration:** prisma/migrations/20261113120000_partner_phase2 (5 ADD COLUMN + CREATE TABLE Shipment + 4 indexes + 5 FKs, Prisma-migrate-diff-verified naming) — replayed green on embedded Postgres.
**Frontend:** partner portal logistics roadmap note replaced with real delivery-tasks list (skeleton/error/empty states, acknowledge button, 409 reconciliation); supplier section gains acknowledge + shipment form on SENT POs.
**Verification:** suite 43/43 (228 assertions) SQLite green in wt-be; RC2 gates on dev @ de35541: lint + tsc + SQLite + PG (new migration replayed) ALL GREEN; parity 344 lines OK. Follow-ups (P3, not blocking): constructor-side shipments display in procurement view (API already returns them); deliveries view carrier column.

## MJG-037 — Split-deploy API shadowing (DONE — chore/deploy-hardening)
**Finding (FE/BE agent):** `next.config.ts:13-15` returns a plain rewrite array → Next treats it as `afterFiles`; on a split deploy (BACKEND_URL set) the compiled `src/app/api/**` handlers ship in the frontend build and shadow the proxy — `/api/auth/login` would execute on Vercel with no `DATABASE_URL` → 500, the split architecture silently breaks.
**Fix:** return `{ beforeFiles: [{ source: '/api/:path*', destination: `${backend}/api/:path*` }] }` so the proxy wins over local handlers. No-op without BACKEND_URL preserved.
**Owner:** DevOps PE. **Accept:** rewrite object shape; full gates green; split-deploy behavior documented in DEPLOYMENT.md. **Verify:** build + suite + config review.

## MJG-038 — Vercel build must generate the Prisma client (DONE — chore/deploy-hardening)
**Finding (deploy agent):** `vercel.json` buildCommand is bare `next build`; repo ships `bun.lock` → Vercel installs with Bun, which skips `@prisma/client` postinstall (not in `trustedDependencies`) → API-route imports of `src/lib/db.ts` fail the build with an ungenerated client.
**Fix:** `buildCommand: npx prisma generate --schema prisma/schema.prisma && next build` + `trustedDependencies: ["@prisma/client", "prisma"]` in package.json.
**Owner:** DevOps PE. **Accept:** gates green; vercel.json + package.json consistent. **Verify:** config review + full build.

## MJG-039 — Render build installs devDependencies (DONE — chore/deploy-hardening)
**Finding (deploy agent):** `render.yaml:27-28` sets `NODE_ENV=production` as an env var (build+runtime on Render) → `npm install` (line 18) skips devDependencies → `next build` fails (typescript, @tailwindcss/postcss needed; typecheck enforced).
**Fix:** buildCommand `npm install --include=dev && npx prisma generate --schema prisma/schema.postgres.prisma && npm run build`.
**Owner:** DevOps PE. **Accept:** render.yaml consistent; gates green. **Verify:** config review + full build.

## MJG-040 — Build-time env traps on Vercel (DONE — chore/deploy-hardening + chore/docs-ci)
**Finding (ops agent):** `src/lib/app-url.ts:6` reads `NEXT_PUBLIC_APP_URL` at module top-level (inlined at build) and `next.config.ts:12` reads `BACKEND_URL` inside `rewrites()` (baked into the routes manifest at build). Setting either only as Vercel runtime env silently breaks CTAs / the /api proxy.
**Fix (documentation + config):** DEPLOYMENT.md hosted-deploy steps + env matrix get an explicit "set at BUILD time" callout for both vars on Vercel; render.yaml keeps NEXT_PUBLIC_APP_URL (correctly baked into the Render-served landing — audit's "zero effect" claim corrected); .env.example comments updated.
**Owner:** DevOps PE. **Accept:** runbook states build-time requirement unambiguously. **Verify:** doc review against code paths.

## MJG-041 — Reproducible Render installs (DONE — chore/deploy-hardening)
**Finding (ops agent):** `render.yaml:18` uses `npm install` but only `bun.lock` exists → npm cannot see it → unpinned, non-reproducible installs on the backend host.
**Fix:** generate + commit `package-lock.json` (npm install --package-lock-only --ignore-scripts) and switch buildCommand to `npm ci --include=dev` once the lockfile exists (falls back documented). Version drift vs bun.lock reviewed in PR.
**Owner:** DevOps PE. **Accept:** lockfile committed, satisfies package.json ranges; render.yaml uses npm ci. **Verify:** `npm ci --dry-run` clean; gates green.

## MJG-042 — Hash session tokens at rest (P1)
**Finding (security agent):** `src/lib/auth.ts:30` stores the raw session token as the DB unique key (`Session.token`); a DB read/backup leak exposes live sessions. Cookie keeps the raw token (httpOnly) — only the stored digest must change.
**Fix:** SHA-256 digest (hex) stored in `Session.token`; `createSession`/`destroySession`/`requireUser` lookup all hash first. No schema migration (TEXT column). Existing dev sessions invalidate (accepted; dev-only data).
**Owner:** Security PE. **Accept:** DB stores 64-hex digests only; suite (login/logout/me flows) green; no raw token findable in DB. **Verify:** suite + manual DB row check during test run.

## MJG-043 — Rate limiting on auth endpoints (P1)
**Finding (security + ops agents, corroborated):** zero rate limiting anywhere — public deploys expose login to brute force and register to org-spam.
**Fix:** in-memory sliding-window limiter (`src/lib/rate-limit.ts`): login keyed `ip` + `email` on FAILED attempts (8/15min → 429, reset on success), register keyed `ip` (20/hour → 429). 429 uses the standard `{error:{message}}` envelope. Per-instance limiter documented (single Render service = correct scope; Vercel serverless note in DEPLOYMENT.md).
**Owner:** Security PE. **Accept:** thresholds enforced; suite thresholds never trip (suite volumes validated); case MJG-056 covers 429. **Verify:** suite + new case.

## MJG-044 — PATCH /api/assignments/[id] role gate (DONE — fix/api-hardening)
**Finding (API agent):** status-machine PATCH is unroled — a WORKER can drive any org assignment through ASSIGNED→ACTIVE→COMPLETED. Creation (POST) stays deliberate-open (commented pattern, same as deliveries); the supervisory transition is not.
**Fix:** `requireUser(['OWNER','SUPERVISOR'])` on PATCH only. Suite case 15/29 drivers verified to be OWNER/SUPERVISOR (green).
**Owner:** Backend PE. **Accept:** WORKER PATCH → 403; FSM suite cases green. **Verify:** suite + manual 403 probe.

## MJG-045 — Root README + mjengoos-website premise (DONE — chore/docs-ci)
**Finding (docs agent):** no root README exists; `mjengoos-website/` NEVER existed in this lineage — the marketing site is the in-app landing (src/components/marketing/*, MJG-007). Stale references live only in download/FINAL_PRODUCTION_READINESS.md (evidence artifact) and one QA script.
**Fix:** write root README.md (stack, setup, env, scripts, architecture incl. Vercel/Render split, main-only deploy policy, pointer to docs/); note the premise correction in DEPLOYMENT.md; leave historical evidence files untouched.
**Owner:** Docs PE. **Accept:** README accurate against package.json/scripts; no new stale refs. **Verify:** doc-vs-code cross-check.

## MJG-046 — CI workflow file (DONE — chore/docs-ci; dormant until billing unlock)
**Finding (QA agent):** remote CI deliberately suspended 2026-10-13 (billing lock, issue #98-style); no .github/ in repo; local gates are the real gates.
**Fix:** commit `.github/workflows/ci.yml` (lint, tsc, schema parity, build, test:api on PRs→dev + pushes→main) so checks resume automatically when the billing lock lifts. Local gates remain authoritative until then.
**Owner:** DevOps PE. **Accept:** workflow YAML valid; documented as dormant. **Verify:** YAML lint.

## MJG-047 — GitHub PAT rotation + main-tip purge (P1, PARTLY USER ACTION)
**Finding (hygiene + security agents):** `upload/sharkpush.txt` holds an old, now-INVALID GitHub PAT (401 at last push attempt — MJG-031). File is untracked+ignored (never committed); two daemon-junk scripts on the polluted main tip reference its path. Rotation was already recommended.
**Fix (sandbox-side):** release process resets main's tree to dev (purges junk + any token-path references from the published tree). **User action:** create a fresh push-scoped token; publish via the prepared fast-forward push command (see OPEN-ISSUES-03 release notes).
**Owner:** Security PE (sandbox) / Product Owner (token). **Accept:** released tree contains no token paths; push command ready. **Verify:** secret scan 0 hits on released tree.

## MJG-048 — .gitignore gaps (P1)
**Finding (hygiene agent):** `download/` and `worklog-entries/` not ignored — daemon checkpoints re-track them (MJG-029 recurrence surface).
**Fix:** add both to .gitignore; release resets main tree. Daemon force-adds cannot be fully prevented sandbox-side — documented.
**Owner:** DevOps PE. **Accept:** entries present; released tree free of both dirs. **Verify:** git check-ignore + ls-tree.

## MJG-049 — Route-level error boundaries (DONE — fix/frontend-resilience)
**Finding (ops agent):** no error.tsx / global-error.tsx / not-found.tsx anywhere → runtime render errors show the default Next crash page.
**Fix:** minimal styled client boundaries with retry; not-found for bad URLs. SPA (single page.tsx) keeps boundaries at root level.
**Owner:** Frontend PE. **Accept:** files present; build green; error UI matches design tokens. **Verify:** build + tsc.

## MJG-050 — GET /api/partners returns 500 on bad query (DONE — fix/api-hardening)
**Finding (security + API agents):** raw `querySchema.parse` bypasses the `parseQuery` helper → `?type=BOGUS` throws ZodError → 500 instead of 400. Only route doing so.
**Fix:** use `parseQuery` (400 with message).
**Owner:** Backend PE. **Accept:** bad type → 400; suite case 26 (valid types) green. **Verify:** suite + MJG-056 case.

## MJG-051 — Milestone terminal-state guard (DONE — fix/api-hardening)
**Finding (API agent):** milestones PATCH lacks a transition map — COMPLETED reopenable, any role completes. Inconsistent with PO/assignment FSMs.
**Fix:** minimal guard mirroring assignment FSM: COMPLETED is terminal (reopen → 422); role policy left as-is (org-internal, was deliberate). Suite unaffected (no reopen case exists; MJG-056 adds one).
**Owner:** Backend PE. **Accept:** reopen → 422; create/complete flows green. **Verify:** suite + MJG-056 case.

## MJG-052 — Payment approve transactional (DONE — fix/api-hardening)
**Finding (API agent):** PENDING check → update not wrapped in a transaction (concurrent approvals could double-advance); recorder≠approver segregation deliberately NOT added (small-org OWNER self-approve is a legitimate pattern; evidence's rule is domain-specific).
**Fix:** wrap check+update in `db.$transaction` (interactive), re-check status inside.
**Owner:** Backend PE. **Accept:** suite case 18 green; race window closed. **Verify:** suite.

## MJG-053 — Bounded list queries (DONE — fix/api-hardening)
**Finding (API agent):** unbounded findMany on payments, deliveries, evidence, purchase-orders (nested items), assignments. Org-scoped so growth is per-org, but no ceiling.
**Fix:** `take: 500` + stable orderBy on each; frontend pagination is out of scope (lists stay UI-compatible at realistic sizes; ceiling documented).
**Owner:** Backend PE. **Accept:** suite list assertions green with limits in place. **Verify:** suite.

## MJG-054 — Expired-session pruning (P2)
**Finding (ops agent):** expired sessions only lazily deleted when presented → unbounded Session table growth on Render.
**Fix:** on successful login, `deleteMany({ expiresAt: { lt: now } })` (global, cheap, indexed enough at this scale).
**Owner:** Security PE. **Accept:** login prunes expired rows; suite login cases green. **Verify:** suite.

## MJG-055 — Boot-failure retry + deep-link intent + a11y (DONE — fix/frontend-resilience)
**Findings (UX + CTA agents):** (1) non-401 /api/auth/me failure renders BootSplash forever — no error, no retry; (2) `#get-started` deep link opens auth in LOGIN mode (default) instead of REGISTER — conversion friction against CTA intent; (3) org-type radio buttons lack a `role="radiogroup"` container.
**Fix:** page.tsx error card with Retry on non-401; `#get-started` → register mode, `#signin` → login mode; radiogroup wrapper.
**Owner:** Frontend PE. **Accept:** gates green; CTA deep links verified in browser evidence. **Verify:** suite + browser E2E.

## MJG-056 — Suite extensions (DONE — test/suite-extensions)
**Scope:** add cases: cookie flags (HttpOnly/SameSite on login), malformed register payload → 400, /api/partners?type=BOGUS → 400 (MJG-050), partner-org POST /api/sites → 403 (MJG-058), WORKER assignment PATCH → 403 (MJG-044), milestone reopen → 422 (MJG-051), rate-limit 429 (MJG-043, throwaway email), cross-constructor tenancy (second constructor sees empty lists + 404 on foreign ids).
**Owner:** QA PE. **Accept:** suite green (SQLite + Postgres); case count grows 30→38. **Verify:** both engines.
**Outcome:** 38/38 cases, 170 assertions, green in isolated worktree run (tsc clean). Empirically-verified deviations: wire form is `SameSite=lax` (asserted case-insensitively); `Secure` IS set (sessionCookieOptions ties it to NODE_ENV=production and the harness boots production — assertion documents the dev-boot caveat); zod v4 reports absent keys as type errors so malformed-name case uses empty string to hit the min(1) message; rate-limit math documented in a NOTE above the suite-final 429 case (8 slots pre-used, 12 admitted throwaways, stop-at-first-429 loop).

## MJG-057 — Docs/config hygiene batch (DONE — chore/deploy-hardening + chore/docs-ci)
**Scope:** package.json `engines.node >=20`; .env.example portable `file:../db/custom.db` (prisma resolves relative to schema dir) + GH_TOKEN/MJENGO_API_BASE notes; DEPLOYMENT.md:3-4 intro de-staled; BACKUPS.md absolute path generalized; start-script drift (bun sandbox vs node Render) + `tee` note; vercel region note (fra1 recommended to pair with Render region).
**Owner:** Docs PE. **Accept:** every doc statement matches code. **Verify:** doc-vs-code cross-check.

## MJG-058 — MJG-036(a): constructor-domain org-type guard (DONE — fix/api-hardening)
**Basis:** MJG-036 design (product-approved phasing); part (a) is mechanical and closes the "partner org can create constructor-domain records in its own org" sloppiness. Parts (b) logistics task model and (c) partner accept/acknowledge + shipment logging remain the phase-3 roadmap (MJG-036, owner: Product+Staff, acceptance criteria unchanged) — deliberately deferred per the phased MJG-030 design to keep each schema/tenancy change reviewable.
**Fix:** `requireUser(roles?, opts?: { orgType: OrganizationType[] })` (new optional param; SessionUser already carries organizationType) + apply `orgType: ['CONSTRUCTOR']` to 16 constructor-domain WRITES: sites POST/PATCH, materials POST, workers POST, inventory/movements POST, attendance POST, assignments POST/PATCH, milestones POST/PATCH, evidence POST, deliveries POST, purchase-orders POST/PATCH, suppliers POST, payments POST. NOT gated: users POST (org-generic team management), all GETs (read-only), partner routes (own gates). (Count corrected 17→16 per review: the 5 residual verify/mark-paid/PATCH writes are MJG-064.)
**Owner:** Backend PE. **Accept:** partner-org user → 403 on each listed write (MJG-056 case); every constructor flow green; suite green on both engines. **Verify:** suite both engines + 403 probe.

## MJG-059 — PG gate ordering: client generate must precede standalone build (DONE — chore/pg-gate-order)
**Finding (gate run 2026-11-13):** `api-tests-pg.sh` ran `bun run build` BEFORE `pg-migration-verify.ts` regenerated the Prisma client for postgres — `next build` traces and copies the CURRENT (SQLite) client into `.next/standalone/`, so the PG-backed server failed its health check with "the URL must start with the protocol `file:`". The gate had only passed historically because a failed attempt left a postgres client behind for the retry's build (non-deterministic).
**Fix:** api-tests-pg.sh step 2/5 runs `bunx prisma generate --schema prisma/schema.postgres.prisma` before the build; pg-migration-verify.ts keeps its belt-and-braces generate; teardown keeps restoring the SQLite client.
**Owner:** QA PE. **Accept:** `test:api:pg` green twice consecutively from a clean state. **Verify:** two consecutive full gate runs PASSED (migrations applied on embedded PG, suite green on migrated Postgres).

## MJG-060 — PG verify failure path leaked :3113 server + :3112 Postgres (DONE — chore/pg-gate-order)
**Finding (gate run 2026-11-13):** failure sites inside `pg-migration-verify.ts` `main()` called `process.exit(1)`, bypassing the `.catch` teardown — the :3113 standalone server and :3112 embedded Postgres kept running, so the next gate run died with EADDRINUSE.
**Fix:** failure paths throw (teardown runs via `.catch`); `api-tests-pg.sh` EXIT trap additionally frees 3113/3112 (`fuser -k`) as belt-and-braces.
**Owner:** QA PE. **Accept:** a failing pg gate no longer leaks processes; repeat runs deterministic. **Verify:** two consecutive full-pass runs after the fix.

## MJG-061 — Rate-limit IP derivation spoofable via X-Forwarded-For (DONE — fix/security-hardening)
**Finding (security PE):** `clientIp()` in login/register routes takes the LEFTMOST x-forwarded-for entry. Render APPENDS the true client IP to client-supplied chains → leftmost is attacker-chosen; on bare-server deploys there is no proxy at all. One rotating header per request defeats the 30-login/ip and 20-register/ip budgets entirely (credential stuffing / org spam at scale). Per-email budgets and scrypt still bind single-account attacks (why P1, not P0).
**Fix:** centralize `getClientIp(req)` in src/lib/rate-limit.ts: rightmost XFF entry validated with node:net isIP, fallback 'unknown' shared bucket; both auth routes use it; per-platform trusted-proxy note in DEPLOYMENT.md.
**Owner:** Security PE. **Accept:** spoofed chains cannot mint fresh buckets; suite green (suite sends no XFF → 'unknown' path unchanged). **Verify:** suite + code review.

## MJG-062 — CI workflow trigger + permissions (DONE — fix/security-hardening)
**Correction during fix:** the reported `branches: ain]` typo does NOT exist — byte-level inspection proves line 21 is `branches: [main]`; both reviewers' (and the fixer's initial) tooling swallowed the `[m` inside `[main]` as an ANSI reset sequence. Trigger was already correct; end-state verified by YAML parse (`push.branches: ['main']`).
**Applied:** top-level `permissions: contents: read` (the real gap).
**Owner:** DevOps PE. **Accept:** YAML valid; minimal permissions. **Verify:** YAML parse + review.

## MJG-063 — Payment approve: conditional state transition (DONE — fix/security-hardening)
**Applied:** `tx.payment.updateMany({ where: { id, organizationId, status: 'PENDING' }, data })`; count===0 → 409 "Payment is no longer pending"; 404 preserved for missing/foreign; DTO re-read inside tx. OWNER-only + CONSTRUCTOR orgType now via `requireUser(['OWNER'], { orgType: ['CONSTRUCTOR'] })`. Suite case 39 (second approve → 409, ledger integrity check) added before the suite-final rate-limit case; 39/39 (179 assertions) green.
**Finding (correctness PE, corroborated by security PE):** the PENDING check IS inside the interactive $transaction, but under Postgres READ COMMITTED two concurrent approvals both read PENDING; the second UPDATE (where: {id} only — no status predicate) blocks on the row lock then overwrites after the first commits → last-writer-wins, both 200. MJG-052's "race window closed" claim is only true on SQLite. Same-privilege (OWNER-only) so consistency/audit issue, not escalation.
**Fix:** make the transition part of the write predicate: `tx.payment.updateMany({ where: { id, status: 'PENDING' }, data })`; count===0 → 409 standard envelope; keep 404 for missing records; correct MJG-052 registry wording; suite gains a double-approve→409 case.
**Owner:** Backend PE. **Accept:** suite green incl. new 409 case; race closed under READ COMMITTED semantics. **Verify:** suite both engines.

## MJG-064 — orgType guard sweep completion (DONE — fix/security-hardening)
**Finding:** 5 constructor-domain writes still lack `{ orgType: ['CONSTRUCTOR'] }`: deliveries/[id]/verify POST, evidence/[id]/verify POST, payments/[id]/mark-paid POST, suppliers/[id] PATCH (partner-linking!), and payments/[id]/approve still uses bare requireUser + manual role check. Not exploitable today (creator endpoints are gated; rows org-scoped → partners only ever see 404) — defense-in-depth + pattern consistency (exactly the sloppiness MJG-058 targeted).
**Fix:** add the orgType opt to all five; convert approve to `requireUser(['OWNER'], { orgType: ['CONSTRUCTOR'] })` (OWNER-only red line preserved).
**Owner:** Backend PE. **Accept:** suite green (partner 403/404 behavior unchanged); guard list complete. **Verify:** suite + review.

## MJG-065 — Rate limiter memory bound (DONE — fix/security-hardening)
**Applied:** sweep on every 256th write (deletes only buckets whose every timestamp is older than maxWindowMs — live buckets unreachable by construction); MAX_BUCKETS=10_000 cap → expired sweep first, then new distinct keys share one 'overflow' bucket (still rate-limited); keys >200 chars SHA-256-hashed. Suite 429 math untouched (suite uses short keys, a dozen buckets, seconds-long run).
**Finding:** `src/lib/rate-limit.ts` buckets pruned only on same-key revisit; no sweep, no size cap. Combined with MJG-061 an attacker mints fresh keys per request (emails up to ~16KB pass zod) → unbounded heap growth (slow-drip DoS). Per-process/restart-clears → P2.
**Fix:** sweep expired buckets on a fraction of writes; hard cap on bucket count (expired sweep first, then shared 'overflow' bucket for new keys when full); cap key length (hash long email keys).
**Owner:** Security PE. **Accept:** suite green (429 math intact — sweep never evicts active buckets); bounded memory by construction. **Verify:** suite + review.

## MJG-066 — Gate/docs hygiene from wave-1 review (DONE — fix/security-hardening + chore/registry-e)
**Applied:** cleanup_pg ends with best-effort `bunx prisma generate` (SQLite restore on every EXIT, covers early parity/build failures); README getting-started gains `mkdir -p db`; DEPLOYMENT.md gains the MJG-061 trusted-proxy note (rightmost XFF, Render appends, strip-at-edge guidance) and its stale "rate limiting is not in-app" bullet corrected; registry 17→16 wording fixed here.
**Findings:** (1) api-tests-pg.sh cleanup_pg does not restore the SQLite client when the gate fails BEFORE pg-verify's teardown (parity/build failure) → next `test:api` boots with the PG-compiled client and false-fails; (2) `.env.example` portable `file:../db/custom.db` breaks fresh clones (db/ untracked, no mkdir guidance in README); (3) registry row MJG-058 says "17 endpoints", actual gated writes 16 (wording only).
**Fix:** add `bunx prisma generate` to cleanup_pg; README getting-started gains `mkdir -p db`; registry wording fixed (staff).
**Owner:** QA/Docs PE. **Accept:** early-failure path leaves a usable tree for the SQLite gate; fresh-clone instructions correct. **Verify:** doc-vs-code + gate behavior.

## MJG-067 — SQLite gate: regenerate Prisma client pre-run (DONE — chore/gate-client-sync)
**Finding (RC2 gate run 2026-11-13):** twin of MJG-059 on the SQLite side — api-tests.sh ran `db push --skip-generate` + build assuming the checked-out client matched the schema; after MJG-036's schema change a fresh worktree built the standalone server against a STALE client (tsc: unknown fields, missing Shipment model).
**Fix:** api-tests.sh step 1 runs `bunx prisma generate --schema prisma/schema.prisma` before db push/build (idempotent, ~1s) — harness is now self-sufficient on both engines.
**Owner:** QA PE. **Accept:** fresh worktree gate passes without manual client setup. **Verify:** RC2 SQLite suite 43/43 green in a freshly-hardlinked worktree.

## MJG-068 — Close-out: bun.lock trust record + §12 final report (DONE — chore/final-closeout)
**Finding (close-out session 2026-11-14):** gate installs deterministically added `@prisma/client` + `prisma` to `bun.lock` `trustedDependencies` (bun records postinstall trust for prisma generate); leaving it dirty perpetually polluted `git status`. Mandate §12's Final Engineering Report was also due.
**Fix:** commit the 2-line lockfile record (npm/`package-lock.json` path unaffected); author `docs/ENGINEERING_EXECUTION_REPORT.md` (issues/resolved/blocked counts, per-PE breakdown, traceability, gate results incl. 43/43 SQLite re-run + RC2 PG ×2, E2E journey table, security findings, two-branch confirmation, risks, readiness, next steps); copy to `download/` for the product owner.
**Owner:** DevOps/Docs PE. **Accept:** clean tree status; report matches registry/worklog numbers (65 DONE / 2 user-action OPEN of 67 + this row). **Verify:** gates + release scan.

## OPEN-ISSUES-03 — audit provenance
Ten parallel read-only audits (2026-11-12): CTA wiring, FE/BE integration, security/authz, DB/migrations, deploy configs, API surface, partner model, QA infra, docs accuracy, repo hygiene + frontend UX + prod ops. Consolidated: 0 P0, 13 P1, 8 P2, several P3 → filed as MJG-037..058 above. Prior-session claims re-verified: partner model (MJG-030/035) correctly implemented, FSMs correct, delivery-verify idempotent, payments OWNER-only, migrations replayable, schema parity clean, dev tree clean of secrets/junk (main tip polluted by daemon only).

## OPEN-ISSUES-06 — publication & evidence record (2026-11-28)
**MJG-031 DONE:** stored push-scoped credential (`upload/sharkpush.txt`, untracked+ignored) proved operational via GIT_ASKPASS probe (`scripts/askpass-github.sh`, token never in argv/output). Fetch ancestry: remote main `f8e8c4e` = "Merge PR #414: adopt validated product lineage" and remote dev `1600308` are ANCESTORS of local main/dev → clean fast-forward publication, no force, remote history preserved in graph (the approved MJG-031 mechanism, executed as FF because PR #414 had already merged remotely).
**MJG-047 DONE:** released tree secret scan 0 hits; push path operational (old credential was repaired server-side since the 401). Rotation remains recommended hygiene only.
**Browser E2E (release tree, throwaway DB copy, zero page errors):** landing renders; `#get-started` → "Create your organization" REGISTER mode with Constructor/Supplier/Logistics org-type radios (partner registration live); register → authenticated app shell with real persistence + correct empty state; logout; `#signin` → LOGIN mode; login → dashboard. Only network non-2xx = expected pre-auth `/api/auth/me` 401 boot probe. Observation filed as MJG-069.
**PG gate (agent OPEN-ISSUES-06-PG, isolated worktree @ 83fdac8):** PASS first attempt — 43/43, 228 assertions; `prisma migrate deploy` applied all 3 migrations (20261021000000_init, 20261022000000_partner_org_types, 20261113120000_partner_phase2); server healthy Postgres-backed on :3113; teardown self-verified; main repo untouched.
**MJG-069 filed (P3, OPEN):** hero CTA scrolls to auth without setting the `#get-started` hash, so the view opens in LOGIN mode; hash deep links themselves verified correct. One-line fix candidate for next frontend wave.

## MJG-070 — history-level secret purge at publication (DONE — release/scrub)
**Finding (2026-11-28, first push attempt):** GitHub PUSH PROTECTION rejected the FF publication of main+dev — two GitHub PATs (`upload/sharkpush.txt`, `upload/ferrix.txt`) are reachable as blobs in daemon-era history commits (flagged at commit 21beec1) inside the UNPUSHED ranges. The MJG-047 release purge was TREE-level only (tips clean); intermediate commits still carried the junk. Tokens were NEVER published (remote heads predate those commits; ancestry verified). Unblock URLs were NOT used — live credentials must never be whitelisted.
**Fix:** targeted history rewrite limited to the unpushed ranges (`git filter-branch --index-filter` removing `.env`, `db/custom.db`, `upload/`, `download/`, `tool-results/`, `worklog-entries/`, `server.log` across `origin/main..main` + `origin/dev..dev`; a first full-history attempt was discarded from refs/original BEFORE any push — published SHAs untouched). Scrub script tracked at `scripts/scrub-history.sh`.
**Verify:** junk objects in unpushed ranges = 0 (was 96 paths); tip trees byte-identical to pre-rewrite (diff empty); `origin/main`/`origin/dev` still ancestors (fast-forward preserved); dev/main parity empty; secret scan on tips already 0 hits; remote push-protection passes on the scrubbed lineage.
**Owner:** Security PE. **Accept:** publication passes push protection without whitelisting any secret. **Status:** publication executed via **PR #415** (merge commit `add6d05`) — remote main is PR-protected (GH006), the approved PR path was used; head branch + remote temp branches deleted; remote = exactly `main` + `dev`.
**Note (registry recovery):** this row + record were re-applied after a sandbox-daemon revert of `issues/INDEX.md` between edit and commit — commit f8c306b had captured the worklog addendum + scrub script but a stale INDEX; content verified in the committed tree this time (evidence discipline).

## MJG-071 — release SOP under PR-protected main (DONE — chore/release-sop)
**Basis (observed 2026-11-28):** remote `main` rejects direct pushes (GH006 "Changes must be made through a pull request") — the §10 policy is enforced server-side. The documented direct-push release commands are now invalid.
**Fix:** DEPLOYMENT.md gains a "Release SOP (main is PR-protected)" subsection; README/report push commands corrected; `scripts/github-publish-pr.ts` generalized (CLI: head, base, title, bodyFile; GH_TOKEN env) so every future release is: push `dev` → push `release/*` head → open+merge PR via the script → align local main to origin/main → bridge dev.
**Owner:** DevOps/Docs PE. **Accept:** no remaining doc instructs pushing directly to main; SOP matches the script's actual CLI. **Verify:** doc-vs-code cross-check.

## MJG-072 — frontend pagination for bounded lists (DONE — feat/list-pagination)
**Basis:** MJG-053 capped six list endpoints at `take: 500` and explicitly deferred frontend pagination ("lists stay UI-compatible at realistic sizes; ceiling documented"). Product direction now: deliver the deferred capability.
**Scope:** list GETs (payments, deliveries, evidence, assignments, inventory/movements, purchase-orders) accept optional zod-validated `page` (>=1) + `pageSize` (1..100, default 25); NO params means byte-compatible current behavior; response stays an array; org-filtered total exposed via `X-Total-Count` header. `src/lib/api-client.ts` gains a paginated helper (missing header means unknown total so hide count); six views gain a minimal Prev/Next + count pager per existing UI patterns, no new deps. Suite: no-param compatibility, page math, header count, 400s on garbage, cross-tenant exclusion.
**Owner:** Backend+Frontend PE, QA gates. **Accept:** all prior suite cases green unchanged + new pagination cases green; lint/tsc clean. **Verify:** full SQLite suite + browser sanity pass.

## MJG-074 — post-release hygiene & close-out evidence refresh (DONE — chore/post-release-hygiene)
**Basis (resume probe 2026-12-01):** after OPEN-ISSUES-07's release (PR #416, merge `aa0b15e`) the close-out evidence had gone stale: §12 report + worklog stopped at PR #415 (wave-6 record) — the PR #416 release and wave-7 features were not yet reflected. The resume probes ALSO ran against STALE local remote-tracking refs and a STRIPPED remote config (`git remote -v` empty — daemon interference documented since MJG-047: config stripped, tracking refs left behind), so the first draft of this row wrongly reported the dev bridge "UNPUSHED" and 4 remote branches "to prune".
**Execution findings (fetch + API — the trustworthy sources):** remote `dev` was ALREADY at the bridge `ed69ebf` (SOP step 5's second push HAD executed); remote branches were ALREADY exactly `{main, dev}` — `release/open-issues-06`, `release/open-issues-07`, `fix/vercel-build-script`, `dependabot/…` existed only as leftover LOCAL tracking refs (all absent after `git fetch --prune`; open-PR probe = 0). The real defect was operational: `origin` re-added (`https://github.com/Youngshark-Technologies/Mjengo-OS.git`), after which the askpass push worked first try (credential intact, write scope proven).
**Fix:** remote config repaired; report §1/§2/§4/§6/§8/§9/§10/§11 refreshed (73 rows / 73 DONE / 0 OPEN; suite 49/49 · 358 assertions; PR #416 publication record); close-out worklog appended + this correction recorded BEFORE release (stale-ref claims never shipped); probe helper `scripts/gh-pr-probe.ts` tracked (fetch-based; token via GH_TOKEN env only; caught its own tsc module defect in-gate).
**Lesson:** judge remote state by `git fetch --prune` + API probes, never by local tracking refs — the daemon can desync them; verify committed trees after any HEAD anomaly (this wave survived two daemon HEAD-flips via exactly that discipline).
**Numbering note:** MJG-073 was reserved for health-endpoint enrichment and dropped on inspection (`/api` health is already DB-aware with 503-degraded, see worklog wave 7) — the number is intentionally unused.
**Owner:** DevOps/Docs PE. **Accept:** remote = exactly `main` + `dev` (verified); local/remote parity after release (`git diff main dev` empty); report/worklog current. **Verify:** post-release ref-checks + lint/tsc (docs-only wave; suite untouched — last full suite 49/49 · 358 assertions on the identical source tree, 2026-11-28).

## QA-ROLES-01 — role-based QA wave evidence (2026-12-01)
**Method:** 4 role actors in parallel against a throwaway DB on the production standalone build (:3100) — QA-A CONSTRUCTOR OWNER (UI walk via agent-browser + API depth; agent hit turn budget, journey completed by Staff close-out from QA-B's handoff), QA-B SUPERVISOR+WORKER (permission matrix + escalation probes), QA-C SUPPLIER partner OWNER (tenancy + PO acknowledge + shipments), QA-D LOGISTICS partner OWNER (tenancy + delivery-task acknowledge). Seeded identities (no register calls; 0 429s). Full per-actor reports: /tmp/qa-role-testing/qa-{a-owner,b-roles,c-supplier,d-logistics}.md (consolidated: docs/QA_ROLE_TESTING_REPORT.md). Findings BELOW were first-hand re-verified by the Staff close-out before filing (approve→409→mark-paid chain, verify-once stock delta +10 exactly, owner self-verify 403, worker site/material/movement/milestone writes 201/200, DRAFT-PO delivery verified 200, pagination contract 6/6, pager UI "Page 2 of 2").
**Red lines confirmed holding:** OWNER-only payment approve/mark-paid (403 even on bogus ids); evidence segregation 403 for reporter (both roles, exact message); users/member-creation 403 for non-OWNER; role/organizationId mass-assignment stripped; cross-org ids 404/empty; cookie contract (Secure/HttpOnly/SameSite); MJG-033/044/051 regressions green; partner tenancy (13+ polls, zero DRAFT/foreign-PO leaks).

## MJG-075 — WORKER write access to sites/materials/stock (DONE — fix/mjg-075-write-rbac; release PR #419)
**Observed (QA-B ×2, Staff re-verified ×1):** `requireUser(undefined, {orgType:['CONSTRUCTOR']})` on sites POST+PATCH, materials POST, inventory/movements POST — no role array. Worker created a site (201), renamed + status-flipped another user's row (200), minted a material (201), posted a real stock OUT (201; 220→215). Net effect: inventory custody and site records are mutable by the least-privileged role, and worker site edits feed the dashboard.
**Fix direction:** `requireUser(['OWNER','SUPERVISOR'], …)` on those writes (suite +3 cases: worker 403 ×3, supervisor still 201).
**Owner:** Security/Backend PE. **Accept:** least-privilege matrix per MJG-077 decision; no regression in OWNER/SUPERVISOR paths.

**Close-out evidence (fix wave, 2026-12-01):** first-hand multi-role verification — 11/11 worker write probes return 403 (sites POST/PATCH, materials, movements, workers, assignments, milestones POST/PATCH, POs, payments, suppliers) in `scripts/final-qa-matrix.sh` (49/49 PASS, 0 FAIL); OWNER/SUPERVISOR positive paths unchanged (suite `tests/api-mjg075.test.ts`, 10 tests / 66 asserts, gate green); cross-tenant 404 intact. Owner: Security/Backend PE. Accept: least-privilege matrix per MJG-077 decision; no regression in OWNER/SUPERVISOR paths — met.

## MJG-076 — crew-write scope asymmetry + milestone/status semantics (DONE — fix/mjg-076-crew-milestone; release PR #419)
**Observed (QA-B, milestone half re-verified by Staff):** worker POST /api/workers 201, POST /api/assignments 201, but assignment PATCH → 403 (MJG-044 correct) — creates it can never advance; milestone PATCH by worker → **200** (Staff: owner-created milestone → worker PATCH COMPLETED → 200), silently driving dashboard progress; dashboard showed "Westlands Ridge Apartments — Planning — 1/1 milestones — **100%**" (progress/status decoupled even for legitimate completions).
**Fix direction:** one crew-write rule (either workers+assignments+milestones all supervisor-gated, or worker can advance own assignments); milestone PATCH → OWNER/SUPERVISOR; decide milestone-completion → site-status proposal semantics.
**Owner:** Backend/Product PE.

**Close-out evidence (fix wave, 2026-12-01):** single crew-write rule live (worker 403 on workers/assignments/milestones writes); coupling verified end-to-end on the production build: milestone IN_PROGRESS flips PLANNING site → ACTIVE; all milestones COMPLETED → site COMPLETED; direct reopen of a COMPLETED site now 422 via MJG-083 guard; downgrade impossible through the coupling (never downgrades). Suite `tests/api-mjg076.test.ts` (12 tests / 51 asserts) green; golden FSM cases (MJG-032/044/051) unregressed in the 10-file SQLite gate.

## MJG-077 — read-scope: financials + member directory visible to WORKER (DONE — fix/mjg-077-read-scope; release PR #419)
**Observed (QA-B):** worker GET payments ledger (amounts, references, methods), users directory (emails, roles), dashboard monthlySpend/stockValue → all 200 with full data. May be intended site-transparency; needs explicit product sign-off. If restricted: payment amounts/references and user emails are the sensitive fields.
**Owner:** Security/Product PE. **Accept:** documented decision either way (+ gates if restricted).

**Close-out evidence (fix wave, 2026-12-01):** INTERIM least-privilege default shipped and first-hand verified: WORKER payments GET → 403; users directory projected to {id,name} (email/role keys absent); dashboard omits stockValue/monthlySpend + PAYMENT feed entries; PO list+detail strip total/unitCost for WORKER while OWNER/SUPERVISOR payloads are byte-unchanged (suite `tests/api-mjg077.test.ts`, 11 tests / 112 asserts). Product follow-ups filed as MJG-087 (materials/inventory unitCost exposure + sign-off of the interim defaults).

## MJG-078 — Evidence UI offers self-verification to the reporter (DONE — fix/mjg-078-evidence-ui; release PR #419)
**Observed (Staff, OWNER variant; QA-B, SUPERVISOR variant):** evidence card for own REPORTED record renders Verify/Reject action buttons; API 403s with the segregation message. Dead-end affordance on a compliance-critical flow.
**Fix direction:** hide/disable buttons when `reportedById === session userId` (+ tooltip "another supervisor must review").
**Owner:** Frontend PE.

**Close-out evidence (fix wave, 2026-12-01):** UI no longer offers Verify/Reject on own REPORTED rows (reporter sees the segregation rule; other supervisors keep actions) — `evidence-view.tsx` conditional on reportedById; API red line re-verified (reporter self-verify 403, another supervisor verifies 200 per QA-SUPERVISOR seat); evidence DTO exposes reportedById/reportedByName which the UI condition consumes. Frontend gates green (tsc/lint); API suite untouched (segregation cases already in golden journey).

## MJG-079 — logistics delivery-task DTO: no load contents, no site address (DONE — fix/mjg-079-task-dto; release PR #419)
**Observed (QA-D):** /api/partner/delivery-tasks exposes siteName + status only; no site location, no items[]. A hauler cannot plan what/where to haul. Supplier PO DTO already includes line items (parity argument). Nothing over-exposed today (no costs/org internals) — enrichment must keep that line.
**Owner:** Backend PE.

**Close-out evidence (fix wave, 2026-12-01):** hauler seat verified: tasks now carry siteLocation + items[] (materialName/unit/quantityDelivered), zero financial keys (recursive key walk); pagination MJG-072-parity (page/pageSize slice, X-Total-Count, 400s naming the param); tenancy isolation exact (carrier org sees only its tasks; cross-tenant ack 404). Suite `tests/api-mjg079.test.ts` (5 tests / 84 asserts) green. Site model has a single free-form location field — exposed as-is; structured address remains a product option.

## MJG-080 — shipment log has no quantity semantics (DONE — fix/mjg-080-shipment-qty; release PR #419)
**Observed (QA-C ×2):** shipment POST with `quantity` → 400 "Unrecognized key: quantity" (strict zod); over-shipment (9999 vs PO qty 5) and short-shipment are unrecordable partner-side; constructor deliveries flow owns quantities. Partner-side over/short visibility would close the loop on discrepancy detection.
**Fix direction:** optional per-item delivered-quantity on shipments (validated against PO items) or read-only PO items exposure to the linked supplier.
**Owner:** Backend/Product PE.

**Close-out evidence (fix wave, 2026-12-01):** shipment quantities live: items[] 201 persisted (supplier + constructor PO detail); 10× over-delivery bound authored (400 beyond, 201 at exactly 10×); unknown materialId + duplicate line authored 400s; legacy single `quantity` → authored MJG-080 message; missing carrierName → authored 'carrierName is required'; no-items backward compatible (items null). Dual-schema parity OK (345 normalized lines) + PG migration `20261201120000_mjg080_shipment_items` applied on embedded Postgres (4/4 migrations). Suite `tests/api-mjg080.test.ts` (13 tests / 42 asserts) green. Partner-UI input gap filed MJG-084.

## MJG-081 — API-consistency batch (DONE — fix/mjg-081-api-consistency; release PR #419)
**Observed (QA-B/C/D + Staff):** (a) unknown /api/* → Next.js HTML 404; method mismatch → 405 empty body (one transient 308) — add JSON catch-all under /api; (b) partner PO list + delivery-task endpoints silently ignore page/pageSize & garbage (200) while constructor endpoints 400 per MJG-072 parseQuery — reuse it; (c) /api/partners lists the caller's own org to itself (meaningless for linking); (d) missing carrierName → generic "expected string, received undefined" instead of authored message; (e) date-only inputs parse to UTC midnight (EAT +3 display off-by-one risk on dueDate/deliveredAt); (f) notes "" (PO) vs null (shipment) dual empty-shape; (g) no detail-GET routes for payments/deliveries/evidence — either add routes or document list-only as the contract.
**Owner:** Backend PE.

**Close-out evidence (fix wave, 2026-12-01):** JSON 404 catch-all (unknown /api/* → {error} envelope) and JSON 405 + Allow via /api-scoped middleware (method map of 35 route patterns, pages untouched) verified live; partner PO list pagination parity (header + 400 naming pageSize); /api/partners self-exclusion verified in BOTH directions (supplier browsing suppliers does not see itself; constructor sees the linked supplier); date-only parses to EAT midnight — PO expectedDate '2026-03-15' returns exactly 2026-03-14T21:00:00.000Z; notes normalizers shipped (adoption notes in api-helpers.ts). List-only contract stands by design (no detail-GETs added). Suite `tests/api-mjg081.test.ts` (9 tests / 90 asserts) green. Residuals filed: 405 Allow-header observability folded into middleware notes; no new issue required.

## MJG-082 — UI-polish batch (DONE — fix/mjg-082-ui-polish; release PR #419)
**Observed (Staff browser walk):** "5 deliverys" → deliveries (count label); null-supplier labels differ ("No supplier recorded" vs "unknown supplier"); React Select controlled↔uncontrolled warnings on the inventory site selector (stabilize defaultValue/value).
**Owner:** Frontend PE.

**Close-out evidence (fix wave, 2026-12-01):** 'deliverys' pluralization fixed at the count label (deliveries-view); null-supplier label unified to 'No supplier recorded' across deliveries view AND dashboard activity feed (labels.ts constant + dashboard route); inventory Select controlled↔uncontrolled flip eliminated (value always a defined string; '' sentinel before sites load). tsc/lint green; dev-server smoke clean.

## MJG-083 — COMPLETED site downgradeable via direct PATCH (DONE — fix/mjg-083-site-status-guard; release PR #420)
**Basis (multi-role verification wave, 2026-12-01):** first-hand probe on the post-fix production build — after MJG-076's coupling drove a site to COMPLETED, `PATCH /api/sites/[id] {"status":"PLANNING"}` returned 200, silently reopening a closed site (found by QA-OWNER + QA-SUPERVISOR seats; confirmed in final QA matrix).
**Fix:** `sites/[id]` PATCH guards terminality — a COMPLETED site cannot move to any other status (422 authored "Site is COMPLETED and cannot be reopened — status is terminal", MJG-051 precedent); idempotent COMPLETED→COMPLETED stays 200; non-status fields stay editable; non-terminal transitions (PLANNING/ACTIVE/ON_HOLD) remain OWNER/SUPERVISOR decisions.
**Evidence:** suite `tests/api-mjg083.test.ts` (6 tests / 26 asserts) green; final QA matrix 49/49 with the residual probe flipped 200→422; full 10-file SQLite gate PASS (exit 0).
**Owner:** Backend PE. **Accept:** no path reopens a COMPLETED site; MJG-075 gate intact (worker 403; cross-tenant 404). **Verify:** matrix check "MJG-083 FIXED" + suite green.

## MJG-084 — partner shipment form lacks per-line quantity inputs + shippedAt (DONE — fix/mjg-084-partner-shipment-ui)
**Basis (QA-SUPPLIER seat, 2026-12-01):** the MJG-080 backend contract is live (items[] persisted, authored errors), but `partner-view.tsx` posts only {carrierName, trackingNo, estimatedArrival, notes} — no per-line delivered-quantity inputs and no shippedAt field, so partners cannot use the new contract from the UI.
**Fix:** the supplier shipment dialog now exposes the full MJG-080 contract: per-PO-line delivered-quantity inputs prefilled with the ordered quantities (edit down for short, up for over — the server 10× bound still guards), clearable to omit a line (partial shipment; all cleared = legacy carrier-only entry), plus a shippedAt date field (server defaults to createdAt when omitted). A ShipmentLog block renders the persisted shipment entries per PO with per-line over/short/full chips against the ordered quantities; invalid lines block submit with an authored hint.
**Evidence:** tsc 0 findings; eslint 0 findings on the touched file; browser E2E golden path exercised on the fix tree (partner portal shipment form round-trips items[] + shippedAt and renders the persisted log).
**Owner:** Frontend PE. **Accept:** a supplier can log over/short quantities per line from the UI; shippedAt recorded. **Verify:** browser E2E golden path + tsc/lint.

## MJG-085 — delivery acknowledge is invisible to the constructor (DONE — fix/mjg-085-delivery-ack-visibility)
**Basis (QA-LOGISTICS seat, 2026-12-01):** POST /api/deliveries/[id]/acknowledge sets acknowledgedAt (409 on repeat) and the hauler sees it in delivery-tasks, but GET /api/deliveries for the constructor exposes no acknowledged* fields — the dispatch loop dead-ends (hauler acks, dispatcher never learns).
**Fix:** DeliveryDTO gains acknowledgedAt + acknowledgedByName; GET /api/deliveries and POST /api/deliveries/[id]/verify both populate them. The acknowledger sits in the carrier (LOGISTICS) org, so the name lookup resolves cross-org by id — safe because the ids originate from the constructor's own delivery rows and only the display name is exposed. The dispatch loop now closes: hauler acks → dispatcher sees who acknowledged and when, independent of verification status; the deliveries view renders a "Carrier acknowledged by <name> · <time>" line on any card once stamped.
**Evidence:** suite `tests/api-mjg085.test.ts` (8 tests / 33 asserts): pre-ack explicit-null shape; hauler ack 200; repeat ack 409; foreign LOGISTICS org 404 (cross-tenant indistinguishable); constructor + WORKER seats see stamp+name; verify response preserves the ack fields.
**Owner:** Backend PE + Product. **Accept:** constructor can see that the carrier acknowledged. **Verify:** ack as logistics → visible constructor-side (suite tests 04–08).

## MJG-086 — milestone FSM allows forward jumps (DONE — fix/mjg-086-milestone-fsm-guard)
**Basis (QA-SUPERVISOR seat + ENG-2 observation, 2026-12-01):** milestone PATCH enforces only COMPLETED-terminality (MJG-051); PENDING→COMPLETED skips IN_PROGRESS — inconsistent with the guarded assignment FSM (MJG-032 422s on jumps). Coupling (MJG-076) handles all paths, but the lifecycle is loose.
**Ruling (product, 2026-12-16):** milestones move strictly forward PENDING → IN_PROGRESS → COMPLETED (MJG-032 assignment precedent). Forward jumps (PENDING→COMPLETED) and downgrades (IN_PROGRESS→PENDING) are authored 422s: "Invalid status transition from X to Y — milestones move PENDING → IN_PROGRESS → COMPLETED". COMPLETED stays terminal with the verbatim MJG-051 message; idempotent same-status PATCHes stay 200 (MJG-083 terminal-idempotency precedent).
**Implementation:** ALLOWED_TRANSITIONS table in milestones/[id] PATCH ahead of the MJG-051 reopen-block; MJG-076 milestone→site coupling untouched (still only advances, never downgrades; site PATCH remains writable).
**Evidence:** suite `tests/api-mjg086.test.ts` (8 tests / 41 asserts) documents every transition incl. coupling (PLANNING→ACTIVE on first IN_PROGRESS; site COMPLETED after guarded completions), WORKER 403, foreign-org 404; golden-suite MJG-056 journey and api-mjg076 suite updated to the ratified sequence with the jump asserted as 422.
**Owner:** Backend PE + Product. **Accept:** authored guard tests document the chosen transitions. **Verify:** suite extension green.

## MJG-087 — WORKER read-scope residuals: unitCost on inventory/materials + interim-default sign-off (DONE — fix/mjg-087-readscope-ratification)
**Basis (ENG-3 residual + QA wave, 2026-12-01):** MJG-077's interim defaults covered payments/users/dashboard/POs; GET /api/inventory and GET /api/materials still expose material.unitCost to WORKER (stockValue ingredient). Additionally the interim defaults themselves (payments 403, directory projection, dashboard stripping) need formal product sign-off — they are deployed as least-privilege defaults, reversible.
**Ruling (product, 2026-12-16):** the four MJG-077 interim least-privilege defaults are RATIFIED as the permanent WORKER read scope — payments 403; users directory {id,name}; dashboard without stockValue/monthlySpend/PAYMENT feed entries; POs without total/items[].unitCost. EXTENDED to the audited residuals: GET /api/inventory and GET /api/materials strip material.unitCost for WORKER (OWNER/SUPERVISOR payloads byte-unchanged). Documented exception: workers.dailyRate stays visible (shared operational context for site planning, not a ledger field).
**Implementation:** role-conditional projections in inventory + materials routes (MJG-077 pattern); UI money-safety — inventory Stock-value cells and procurement Total cells render an em-dash when the scope omits the field, which also repairs the latent MJG-077 WORKER crash (formatMoney(undefined) TypeError on the procurement table/mobile cards).
**Evidence:** api-mjg077 suite extended to 14 tests / 149 asserts — inventory strip (WORKER absent, OWNER 700 intact, SUPERVISOR intact), materials strip, and a recursive money-field key walk (unitCost/total/stockValue/monthlySpend/amount) across deliveries, purchase-orders, inventory, materials, dashboard, users, sites, milestones with zero violations; tsc 0 + eslint 0.
**Owner:** Product + Backend PE. **Accept:** documented ruling implemented + tested; WORKER payload audited against a money-field key walk. **Verify:** suite tests 12–14 green.

## MJG-088 — hosted-split deployment rehearsal rig (DONE — feat/mjg-088-split-rehearsal)
**Basis (launch-prep wave, 2026-12-16):** the pending production path is a Vercel/Render split (MJG-027) whose `/api` proxy depends on a BUILD-time `BACKEND_URL` (MJG-040 trap: runtime-only setting silently serves /api in-process and the split deploy is broken). No gate currently exercises that contract end-to-end; the first proof would otherwise happen on the real deploy.
**Scope:** `scripts/rehearse-hosted-split.sh` — local dual-standalone rig: build A (unified, no BACKEND_URL) boots as the "Render API" on a scratch SQLite DB; build B (BACKEND_URL baked at build time pointing at A) boots as the "Vercel frontend". All assertions go through B only: /api health via proxy (db connectivity shape), landing 200 with hero marker, unknown /api path → JSON 404 envelope (MJG-081), business API unauthenticated → JSON 401, CTA anchors present, and a register→login→me journey crossing the proxy boundary (org lands in A's DB — the proxy proof).
**Owner:** Deploy/QA. **Accept:** exit-coded rig, all checks PASS with per-check PASS lines, MJG-040 trap demonstrated (in-process vs forwarded), run evidence recorded.
**Evidence (launch-prep wave, 2026-12-16):** `scripts/rehearse-hosted-split.sh` REHEARSAL PASS 6/6, exit 0 — through the split side (:3200) only: /api health via proxy (`database:"connected"`), landing 200, unknown /api path → JSON 404 envelope, /api/sites unauthenticated → JSON 401, register→`/api/auth/me` journey crossing the proxy boundary (write+read proven in the API sim's DB), MJG-040 bake proof — `http://127.0.0.1:3201` present in build B's `routes-manifest.json` `beforeFiles` rewrite and absent from build A; two-sided bake check + exit-99 preflight abort if any `.env*` defines BACKEND_URL. Documented rig fixes: Turbopack traces `@prisma/client` into standalone as a relative symlink — repointed to the absolute `readlink -m` target after staging; register payload requires `name` (registerSchema); landing SSRs the BootSplash so the hero marker is asserted via `openGraph.title`; Secure session cookie replayed as an explicit `Cookie:` header. Evidence `issues/evidence/mjg-088.md`; commit 705db65.

## MJG-089 — one-command launch verification kit (DONE — feat/mjg-089-launch-checklist)
**Basis:** post-deploy verification (FEATURE_INVENTORY §9 step 3) is documented as smoke.sh + a manual CTA check; it should be one exit-coded command an operator can run against a fresh deployment.
**Scope:** `scripts/launch-checklist.sh <base-url> [--probe-register]` extending smoke.sh: /api health 200 + JSON shape, landing 200 with hero marker, unknown /api path → JSON 404, business API unauthenticated → JSON 401 (never HTML), landing contains #get-started/#signin CTA anchors, summary line `PASS n/n` and exit code = failed-check count. `--probe-register` (loud staging-only warning) exercises registration for all three org types; default mode never writes data.
**Owner:** Deploy/QA. **Accept:** bash -n clean; green run evidenced against a local production/dev server; default mode is read-only.
**Evidence (launch-prep wave, 2026-12-16):** default mode PASS 5/5 + `SKIP 6` exit 0 (read-only); `--probe-register` PASS 6/6 exit 0 (all three org types registered 200 with role=OWNER + session cookie); negative controls — dead target → `PASS 0/5` exit 5, plain `python3 -m http.server` → all 5 FAIL exit 5 (the landing check genuinely rejects non-MjengoOS 200 HTML). Source-derived discovery: the landing SSRs the BootSplash (client-hydration gate) so hero markers/CTA anchors are asserted two-tier (SSR tier fires if a future version server-renders; fallback tier asserts the actually-served shell + hydration chunks); `#signin` outbound anchor confirmed absent — filed as MJG-092. Evidence `issues/evidence/mjg-089.md`; commit a06a5c7.

## MJG-090 — §11 monitoring probe kit (DONE — feat/mjg-090-monitor-probe)
**Basis:** §11 monitoring directives (health, latency budgets) name metrics but ship no runnable probe; wiring uptime checks on launch day should not be authored live.
**Scope:** `scripts/monitor-probe.sh <base-url> [--samples N --max-health-ms X --max-p95-ms Y]`: /api health latency + freshness, public-landing p95 over N samples, threshold violations → non-zero exit, per-sample table + summary. Authed probes (dashboard latency, 429 budgets, session-table growth) are env-gated stubs — documented honestly as requiring post-deploy credentials, never fabricated.
**Owner:** Ops. **Accept:** exit-coded; green run evidenced; a deliberately low threshold demonstrates the non-zero exit path.
**Evidence (launch-prep wave, 2026-12-16):** green run `--samples 10` → MONITOR PASS 22/22 exit 0 (health 7–9ms, public p95 41ms, authed SKIP line printed); negative proof `--max-health-ms 1` → exit 1 with `FAIL: health max latency 8ms > budget 1ms`; honesty demo — invalid `MJENGO_MONITOR_COOKIE` → real 401 from `/api/dashboard` → FAIL exit 1 (the authed branch never fabricates); two documented warm-up GETs per endpoint prevent dev-mode first-compile false-fails. Evidence `issues/evidence/mjg-090.md`; commit bebda4f.

## MJG-091 — CI workflow drift check (DONE — feat/mjg-091-ci-drift-check)
**Basis:** CI is dormant on the GitHub Actions billing lock (external); `.github/workflows/ci.yml` ships ready but nothing validates it stays in sync with the gate scripts it invokes — drift would surface as a red CI on unlock day.
**Scope:** `scripts/ci-drift-check.sh`: parse `.github/workflows/ci.yml` (PyYAML, regex fallback), verify every referenced repo script exists, check the workflow's toolchain vs `package.json` engines, and prove detection via a scratch-copy mutation (bogus script name → non-zero).
**Owner:** Platform. **Accept:** exit 0 on the current tree; mutated scratch copy → non-zero; evidence recorded.
**Evidence (launch-prep wave, 2026-12-16):** green run CI-DRIFT PASS 4/4 exit 0 on `.github/workflows/ci.yml` (refs resolved: `scripts/check-schema-parity.ts` direct + `scripts/api-tests.sh` via `bun run test:api` → package.json expansion; toolchain consistent with engines); mutation proofs — bogus `scripts/does-not-exist.sh` step → exit 1, `node-version: 18` vs engines `>=20` → exit 1, duplicate `run:` key caught by the strict loader (plain safe_load silently swallows it — proven) → exit 2; PyYAML 6.0.3 primary path, regex fallback exercised via PATH shim. Evidence `issues/evidence/mjg-091.md`; commit f802bee.

## MJG-092 — marketing Sign-in CTA: signInHref built but unconsumed (OPEN — product/mjg-092-signin-cta)
**Basis (launch-prep wave W2 + orchestrator source trace, 2026-12-16):** `src/lib/app-url.ts:9` exports `signInHref` (the MJG-028 deep-link contract half) but no component consumes it — the marketing surface wires only `getStartedHref` (hero EndFrame CtaLink). Inbound `/#signin` works (page.tsx maps it to LOGIN intent) and the auth view offers the login mode, so sign-in stays reachable — but there is no direct marketing Sign-in entry, and MJG-028's "from marketing buttons too" evidence covers `#get-started` only. Curl-level caveat checked: CtaLink can render a button with an `onActivate` handler (no href), so the trace covered both forms — no Sign-in CTA exists today.
**Scope (product decision):** either add a marketing Sign-in CTA consuming `signInHref` (hero secondary link or footer; browser-E2E the deep-link intent) or delete the dead export (tsc/eslint green).
**Owner:** Product. **Accept:** ruling recorded in this registry; implementation follow-through per the ruling.
