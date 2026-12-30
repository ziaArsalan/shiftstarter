# Decision Records (ADRs)

Chronological. Each: context → decision → why. Only significant decisions.

## ADR-001 — PostgreSQL (not MongoDB)  — ⚠️ partially superseded by ADR-008
**Context:** The reusable workflow template is written generically for MERN (MongoDB), but the Bobby Pharma quotation explicitly specifies PostgreSQL.
**Decision:** Use PostgreSQL. The project is PERN, not MERN.
**Why:** The quotation is the contract; data is highly relational (users↔shifts↔applications↔bookings↔payments). Confirmed with the client on 2026-11-11.
**Update (2026-11-12):** PostgreSQL remains; the *hosting/provider* decision (raw self-hosted Postgres) is superseded by **ADR-008 (Supabase-managed Postgres)**.

## ADR-002 — Prisma as ORM
**Decision:** Prisma over Drizzle / Knex.
**Why:** Best DX for this stack, type-safe client, declarative schema + straightforward migrations, pairs well with TypeScript across client/server. Confirmed 2026-11-11.

## ADR-003 — Simple `client/` + `server/` layout (no monorepo tooling)
**Context:** Template suggests a monorepo; mobile is future-only.
**Decision:** Two top-level folders, npm, no workspace tooling.
**Why:** Simplicity for a web-first, single-team build; avoids workspace overhead. Backend stays API-driven so mobile can be added later. Confirmed 2026-11-11.

## ADR-004 — JWT access + refresh with RBAC  — ❌ SUPERSEDED by ADR-009
**Decision:** Short-lived JWT access tokens + rotating refresh tokens (stored for revocation) + role-based middleware.
**Why:** Matches the quotation (JWT + RBAC); standard, stateless, mobile-friendly.
**Superseded (2026-11-12):** Custom JWT/argon2/refresh-token auth is replaced by **Supabase Auth (ADR-009)**. The M2 v1 implementation (`RefreshToken` model, `lib/tokens.ts`, argon2 hashing) is a checkpoint only and is removed in the M2 rebuild. RBAC survives but is re-expressed over Supabase JWT claims + `Profile`/`Membership` (ADR-010).

## ADR-005 — Agent model tiers (cost policy)
**Decision:** architect + developer = Opus; planner + qa-tester + bug-fixer = Sonnet; git-publisher = Haiku.
**Why:** Spend the strongest model only where reasoning quality drives outcomes (design + implementation); mechanical work (commits/changelog) runs on the cheapest model. Confirmed 2026-11-11.

## ADR-006 — QA via Playwright, interactive-driving
**Decision:** qa-tester drives Playwright step-by-step (text a11y snapshots), screenshots only on failure.
**Why:** Playwright is cheapest on tokens vs. browser/extension (text snapshots, not images) and reproducible. Interactive-driving chosen over script-first per user preference 2026-11-11.

---

## ADR-007 — Credential storage: Supabase Storage (resolves the M1 open "storage provider")
**Context:** M1 deferred the object-storage choice; M2 v1 shipped a local-disk impl behind a `StorageProvider` interface.
**Decision:** Use **Supabase Storage** (private `credentials` bucket) as the production storage, keeping the existing `StorageProvider` interface and swapping the local-disk impl for a Supabase impl. Public `brand-assets` bucket for chain logos.
**Why:** Full Supabase adoption (ADR-008) makes Storage the native, no-extra-vendor choice; private buckets + signed URLs preserve the "no public URLs / authenticated download" rule. Confirmed in direction with the client 2026-11-12. Supersedes the "local disk now, S3 in M5" recommendation in plans/MILESTONE-2 (v1).

## ADR-008 — Supabase-managed PostgreSQL (full adoption)
**Context:** Client call 2026-11-12 — Bobby wants to self-serve DB visibility and build an ecosystem (incl. a Lovable app) on one Supabase account; asked which is better.
**Decision:** Adopt **Supabase** as the managed Postgres + platform (DB, Auth, Storage). Prisma is retained for schema/migrations and business-logic queries against the Supabase connection string (pooled `DATABASE_URL` + `DIRECT_URL` for migrations). RLS policies authored as SQL.
**Why:** Managed Postgres with a friendly console, native Auth + Storage + RLS, and room for the client's wider ecosystem; still standard Postgres so Prisma is unaffected. Supersedes the self-hosted-Postgres hosting assumption of ADR-001.

## ADR-009 — Supabase Auth replaces custom JWT auth
**Context:** With full Supabase adoption, maintaining a parallel custom auth stack is redundant and higher-risk.
**Decision:** Use **Supabase Auth** for sign-up/in/out, sessions, and password reset. The client uses `@supabase/supabase-js`; Express verifies the Supabase access token via **JWKS** on protected routes. Drop the custom JWT issuance, rotating refresh tokens (`RefreshToken` model), and argon2 hashing.
**Why:** Less bespoke security surface, free session/refresh/reset/email flows, native RLS integration. Supersedes ADR-004. **New dependencies to approve before the rebuild:** `@supabase/supabase-js` (client + server) and a JWKS/JWT verifier (`jose`).

## ADR-010 — Multi-tenant SaaS model with expanded roles
**Context:** Client clarified the real role structure in the call.
**Decision:** Replace flat WORKER/PHARMACY/ADMIN with: **SUPER_ADMIN** (platform), **Organization** tenants whose members hold **OWNER/MANAGER** via a `Membership`, and individual **worker roles** PHARMACIST / PHARMACY_TECHNICIAN / PHARMACY_ASSISTANT / PHARMACY_STUDENT. Tenant isolation via **Supabase RLS** (client path) + Express service-layer scoping (API path). `Profile.id` = Supabase auth UUID.
**Why:** Matches the client's domain (chains with multiple staff/locations; cross-tenant super admin); scales to multiple orgs per account and the client's ecosystem ambitions.

