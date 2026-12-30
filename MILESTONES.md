# Milestones — Pharmacy Staffing Marketplace

Batch unit of work = **one milestone**. Priorities: P0 critical → P3 low.
Statuses: `pending` · `in_progress` · `qa` · `blocked` · `done`.
Run with `/start`, `/start M2`, or `/start M2 --skip-qa`.

Billing/scope map to the quotation ($2,200 total).

> **Commercial note (2026-11-12, for the user — not an engineering decision).** The 2026-11-12 client call added scope beyond the original $2,200 / 5-milestone quotation: **Supabase adoption**, a **multi-tenant SaaS model** (orgs + memberships + super admin), a **rewards system** (ledger + gift-card redemption — Blackhawk at the time, now Tango Card per ADR-015), and **pharmacy-chain branding**. The milestone amounts below are left at their original figures; the added scope should be addressed commercially (re-quote or change-order) with the client. See docs/DECISIONS.md ADR-008..ADR-012.

---

## M1 — Planning & Architecture
- **Priority:** P0
- **Depends on:** —
- **Status:** done (2026-11-11 — committed & pushed to origin/main)
- **Amount:** $220
- **Goal:** Lock the architecture before any feature code.
- **Deliverables:** `docs/ARCHITECTURE.md`; Prisma data model + ERD; API endpoint map; RBAC permission matrix; UI screen inventory + primary user flows; empty `client/` + `server/` scaffold with tooling (TS, lint, format, env); `docs/DECISIONS.md` + `memory.md` seeded.
- **No feature code.**
- **Plan:** [plans/MILESTONE-1.md](plans/MILESTONE-1.md)

## M2 — Core Platform & Multi-Tenant Roles (Supabase rebuild)
- **Priority:** P0
- **Depends on:** M1
- **Status:** done (2026-11-17 — QA passed, committed & pushed to origin/main)
- **Amount:** $550 (see commercial note — added scope)
- **Goal:** Supabase auth + multi-tenant orgs/roles + profiles + credentials foundation.
- **Scope:** Supabase Auth (sign-up/in/out, session, reset) via `supabase-js`; Express JWKS verification + RBAC; `Profile` provisioning; **Organizations + Memberships (OWNER/MANAGER)**; worker profiles (4 worker roles); org locations; credential upload on **Supabase Storage**; **super-admin portal shell** (users, orgs, credential queue); pharmacy-chain catalog (super-admin CRUD + selection); responsive web shell; schema migrated to Supabase + RLS policies live.
- **Rewards:** data model only (schema present); earn/redeem logic deferred to M3.

## M3 — Marketplace Core Loop, Rewards & Branding
- **Priority:** P1
- **Depends on:** M2
- **Status:** pending
- **Amount:** $550 (see commercial note — rewards/gift cards/branding are added scope)
- **Goal:** The marketplace loop plus the rewards hook and brand-forward listings.
- **Super admin portal split (ADR-014, layout per ADR-016) — DONE on branch `restructure/monorepo-3-apps`, not yet merged to `main`.** The portal exists at `client/super-admin` (admin.shiftstarter.ca) with `AdminDashboard`, `UsersPage`, `OrgsPage`, `CredentialQueuePage`, `ChainsPage` routed under `/admin/*` behind a SUPER_ADMIN guard; `client/org/src/features/` holds only `auth`, `org`, `worker` — no admin surfaces remain to move. Single SUPER_ADMIN role, no platform managers. **Remaining for M3:** merge that branch, confirm `server/` multi-origin CORS (`CLIENT_ORIGIN` list), and update DEVELOPMENT + README run steps for the 4-app layout.
- **Also early in M3 — email confirmation UX (found in the 2026-11-20 demo deploy):** today, after sign-up the user only gets a small inline note, and logging in before confirming fails with a raw Supabase `email_not_confirmed` error and no guidance. Fix: (1) after sign-up, a dedicated "Confirm your email" screen showing the address used, with **Resend email** (cooldown) and "wrong email? start over"; (2) on login with an unconfirmed email, show "Please confirm your email to continue" + **Resend** instead of the raw error; (3) the confirmation link signs the user in and lands them on onboarding/dashboard with their sign-up details kept (QA M2 BUG-7); (4) re-enable **Confirm email** in Supabase (disabled 2026-11-20 for the client demo) and check the Site URL / Redirect URLs per environment. Auth emails go via Resend SMTP.
- **Also in M3 — readable form errors:** API validation errors show only "Validation failed". Map `error.details[].path` onto the matching form field (or list them in plain words), and make the API treat blank optional strings as absent so web and mobile clients don't trip on `""`.
- **Proposed split (flag for approval):**
  - **M3a — Core loop:** shift creation/management; search + advanced filters; location/radius search; applications workflow + shift change requests / terms negotiation per [ADR-017](docs/DECISIONS.md) (worker→owner and owner→worker requests, counter-offers, atomic assign that voids competing requests/applications, agreed terms snapshotted on the booking, shift audit timeline — added scope beyond the original "rate negotiation field", commercial impact pending Zia, see ADR-017); booking workflow; availability & role-based matching; clean/brand-forward shift listings (chain logo).
  - **M3b — Rewards + branding polish (per [ADR-015](docs/DECISIONS.md), supersedes the Blackhawk plan in ADR-011):** reward schema migration (worker + organization accounts, BOOST/REVERSAL ledger types, boost fields, redemption queue fields, policy amounts/minimums); three-part earn guard (completed + card billed + Stripe received — tested with simulated webhooks until Stripe lands in M4); worker $5 / owner $10; owner-funded shift boosts shown as total reward before applying; balance/history UI for workers and owners; pull-only redemption requests ($50 worker / $100 owner minimum); super-admin redemption queue fulfilled **manually in the Tango Card portal** (mark sent + date, balance decrements, requester notified); reversals with notification; no cap, no expiry; reward policy admin; finish chain-branding surfaces. Not built until Bobby confirms: partial vs full redemption, promotions, expiry.
- **M3b prerequisite:** Tango Card portal access for the admin (client-provided). No Tango API keys needed at launch.
- **Note:** rewards were folded into M3 per the client. If M3a+M3b overflows the milestone, propose promoting rewards to its own milestone (commercial).

## M4 — Payments, Messaging, Notifications & Verification
- **Priority:** P1
- **Depends on:** M3
- **Status:** pending
- **Amount:** $500
- **Goal:** Launch-enabling features.
- **Scope:** Stripe payments & payouts (CAD) + transaction tracking; worker/employer messaging; email notifications (push moved to M5, 2026-12-24); ratings & reviews; credential verification workflow (approve/reject) — super-admin reviewed. (Supabase Auth already covers auth emails.)
- **Plan:** [plans/MILESTONE-4.md](plans/MILESTONE-4.md) (approved 2026-12-23, smaller launch scope)

## M5 — QA, Deployment, Launch & Handover
- **Priority:** P2
- **Depends on:** M4
- **Status:** pending
- **Amount:** $380
- **Goal:** Ship it.
- **Scope:** Mobile push notifications and alert settings (from M4); full regression QA; security & performance hardening; dispute & cancellation management; analytics & reporting; staging + production deploy; documentation & handover.

---

### Selection rules (for `/start` with no ID)
1. Only milestones whose **dependencies are `done`** are eligible.
2. Among eligible, pick highest priority (P0 → P3), then lowest number.
3. Never select a milestone with unmet dependencies.