## ADR-011 — Rewards via internal ledger + Blackhawk gift-card API  — ❌ SUPERSEDED by ADR-015
**Context:** Rewards are the client's core growth hook ("nobody else is doing rewards").
**Decision:** Design now, **build in M3**. Internal ledger (`RewardAccount` + immutable `RewardTransaction` EARN/REDEEM/ADJUST, idempotent per booking) with a configurable `RewardPolicy` (default $5 / 500 cents CAD). Redemption via the **Blackhawk** developer API (request card, track status, store external refs). EARN only on `Booking` → COMPLETED; CANCELLED/NO_SHOW excluded.
**Why:** Blackhawk has a developer API and a large Canadian gift-card catalog → good redemption UX; a ledger keeps balances auditable and decoupled from the provider. **M3 prerequisite:** Blackhawk developer account + API keys + sandbox (client-provided).
**Superseded (2026-12-03):** Blackhawk could not provide API access. Provider, earn trigger, account ownership and redemption flow are replaced by **ADR-015 (Tango Card, manual admin fulfilment at launch)**. The internal-ledger idea survives; the rules above do not.

## ADR-012 — Pharmacy-chain branding catalog
**Context:** Bobby wants clean, brand-forward shift listings showing chain logos; Canada skews to chain pharmacies.
**Decision:** Add a platform-curated **`PharmacyChain`** catalog (name, slug, logo), managed by SUPER_ADMIN, readable by all authenticated users. Organizations/locations reference a chain; independents leave it null. Capture a clean-UX guideline for M3 shift listings.
**Why:** Recognisable branding + uncluttered listings is a stated differentiator vs competitors; a shared catalog keeps logos consistent and lets independents opt out.

---

## ADR-013 — Staging preview before M3 (hosting) — SUPERSEDED by ADR-014
**Context:** 2026-11-17 — the client can't see the app (it only runs locally). Hosting was deferred to M5.
**Decision (proposed):** Stand up an early **staging** environment before M3: frontend on **Vercel** (or Cloudflare Pages), Node API on **Render** (always-on instance), Supabase (separate staging project preferred), transactional email via **Resend** (or Postmark), served at `staging.shiftstarter.ca`. All accounts are **owned and paid by the client**; Zia is invited as a team member (no shared passwords). Production deploy stays in M5.
**Why:** Lets the client click through each milestone; no VPS to run; ~US$7–10/month for staging. Confirm providers and costs with the client before creating anything.

## ADR-014 — Separate super admin portal (`admin/`) + one API — ACCEPTED, build in M3 — ⚠️ AMENDED by ADR-016 (layout only; behavioural decisions stand)
**Amended (2026-12-03):** folder layout below is superseded by **ADR-016** (`client/org`, `client/super-admin`, `client/shared`, `mobile/`); every behavioural decision here stays in force.
**Context:** 2026-11-20 — Zia wants the platform owner's control panel separate from the product, so a break in one app doesn't take down the other. Today the admin pages live inside `client/` under `/admin/*`.
**Decision:** Three parts, one repo:
- `client/` → `app.shiftstarter.ca` — the product: pharmacy orgs (OWNER/MANAGER) and workers. Admin pages removed; a SUPER_ADMIN who logs in here is pointed to the portal.
- `admin/` (new, same stack as `client/`, dev port 5174) → `admin.shiftstarter.ca` — super admin portal. Login only, no sign-up; rejects non-SUPER_ADMIN. Moves Dashboard, Users, Organizations, Credential queue, Chains out of `client/src/features/admin`. Shared bits (Supabase client, API helper, UI kit) are copied, not a shared package.
- `server/` → `api.shiftstarter.ca` — the single API for both web apps and the future mobile app. Only change: `CLIENT_ORIGIN` accepts a comma-separated list of origins (CORS).
- Platform side has **one role only: SUPER_ADMIN (owner)**. No platform manager role or team invites (no schema change). Resolves the "super admin mechanism" open decision: keep the `app_metadata` claim mirrored into `Profile.platformRole`.
- Root scripts gain `dev:admin`; `install:all`, `lint`, `typecheck`, `build` include `admin/`.
- Hosting: VPS with pm2 (API) + nginx (static `client/dist`, `admin/dist`, proxy `api.` → :4000) + certbot. Supersedes the Vercel/Render proposal in ADR-013.
**Why:** Isolates the owner's portal from the product (separate build/deploy, separate session), keeps one backend so web and mobile share the same rules; API RBAC stays the real security boundary. Deferred from 2026-11-20 because of the client demo that day; first task of M3.

## ADR-015 — Shift Rewards: Tango Card, manual admin fulfilment at launch — ACCEPTED, build in M3b (supersedes ADR-011)
**Context:** 2026-12-03 — Blackhawk could not provide API access, so the client switched the gift-card provider to **Tango Card** ([API v2 guide](https://developers.tangocard.com/docs/user-guide-tango-api-v2), support devsupport@tangocard.com, [sandbox portal](https://tango-portal.sandbox.tangocard.com/integrations)). The authoritative spec is the client's one-pager `client-docs/shift-starter-shift-rewards-developer-one-pager.pdf` (Bobby, dated 2026-12-03; launch **Jan 1 2027, Ontario**). Its rules differ from ADR-011 in ways that change the schema.
**Decision:** Keep the internal ledger; change who earns, when, how much, and how redemption is fulfilled. Each delta from ADR-011 is marked **Δ**.
- **Provider — Δ (Blackhawk API → Tango Card, manual).** At launch **every redemption is fulfilled by hand** by the SUPER_ADMIN in the Tango portal; no Tango API integration yet. Redemption goes through a `RedemptionFulfiller` interface: launch impl = **manual queue** (request waits for an admin); later impl = **Tango API** (swap-in, no ledger or UI change). `RewardProvider` enum `BLACKHAWK` → `TANGO_MANUAL` (launch) + `TANGO_API` (reserved). No gift-card catalog endpoint at launch.
- **Who earns — Δ (worker-only → worker + pharmacy owner).** Worker/pharmacist **$5** per qualifying shift; pharmacy **OWNER $10** per qualifying shift. ADR-011's `RewardAccount` is 1:1 per `WorkerProfile`. Schema: `RewardAccount` gains `holderType` (`WORKER` | `ORGANIZATION`) with exactly one of `workerId` / `organizationId` set (both unique, DB CHECK). The owner reward is credited to the **Organization's** account (billing is org-level, and the balance survives an ownership change); only an org **OWNER** can view and redeem it. A Profile that is both a worker and an owner has two separate accounts (different minimums). `RewardPolicy` holds `workerEarnCents` (500) and `ownerEarnCents` (1000), platform-level only (ADR-011's per-org override is dropped).
- **When earn happens — Δ (`Booking` → COMPLETED → three-part rule).** A reward is granted only when **all three** hold: (1) the booking is **COMPLETED** by the pharmacist, (2) the owner's card was **successfully billed** (`Payment` type CHARGE, status SUCCEEDED), and (3) the payment was **received through Stripe**, confirmed by the **signed Stripe webhook** — never by a client-side redirect. The trigger is the Stripe settlement webhook; a single guarded `grantShiftRewards(bookingId)` re-checks all three conditions inside one DB transaction, so it is also called on the COMPLETED transition to cover events arriving out of order. Posted, cancelled, unfilled and no-show shifts never earn. Idempotency moves from `RewardTransaction.bookingId @unique` to `@@unique([accountId, bookingId, type])` because one booking now produces several ledger lines (worker EARN, worker BOOST, owner EARN). **Dependency:** Stripe charges arrive in M4, so M3b builds and tests the ledger and the guard with simulated webhook events; the live Stripe wiring is finished in M4.
- **Owner-funded boosts — Δ (new; designed in from the start).** When posting a shift the owner may add a boost: `Shift.rewardBoostCents Int @default(0)`. The owner pays for it: the boost is added to the owner's Stripe charge for that booking, so "card billed" covers it. Shift cards and detail show the worker the **total reward** (base $5 + boost) before applying. The boost is snapshotted onto the booking at acceptance (`Booking.rewardBoostCents`) so the worker earns what they saw. It is earned under the same three-part rule and posted as its own `BOOST` ledger line tied to the same booking, so history shows base + boost = total.
- **Redemption — Δ (worker-initiated API order → pull-only request queue).** Redemption happens **only when the person asks**, never automatically. Minimum balance to request: **$50 worker**, **$100 owner** (`RewardPolicy.workerMinRedeemCents` 5000 / `ownerMinRedeemCents` 10000). `RewardRedemption` becomes an admin queue: `requestedById`, `amountCents`, `requestedAt` (who / how much / when); admin actions `processedById`, `sentAt` (date sent), optional `externalRef` (Tango order/reference) and `adminNote`. Status `REQUESTED` → `SENT` (or `CANCELLED` by admin with a reason). When the admin marks it **SENT**, a `REDEEM` ledger line (−amount) is posted in the same transaction and the balance goes down. While a request is open its amount is held: one open request per account, and available = balance − open request. The requester is **notified** when the card is marked sent (in-app `Notification` now; email once M4 notifications land). The request carries an `amountCents` field so either answer to the partial-vs-full question fits without a schema change.
- **No cap, no expiry — Δ (explicit).** Balances have **no upper limit and never expire**. No `expiresAt` columns, no expiry jobs, no expiry UI. Do not add any until Bobby sets a policy.
- **Clawbacks — Δ (ADJUST-only → explicit reversal).** If a reward is removed (e.g. the shift is disputed after payment, or the Stripe charge is refunded or charged back), the system posts a `REVERSAL` ledger line for each reward line of that booking, with `reversesTransactionId` (unique FK to the original line) and a reason. History keeps the original and shows the reversal; nothing is deleted or edited. The person is **notified**. Triggers: Stripe refund/dispute webhooks on the booking's charge, or a SUPER_ADMIN on dispute resolution. A reversal may take a balance below zero if it was already redeemed; no redemption is possible until the balance is back above the minimum.
- **What each person sees.** Current balance; history lines with the shift each came from and the date; boost shown as part of that shift's total; reversals shown inline.
- **Ledger types** become `EARN | BOOST | REDEEM | REVERSAL | ADJUST` (ADJUST stays for SUPER_ADMIN corrections with a note). The enum is additive, so a future promotion type needs no redesign, but none is built now.
**Why:** Matches the client's spec exactly while keeping the ADR-011 property that matters: an append-only, auditable ledger decoupled from the gift-card provider. Earning off Stripe settlement means rewards are only ever paid out of money actually received. A manual queue lets launch happen on Jan 1 2027 without waiting on a provider integration, and the fulfiller interface makes the Tango API a later swap-in.
**Open questions — pending Bobby; do not design or build until confirmed:**
- **Partial vs full redemption:** can someone above the minimum redeem only part of their balance and keep the rest?
- **Promotions:** the "10 qualifying shifts in a month = extra $25" idea in the one-pager is an **example only, not confirmed**. Build nothing for it.
- **Expiry policy:** none is set. Rewards do not expire (see above) until Bobby decides otherwise.
**Assumption to confirm with Bobby (made by this ADR):** the $10 owner reward goes to the Organization's account and any OWNER of that org may redeem it (relevant when an org has more than one owner).

## ADR-016 — Repo layout: `client/org` + `client/super-admin` + `client/shared` + `mobile/` — ACCEPTED (amends ADR-014, layout only)
**Context:** 2026-12-03 — the folder layout in ADR-014 (`client/` + root-level `admin/`, shared bits copied) does not match the code on branch `restructure/monorepo-3-apps`. Zia confirmed the **code is correct** and the docs must follow it. ADR-014 also predates the mobile app. This ADR changes the **layout only**.
**Decision:** One repo, three clients (two web, one mobile) plus shared web code and the API:
- `client/org` → `app.shiftstarter.ca` — the product app for pharmacy orgs (OWNER/MANAGER) and workers. Vite dev port **5173**. (ADR-014: `client/`.)
- `client/super-admin` → `admin.shiftstarter.ca` — the super admin portal. Vite dev port **5174**. (ADR-014: root-level `admin/`.)
- `client/shared` — **source-only** shared code (`components/`, `features/auth/`, `lib/`) used by **both** web apps through the Vite alias `@shared` → `../shared/src` plus matching tsconfig `paths`. Not a published package and not copied. **Reverses** ADR-014's "copied, not a shared package".
- `mobile/` — **Expo SDK 58 + Expo Router** React Native app with role-gated route groups `(auth)` / `(employer)` / `(worker)`. Talks to the same API.
- `server/` → `api.shiftstarter.ca` — unchanged; the single API for all three clients.

**Consequences (already implemented in commit `0d58cba` on `restructure/monorepo-3-apps`):**
- `client/shared` has its **own `package.json` and `node_modules`**; without them Vite cannot resolve bare imports (react, react-router-dom, zod, …) from files outside each app root. `install:all` installs `client/shared` **before** `client/org` and `client/super-admin`.
- Both web apps set `resolve.dedupe` for `react`, `react-dom`, `react-router-dom`, `react-hook-form` in `vite.config.ts`, with matching tsconfig `paths`. Without it there are two physical React copies ("Invalid hook call") and TS generic mismatches across the shared/app boundary (e.g. `UseFormSetError`).
- `mobile/` installs with **`--legacy-peer-deps`**: `expo-router@58` pulls `@radix-ui/react-tabs`, whose peer wants `react@^19.3.1`, while Expo 58 pins `react` 19.3.0. `npx expo install --fix` does **not** resolve it.
- Shared UI is **variant-driven, not forked**: `LoginPage` takes `showSignupLink` (default `true`); `client/super-admin` passes `false`, honouring ADR-014's login-only rule.
- **Open item:** root `lint`, `typecheck` and `build` cover `server` + `client/org` + `client/super-admin` only — **`mobile/` is not covered**.
- The code for this layout lives on branch `restructure/monorepo-3-apps` and is **not yet merged to `main`**.

**Still in force from ADR-014 (unchanged):**
- One API (`server/`) for all clients.
- `CLIENT_ORIGIN` accepts a comma-separated list of origins (CORS).
- **SUPER_ADMIN is the only platform role** — no platform manager, no team invites, no schema change.
- The portal is **login-only**: no sign-up; rejects non-SUPER_ADMIN.
- Domains split `app.` / `admin.` / `api.shiftstarter.ca`.
- Hosting: VPS + pm2 (API) + nginx (static web builds, proxy `api.` → :4000) + certbot.

**Why:** The docs must describe the code that exists. A source-only shared folder keeps one copy of auth/UI code for both web apps without publishing a package; the dedupe and install-order rules are what make that work with Vite and TypeScript. Behaviour, security boundary (API RBAC) and hosting are untouched.

## ADR-017 — Shift change requests (rate & terms negotiation loop) — ACCEPTED (mechanic), build in M3a — ⚠️ scope/commercial impact PENDING Zia
**Context:** 2026-12-03 — Bobby wants the incumbent, ShiftPosts (app.shiftposts.com), matched. Our teardown (`shiftposts-review/SHIFTPOSTS-APP-SPEC.md` §5.5–5.8, §15.5) calls its negotiation loop "the core marketplace mechanic to replicate". Our design models it as **one field**, `Application.proposedRate` ("Negotiation fields … Refined in M3"); "change request" appears nowhere in our docs or schema, so the mechanic is unspecified. Observed in the live product: a worker can apply **or** request changes; the owner can **Accept** (auto-assigns the applicant with the changed terms), **Counter offer**, or **Decline**; on an assigned shift the owner can request a change that **the worker must accept before anything is applied**. Negotiable fields: hourly rate, shift start/end time, assistant on site, technician on site, commute reimbursement (round trip), accommodation reimbursement. Each shift shows a history timeline (actor + action + timestamp). The bundle exposes `/shiftChangeRequest`, `/assignedShiftChangeRequest`, `/shift/request/expiration` and `/shiftChangeRequest/expiration`, so requests expire. **Verified from screenshots, not stated in the written spec:** several applicants can each hold an **open** change request on the **same** shift at once — one captured shift had four (Asmaa Elsayed, Peter Ryad, Rodyna Eleleamy, Sameh Algamal); the applicant list shows a green **Assign** button for applicants without a pending request and a blue **Review** button for those with one.
**Decision:** Model negotiation as a first-class entity with a per-shift audit trail, and snapshot agreed terms onto the booking. Schema below is **proposed** and lands in the M3a migration.
- **Negotiable terms (one shared set).** `hourlyRate`, `startAt`, `endAt`, `assistantOnSite`, `technicianOnSite`, `commuteReimbursementCents`, `accommodationReimbursementCents`. `Shift` gains the four it lacks (`assistantOnSite Boolean @default(false)`, `technicianOnSite Boolean @default(false)`, `commuteReimbursementCents Int @default(0)`, `accommodationReimbursementCents Int @default(0)`; 0 = not offered, CAD). Assumption: reimbursements are amounts, not just flags — a flag-only answer fits the same column (0 / > 0).
- **`ShiftChangeRequest` — new model, not columns on `Application`.** One row = one proposal. `shiftId`; `direction` (`WORKER_TO_OWNER` | `OWNER_TO_WORKER`, fixed for the whole thread); `proposedBy` (`WORKER` | `ORGANIZATION`, who made **this** round); `status` (`OPEN` | `ACCEPTED` | `DECLINED` | `COUNTERED` | `WITHDRAWN` | `VOIDED` | `EXPIRED`); `applicationId?` (set for `WORKER_TO_OWNER`) / `bookingId?` (set for `OWNER_TO_WORKER`) — **exactly one, matching `direction`, DB CHECK**; `workerId` (denormalised for scoping/notifying); `raisedById` (Profile), `respondedById?`, `respondedAt?`, `responseNote?`, `note?`; `parentRequestId? @unique` (the request this one counters, so a negotiation is a chain); `expiresAt?`; `createdAt`.
- **Proposed values are a set of deltas, not one scalar.** Nullable typed columns `proposedHourlyRate Decimal(10,2)?`, `proposedStartAt?`, `proposedEndAt?`, `proposedAssistantOnSite?`, `proposedTechnicianOnSite?`, `proposedCommuteReimbursementCents?`, `proposedAccommodationReimbursementCents?` — `null` = unchanged. `baselineTerms Json` freezes the full current terms at raise time (drives the "Original $50/h vs Requested $65/h" view and stale checks). Same validation as shift creation (rate > 0, `endAt` > `startAt`, cents ≥ 0).
- **No empty requests (incumbent defect — do not copy).** ShiftPosts' owner modal starts with all six toggles off and still enables **Request Change**. Ours: the API rejects a request with **no changed field**, and also any proposed value equal to the baseline; a DB CHECK requires at least one `proposed*` column to be non-null. The UI disables Submit until a field differs.
- **`WORKER_TO_OWNER` (pre-assignment).** Raised by the applicant on their own `PENDING` application — either while applying (`POST /shifts/:id/applications` with proposed changes creates both in one transaction) or later. **At most one `OPEN` request per application** (partial unique index `WHERE status = 'OPEN'`), but **many applicants may each hold one on the same shift at the same time** — that is normal, not an error. Owner/manager actions: **Accept** → auto-assigns that applicant on the changed terms (below); **Counter offer** → the request becomes `COUNTERED` and a new `OPEN` row (`proposedBy = ORGANIZATION`, `parentRequestId` = it) waits for the worker, who can accept (→ same auto-assign) or decline; **Decline** → `DECLINED`, the application stays `PENDING` at the posted terms. While an application has an `OPEN` request the owner cannot plain-Assign it — they must Review (mirrors Assign vs Review). The raiser may **withdraw** an `OPEN` request; withdrawing the application voids its open request.
- **`OWNER_TO_WORKER` (post-assignment).** Raised by OWNER/MANAGER on a `CONFIRMED` booking whose shift has not started; at most one `OPEN` per booking (partial unique index). **Nothing changes until the worker accepts.** Accept → the booking snapshot is updated in the same transaction. Decline → `DECLINED`; the effect on the booking is an open question (below). Direct edits to a `Shift`'s terms after assignment do **not** touch the booking — the booking is the contract and only an accepted request changes it.
- **⚠️ CONCURRENCY RULE — accepting one request closes the shift for everyone else, atomically.** This is the single easiest thing to get wrong. Accepting a `WORKER_TO_OWNER` request (or its counter), and the plain Assign path, both run through **one** service, `assignApplicant(shiftId, applicationId, acceptedRequestId?)`, in **one DB transaction**: (1) lock the shift row (`SELECT … FOR UPDATE`); (2) re-check the shift is assignable (next bullet), has no booking, and the request is still `OPEN` and unexpired — conditional `updateMany … WHERE status = 'OPEN'` must affect exactly one row, else abort; (3) mark the request `ACCEPTED` and the application `ACCEPTED`; (4) create the `Booking` with the term snapshot; (5) set the shift `FILLED`; (6) set **every other `OPEN` change request on that shift → `VOIDED`** and **every other `PENDING` application → `VOIDED`** (new `ApplicationStatus` value, so "shift filled" is not shown as an owner rejection); (7) write `ShiftEvent` rows for all of it; (8) insert an in-app `Notification` for the assigned worker **and each affected worker**. Commit or roll back as a whole; email/push fan-out happens after commit (M4). `Booking.shiftId @unique` stays as the last-line backstop against a double assign. (Today one shift = one booking; if `slots > 1` is ever honoured, void-others fires when the last slot fills — not decided here.)
- **Expired/cancelled shifts are never assignable (incumbent defect — do not copy).** ShiftPosts shows a shift dated Mon 02 January 2023, status Expired, with live Assign/Review buttons. Ours: a shift is assignable only when `status = OPEN` **and** `startAt > now()` (DB clock, checked inside the transaction above). Creating, accepting or countering a request and plain Assign are all refused otherwise. There is no `EXPIRED` `ShiftStatus`; "expired" is that same predicate, and the UI uses it to hide Assign/Review — the API check is the protection, the hidden button is cosmetic. Cancelling a shift voids all its `OPEN` requests and `PENDING` applications (with notifications); editing an `OPEN` shift's negotiable terms voids its `OPEN` pre-assignment requests, because their baseline is stale.
- **Agreed terms are snapshotted onto `Booking` (precedent: ADR-015 `Booking.rewardBoostCents`).** `Booking` gains `agreedHourlyRate Decimal(10,2)`, `agreedStartAt`, `agreedEndAt`, `assistantOnSite`, `technicianOnSite`, `commuteReimbursementCents`, `accommodationReimbursementCents` — written at assignment from the shift's terms overlaid with the accepted request's deltas, and changed afterwards only by an accepted `OWNER_TO_WORKER` request. **Downstream:** (a) M4 **payments compute from the booking snapshot, never from `Shift`** (hours × agreed rate + reimbursements + boost); (b) ADR-015's `grantShiftRewards` and boost logic read `Booking.rewardBoostCents`, which is snapshotted at the same moment as the terms. The boost is not a negotiable field.
- **Audit timeline — `ShiftEvent` (new, append-only).** `shiftId`, `type` (`SHIFT_CREATED`, `SHIFT_UPDATED`, `SHIFT_CANCELLED`, `APPLIED`, `APPLICATION_WITHDRAWN`, `APPLICATION_REJECTED`, `APPLICATION_VOIDED`, `CHANGE_REQUESTED`, `CHANGE_COUNTERED`, `CHANGE_ACCEPTED`, `CHANGE_DECLINED`, `CHANGE_WITHDRAWN`, `CHANGE_VOIDED`, `CHANGE_EXPIRED`, `ASSIGNED`, `BOOKING_CANCELLED`), `actorId?` (Profile; null = system), `actorKind` (`WORKER` | `ORG_MEMBER` | `SUPER_ADMIN` | `SYSTEM`), optional `applicationId` / `bookingId` / `changeRequestId`, `data Json?` (e.g. the deltas), `createdAt`. Written in the same transaction as the change it records; never updated or deleted. Shown on shift detail as the history timeline.
- **Expiry — approach decided, duration open.** Every request carries `expiresAt`, **always capped at the shift's `startAt`** (a request can never outlive the shift). Expiry is enforced lazily: reads show `expiresAt <= now()` as `EXPIRED`, and accept/counter re-check it inside the transaction; a later sweeper may flip the status and notify. The default TTL duration is an open question; until set, `expiresAt` = shift `startAt`.
- **Notifications.** In-app `Notification` rows (existing model, `type` string) for: request received, countered, accepted, declined, withdrawn, voided (shift filled / cancelled / terms changed), expired; plus the existing assigned/rejected events.
- **Access.** OWNER and MANAGER act on the org side (same as accept/reject applications); the worker acts only on requests tied to their own application/booking. RLS: org-scoped read/write for org members, own-rows for the worker, SUPER_ADMIN bypass (same pattern as `Application`).
- **`Application.proposedRate` is superseded.** Not read or written by new code; drop it in the M3a migration once Zia confirms no rows hold a value (destructive column drop — ask first).
**Why:** A single rate field cannot express two directions, counter-offers, several fields at once, per-applicant concurrency or a history. A separate entity keeps `Application` as "who applied" and makes each proposal an immutable, auditable row. Putting every assignment through one locked transaction is the only way to guarantee that four concurrent open requests resolve to exactly one booking and three voided, notified workers. Snapshotting onto `Booking` (as ADR-015 already does for the boost) means the price a worker accepted is the price paid, rewarded and shown, however the shift is later edited.
**⚠️ Scope / commercial impact — PENDING Zia (dated 2026-12-03, for the user — not an engineering decision).** MILESTONES.md M3a budgets this as "applications workflow (incl. rate negotiation field)" inside the $550 M3. A bidirectional loop with concurrent per-applicant requests, counter-offers, atomic void-others, booking snapshots, expiry and an audit timeline is materially more than a field. Treat it as **added scope** to be raised commercially (re-quote or change-order) with the client, following the MILESTONES.md commercial note and ADR-008..ADR-012. No milestone amount or status is changed by this ADR.
**Open questions — pending Bobby; the schema above fits either answer, build no policy for them until confirmed:**
- **Counter-offer rounds (decided: 3 per application, ADR-024):** unlimited ping-pong, or capped (e.g. one counter each way)? The chain (`parentRequestId`) supports both; the cap is one service constant.
- **Request TTL:** how long a request stays open before it expires (beyond the hard cap at shift start), and whether worker and owner requests differ.
- **Rewards vs renegotiation:** does a renegotiated rate change who pays an ADR-015 reward boost, and is the worker-visible total reward recomputed after a change?
- **Worker declines an owner change on an assigned shift:** does the booking get cancelled, or stay as it was? If the build reaches this first, do the non-destructive thing — booking unchanged, owner notified — and revisit.

## ADR-018 — Organization invitations by email + active-organization selection — IMPLEMENTED 2026-12-08 (requested by Zia); email provider choice PENDING Zia
**Context:** "Add a member" attached an existing account to an organization immediately, with no consent and no way to invite someone without an account. A person can also own one organization and be a member of another, but every org route used `memberships[0]`.
**Decision:**
- **Invitation, not immediate add.** `OrganizationInvitation` (new table, additive migration `20261208120000_org_invitations`): email, role, `tokenHash`, `expiresAt` (7 days), status PENDING / ACCEPTED / REVOKED; partial unique index = one PENDING per (org, email). `POST /orgs/me/members` is removed. The `Membership` row is created only in `POST /invitations/accept`.
- **Token.** 32 random bytes (base64url) in the emailed link `<APP_BASE_URL>/invite/accept?token=…`; only its SHA-256 hash is stored. Resend rotates the token. The API takes the token in the request body, not the URL. Acceptance requires a signed-in user whose email equals the invited address, claims the invitation with a conditional update (single use, race-safe), and works for a brand-new account (it creates the `Profile`, so an invitee never has to create their own organization). Worker accounts still cannot join an organization (existing M2 rule).
- **Email.** `EmailProvider` interface (`server/src/lib/email/`) with `resend` (HTTPS API, no new dependency) and a `console` fallback that sends nothing. The API always returns the real outcome (`delivery.status`: `sent` / `not_sent`); it never reports an unsent email as sent. Outside production the unsent link is returned as `devAcceptUrl`; production never returns or logs it. Supabase keeps sending auth emails (confirm, reset).
- **Active organization.** `X-Organization-Id` header selects the membership org routes act on; default = oldest membership; a non-member id is a 403 with no fallback. See ARCHITECTURE §4.3.
**Why:** Consent and a real audit trail for joining a tenant; a hashed single-use token limits the damage of a database or log leak; a header keeps every existing `/orgs/me/*` URL stable while making multi-org explicit.
**Pending Zia:** (1) confirm **Resend** as the production provider (or name another — one small adapter); (2) sender address/domain and its DNS verification; (3) production `APP_BASE_URL`.
**Known limits:** notifications are per user, not per organization — a notification about organization B opened while organization A is active can lead to a "not found" page until the user switches. An invitee who confirms their email in a different browser lands on onboarding and must reopen the invitation link.

## ADR-019 — Stripe payments: charge after confirmed hours, separate transfer to the worker — ACCEPTED (plan approved 2026-12-23), built in M4 Phase A
**Decision:**
- **Stripe Connect, separate charges and transfers.** The pharmacy's saved card is charged on the platform account; the worker's pay is a transfer to their Express account, tied to the charge with `source_transaction`. Cards and bank details are entered only on Stripe's hosted pages. Stripe ids are stripped from every API response (`lib/payments/redact.ts`).
- **Trigger.** Completing a shift charges nobody. The pharmacy confirms the agreed hours, or they confirm automatically (`HOURS_AUTO_CONFIRM_HOURS`, default 24). A pharmacy can question the hours, which stops the clock until it confirms after all or a super admin charges or waives.
- **Amount.** One shared calculation from the Booking snapshot (`payments.rules.ts`): pay + reimbursements + boost + employer fee (1 hour of the agreed rate). Tax is a separate field, 0 for now.
- **Only the signed webhook marks a charge SUCCEEDED**, which creates the payout and grants rewards (ADR-015).
- **No double charging:** one CHARGE row per booking, reused by retries; partial unique indexes; a row lock with a lease; Stripe idempotency keys. Those keys can expire after 24 hours, so an attempt with an unknown outcome is looked up at Stripe before anything is sent again.
- **Failures.** A declined charge is retried after 1 day, then 3 more, then waits for the owner. While one is unpaid, or without a saved card, the pharmacy can't book workers.
- **Refunds and lost disputes** (full) reverse the rewards and the transfer; Stripe does not do this itself. Partial refunds are recorded and reverse nothing. An open dispute holds unsent pay.
- **Background work** runs inside the API every minute. Row locks, not a separate service, keep several processes safe.
- **Off by default.** Without Stripe keys nothing changes. Shifts completed while payments are off are never charged later. Live keys are refused unless `NODE_ENV=production` and `STRIPE_LIVE_APPROVED=true`.
**Assumed until Bobby answers:** 24-hour auto-confirm (Q-B2), agreed hours are paid (Q-B3), a card is needed before booking (Q-B5), no tax (Q-B1, blocks live payments).
**Update (2026-12-29):** worker accounts are created with Stripe's **Accounts v2** API (recipient configuration, Express dashboard). Stripe refused v1 accounts in the first real test run. Who pays fees and covers losses is unchanged (the platform). Stripe requires the platform owner to choose the marketplace model and acknowledge refunds and chargebacks liability in Settings > Connect > Platform profile, or it refuses worker accounts.
**Proven in Stripe test mode (2026-12-29, `npm run test:stripe`, 4 of 4):** charge, transfer, refund with reversal, declined card, dispute, and creating a worker account with its setup link.
**Not yet proven:** Stripe's hosted card and payout pages, and webhook delivery over the internet.

## ADR-020 — Notification email queue — ACCEPTED (plan approved 2026-12-23), built in M4
**Decision:**
- An in-app notification can also be emailed (`email: { path, button }` on `createNotifications`). The `NotificationDelivery` row is written in the same transaction and sent after commit, so a failed email never undoes anything and a rolled-back change sends nothing.
- The API process sends due emails every 30 seconds. A conditional update claims each row, so several processes can run.
- Retries after 1, 5, 30, 120 and 480 minutes, then FAILED. All of them fall inside the 24 hours for which Resend ignores a repeated `Idempotency-Key`, so nobody gets the same email twice.
- With no email provider the row is SKIPPED, not saved up: old news must not go out the day email is switched on.
- **Sent now:** booking confirmed, booking cancelled (to the other side), hours to confirm, payment failed (owners), pay sent, payout setup needed. Account messages only. Offers and shift alerts need consent and an unsubscribe link first (CASL).
**Not yet:** preferences, quiet hours, push, and the remaining emails (after launch).

## ADR-021 — Proof of consent, and an admin activity log — built 2026-12-23 for M3 bugs 7, 8, 9, 14 and 17
**Decision:**
- **The server owns legal and consent wording** (`registration.rules.ts`, `consent.wording.ts`). The browser sends only the version it showed; an old version is refused. Change the version whenever the words change.
- **`ConsentRecord`** is append-only: every yes and no for text and email alerts, with the exact words, name, phone, email, IP address and device. `WorkerProfile` still says what applies now. There is no foreign key, because the proof must outlive the account.
- **Unsubscribe** works without signing in (`/unsubscribe`, a random token per yes). Every future shift-alert email must use `emailUnsubscribeUrl()`, and send nothing when it returns null.
- **`AdminAuditLog`** is append-only: verification decisions, document decisions and document views. A decision and its entry share one transaction. A view is logged before the file is sent.
- **Documents** can't change while an admin reviews the registration. Replacing one during registration deletes the old file. Rejecting a registration rejects only the documents the admin picks.
- **`trust proxy` is `loopback`**, so the API sees the visitor's real address when the local proxy sends `X-Forwarded-For`.
**Open (Bobby or a lawyer):** legal name, mailing address, phone and weekly text cap for the consent wording (version stays `-draft` until then); how long ID files are kept after verification; how long consent and activity records are kept.

## ADR-022 — Messages, ratings and shift reminders — built 2026-12-24 (M4 Phases B and C)
**Decision:**
- **One conversation per booking,** between the worker and the pharmacy's owners and managers, who share one inbox. It opens when the booking is confirmed and closes to new messages after a cancellation or no-show; the history stays readable. Anyone else gets a 404.
- **Polling, no live connection:** an open conversation refreshes every 10 seconds.
- **Message alerts:** one unread notification and email per person and booking, however many messages arrive. They never contain the message text.
- **Ratings:** 1-5 stars and an optional comment, once per side, only after completion. They can't be edited. Pharmacies see an applicant's average and count, not the comments.
- **Shift reminder:** sent to the worker once in the 24 hours before the start, and again if the time changes. Skipped when the shift was booked less than a day ahead.
- **No migration:** `Conversation`, `Message` and `Review` have existed since M2.
**Not in M4 (Zia, 2026-12-24):** push notifications, quiet hours and alert settings move to M5. Completion rate and on-time rate are left out until a rule is agreed.
**Open:** appealing a rating, and whether an admin can remove one.

## ADR-023 — Landing page waitlist — built 2026-12-24 (Bobby's request, Dec 21 call)
**Decision:**
- **`WaitlistEntry`** holds one row per email, added by the public `POST /waitlist` (rate limited). It is not an account. Only the API can read the table.
- **Joining again** gives the same answer, so nobody can test who is on the list. It never changes saved details; it can only add a missing yes to marketing email.
- **Consent:** the box is optional. A yes stores the exact words, time, IP address and device. The server owns the words, as in ADR-021.
- **Admins** see the list at `/admin/waitlist` and can download it as CSV for the email sequence.
**Open:** unsubscribing from the email sequence is handled by whatever tool sends it, not by this app. How long entries are kept is not decided.

## ADR-024 — Bobby's Dec 21 requests: counters, interns, check-in location, emergency, sorting, same-day — built 2026-12-26
**Decision:**
- **Counter offers: 3 per application,** both sides together (`MAX_COUNTER_OFFERS`). The worker's own first request is not a counter. Counting is per application, so declining and asking again doesn't restart it. At 0 the last offer can still be accepted or declined, and the application stays active at the posted terms. Workers can now counter from the web and the app.
- **`PHARMACY_INTERN` is its own role,** treated as licensed: licence number, licensing body, licence document and the active-licence declaration. Existing `PHARMACY_STUDENT` accounts are unchanged.
- **Check-in location:** `Booking.checkInLatitude/Longitude/AccuracyM`, read once when the worker taps Check in, with their permission. Refusing never blocks check-in, and the pharmacy sees that nothing was shared. The booking's two sides see a map link. We don't claim a distance, because pharmacy coordinates are only postal-code centres.
- **Emergency = starts within 24 hours** (`EMERGENCY_HOURS`), as a search filter and a badge. It is worked out from the start time, not stored.
- **Sorting:** soonest, rate, total pay, reward boost, nearest (needs a postal code), newest. Default unchanged: nearest for a distance search, else soonest.
- **Same-day availability** is a switch that writes a normal `Availability` window for the next 24 hours, so pharmacies' "matching workers" count includes it. Turning it off clears those hours only. It sends no alerts.
**Open (Bobby or a lawyer):** how long check-in locations are kept, and naming them in the privacy policy before this goes live. Check-in proof is what the device reports; it can be faked.

### Open decisions (deferred, ask before deciding)
- ~~Super admin mechanism~~ — **decided 2026-11-20 (ADR-014):** `app_metadata` claim mirrored into `Profile.platformRole`; single SUPER_ADMIN (owner) role, own portal in `client/super-admin` (path per ADR-016).
- **First-login provisioning** — Express `POST /auth/bootstrap` vs a Supabase DB trigger that creates the `Profile` on `auth.users` insert.
- **Prisma under RLS** — treat Express as a trusted tier enforcing tenant scoping in code (recommended), vs propagating JWT claims to Postgres so Prisma also runs under RLS.
- ~~Reward policy scope & eligibility~~ — **decided 2026-12-03 (ADR-015):** platform-only policy; three-part earn rule (completed + card billed + Stripe received); no cap; reversal on dispute/refund. Still open (pending Bobby): partial vs full redemption, promotions, expiry policy — see ADR-015.
- **Shift change-request policy (ADR-017)** — mechanic decided 2026-12-03; counter offers capped at 3 per application (ADR-024); still open (pending Bobby): request TTL, boost/total-reward effect of renegotiation, worker declining an owner change on an assigned shift. Scope/commercial impact pending Zia.
- **Workers belonging to agencies** — keep workers always independent (recommended now) vs enabling `OrganizationType.AGENCY` tenants later.
- **New dependencies to approve before the M2 rebuild** — `@supabase/supabase-js`, `jose` (JWKS verify); remove `jsonwebtoken`, `argon2`/`bcryptjs`, `cookie-parser` from the M2 v1 set.
- **Email + push notification providers** (M4) — note Supabase Auth covers auth emails; marketing/transactional email still open.
- **Hosting provider** — ADR-014: VPS (pm2 + nginx) on `app.` / `admin.` / `api.shiftstarter.ca`; ADR-013 Vercel/Render proposal superseded.
- ~~PR-per-milestone vs direct commits to main~~ — **decided 2026-11-17:** branch `M<n>` per milestone; no push/merge to `main` without the user's explicit permission (see GIT.md §Branching).

### User prerequisites (cannot be created by the build)
- **Supabase project(s)** (staging + production) + URL, anon key, service-role key, DB connection strings.
- ~~Blackhawk developer account + API keys + sandbox (M3)~~ — replaced by ADR-015: **Tango Card** portal access for the admin (manual fulfilment at launch, M3b); Tango API credentials only when the API swap-in is scheduled. **Stripe** test keys are also needed to exercise the earn rule end to end (M4).
- **Stripe** keys for testing (M4, as previously noted).
- **Pharmacy-chain logos** for the catalog (client to supply).
