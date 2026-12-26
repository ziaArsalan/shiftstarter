# Architecture — ShiftStarter (Pharmacy Staffing Marketplace)

Product: **ShiftStarter** · Domain: **shiftstarter.ca** · Brand: [BRAND.md](BRAND.md).

Status: **Revised 2026-11-12** after the client call (see `Bobby Seran, Zia Arsalan-transcript.txt`). This revision supersedes the M1 architecture: the platform moves to a **Supabase + hybrid-Express** stack with a **multi-tenant SaaS role model**, a **rewards system**, and **pharmacy-chain branding**. Feature code must conform to this document; deviations require approval and a DECISIONS.md entry.

## 1. Overview

A web platform where individual **workers** (pharmacists, technicians, assistants, interns, students) find and apply for shifts, and **pharmacy organizations** post shifts, review applications, manage bookings, message workers, and handle payments. A **super admin** oversees everything across all tenants.

Two new product pillars from the client call:
- **Rewards as the growth hook** — workers earn $5 and pharmacy owners $10 per qualifying (completed **and** paid) shift, plus any owner-funded boost; balances are redeemed on request for Tango Card gift cards (ADR-015). This is the differentiator ("nobody else is doing rewards").
- **Clean, brand-forward UX** — shift listings must be fast and uncluttered and show the **pharmacy chain logo** so workers instantly recognise where they'd work.

Design principle (unchanged): **API-driven, web-first, mobile-later.** Business logic lives behind a versioned REST API so the mobile app can reuse the same backend. A mobile client **exists but is not yet functional** (ADR-016): an Expo SDK 58 + Expo Router React Native app at `mobile/` with role-gated route groups `(auth)` / `(employer)` / `(worker)`, scaffolded and installing. Screens are navigation shells with Supabase auth wired — no shift CRUD, no applicant lists, no push notifications. It consumes the same single API.

## 2. Stack

| Layer | Choice |
|---|---|
| Client | Web: React + Vite + TypeScript + Tailwind CSS; `@supabase/supabase-js` for auth/session — two apps (`client/org`, `client/super-admin`) + source-only `client/shared` (ADR-016). Mobile: Expo SDK 58 + Expo Router (`mobile/`) |
| Server | Node.js + Express + TypeScript (**hybrid**: owns business logic; validates Supabase JWTs) |
| Auth | **Supabase Auth** (email/password + sessions). Replaces custom JWT/argon2. Roles via custom claims + `Profile`/`Membership` tables |
| Database | **Supabase-managed PostgreSQL** |
| ORM | Prisma (schema + migrations + business-logic queries against the Supabase connection string) |
| Access control | **Supabase RLS** for tenant isolation on the client path + Express service-layer scoping |
| File storage | **Supabase Storage** (private `credentials` bucket) behind the existing `StorageProvider` interface |
| Payments | Stripe (Connect for payouts) — currency **CAD** |
| Rewards | Internal ledger + **Tango Card** gift cards — manual admin fulfilment at launch, Tango API later (ADR-015; Blackhawk/ADR-011 superseded) |
| Deploy | Supabase (DB/Auth/Storage) + hosted Node service + static client; staging + production |

See [DECISIONS.md](DECISIONS.md) ADR-007..ADR-017 for rationale and what was superseded.

### 2.1 Hybrid request model (who does what)

- **Client → Supabase directly** (via `supabase-js`): sign-up, sign-in, sign-out, session refresh, password reset; reading the signed-in user's own `Profile`; downloading credential files via short-lived signed URLs. All governed by **RLS**.
- **Client → Express API** (Bearer = Supabase access token): everything with business rules — org/membership management, shifts, applications, bookings, matching, messaging, payments/webhooks, rewards earn/redeem/redemption queue, super-admin operations.
- **Express → Supabase**: Prisma over the Supabase Postgres connection string for queries/migrations; Supabase Storage (service role) for writes; Supabase Admin API for privileged auth actions (e.g. seeding the super admin, setting custom claims).

## 3. Repo layout

Per [ADR-016](DECISIONS.md) (amends ADR-014's layout; code on branch `restructure/monorepo-3-apps`, not yet merged to `main`).
```
client/
  org/             React SPA → app.shiftstarter.ca — pharmacy orgs (OWNER/MANAGER) + workers (Vite dev :5173)
  super-admin/     React SPA → admin.shiftstarter.ca — super admin portal, login-only (Vite dev :5174)
  shared/          source-only shared code (src/components, src/features/auth, src/lib) — imported by both
                   web apps via the `@shared` → ../shared/src Vite alias + tsconfig paths; own package.json
                   + node_modules so bare imports resolve; not published, not copied
mobile/            Expo SDK 58 + Expo Router app; route groups (auth) / (employer) / (worker); same API
server/            Express API → api.shiftstarter.ca — single API for all three clients
                   (Prisma + Supabase JWT verify + Storage)
  prisma/schema.prisma   data model (DB source of truth)
  supabase/policies/     RLS policy SQL (authored here, applied via migration)
docs/ plans/ qa/   workflow system
```
- `install:all` installs `client/shared` **before** `client/org` and `client/super-admin`. `mobile/` installs with `--legacy-peer-deps` (expo-router@58 peer conflict on react 19.3.x; see ADR-016).
- Both web apps dedupe `react`, `react-dom`, `react-router-dom`, `react-hook-form` (`resolve.dedupe` + tsconfig `paths`) so shared code uses the app's single copy.
- Shared UI is variant-driven, not forked (e.g. `LoginPage` `showSignupLink`; `false` in `client/super-admin`).
- Root `lint` / `typecheck` / `build` cover `server`, `client/org`, `client/super-admin` — **not `mobile/`** (open item).

## 4. Auth, tenancy & RLS

### 4.1 Identity
Supabase Auth owns the canonical user in `auth.users`. For every auth user we keep a 1:1 **`Profile`** row in the `public` schema whose `id` equals the Supabase auth UUID (`auth.uid()`). The Profile carries app-level fields (`platformRole`, `status`, name, phone) and is the anchor for all relations.

### 4.2 Roles (multi-tenant SaaS model)
Replaces the old flat WORKER/PHARMACY/ADMIN.

- **SUPER_ADMIN** — `Profile.platformRole = SUPER_ADMIN`, mirrored into the JWT via Supabase `app_metadata`. Platform master portal: cross-tenant control and visibility over everything.
- **Organization** (= a pharmacy tenant). Members join via **`Membership`** with an **OrgRole**:
  - **OWNER** — full control of the org (locations, shifts, staff, billing, invite/remove members).
  - **MANAGER** — manage the org's locations, shifts, applications, bookings (no billing/member removal).
- **Worker roles** (individual supply-side `WorkerProfile.workerRole`): **PHARMACIST, PHARMACY_TECHNICIAN, PHARMACY_ASSISTANT, PHARMACY_INTERN, PHARMACY_STUDENT**.

A Profile may simultaneously be a worker and an org member (a pharmacy owner who also picks up shifts). Capabilities derive from `platformRole` + `Membership` + `workerProfile`, not from a single enum.

### 4.3 Request authentication (Express)
`supabase-js` on the client sends the Supabase **access token** as `Authorization: Bearer`. Express middleware verifies it against Supabase's **JWKS** (asymmetric keys) using a JWKS verifier (e.g. `jose`), then loads the caller's `Profile`, memberships, and worker profile into `req.auth`. RBAC middleware checks platform role / org role / worker status per route; service-layer ownership checks enforce that an org only touches its own rows.

**Active organization (ADR-018).** A Profile can belong to several organizations (own one, be invited to another). Every org-scoped route (`/orgs/me/*`, org-side bookings, applications, change requests, rewards) acts on the caller's **active membership**: the organization named in the `X-Organization-Id` request header, or — with no header — their oldest membership. A header naming an organization the caller is not an active member of yields **403** and never falls back to another org (`server/src/lib/activeOrg.ts`). The org web app picks the active organization in the header switcher, remembers it per user in `localStorage`, and sends the header on every API call (`client/shared/src/lib/api.ts`); role-dependent UI uses the role in the active organization.

### 4.4 Tenant isolation (RLS + service scoping)
- **RLS is authoritative for the client/supabase-js path.** Policies: a Profile can read/update only its own row; org-scoped tables (Organization, Membership, PharmacyLocation, Shift, Application, Booking, reward rows) are readable/writable only by members of the owning org (resolved through `Membership` with `auth.uid()`); SUPER_ADMIN bypasses via a claim check; the `PharmacyChain` catalog is readable by all authenticated users and writable only by SUPER_ADMIN; credential files are private.
- **Express connects with a privileged role, which bypasses RLS**, so the API **must** enforce the same tenant scoping in its services (every org-scoped query is filtered by the caller's org). RLS is defense-in-depth for the API path and the primary guard for any direct client DB access. (Optionally propagating the user JWT claims to Postgres so Prisma runs under RLS is noted as an open decision.)

### 4.5 RBAC matrix

| Capability | Worker | Manager | Owner | Super Admin |
|---|:--:|:--:|:--:|:--:|
| Manage own worker profile & availability | ✅ | — | — | ✅ |
| Upload own credentials | ✅ | — | — | ✅ |
| View own reward balance & request redemption | ✅ | — | ✅ (org account) | ✅ |
| Add a reward boost when posting a shift | — | — | ✅ | ✅ |
| Manage org profile & chain selection | — | — | ✅ | ✅ |
| Manage org locations | — | ✅ | ✅ | ✅ |
| Create/manage shifts | — | ✅ | ✅ | ✅ |
| Review applications / accept-reject | — | ✅ | ✅ | ✅ |
| Respond to change requests (accept / counter / decline); request a change on an assigned shift (ADR-017) | — | ✅ | ✅ | ✅ |
| Request changes on own application; accept/decline an owner change on own booking (ADR-017) | ✅ | — | — | — |
| Manage bookings (org side) | — | ✅ | ✅ | ✅ |
| Invite / remove org members, billing | — | — | ✅ | ✅ |
| Search & view open shifts | ✅ | ✅(own) | ✅(own) | ✅ |
| Apply to shifts | ✅ | — | — | — |
| Message counterpart in a booking | ✅ | ✅ | ✅ | ✅ |
| Confirm or question hours, which charges the card (ADR-019) | — | ✅ | ✅ | resolve |
| Manage the card, see payments, retry a failed one | — | — | ✅ | view + refund |
| Set up and receive payouts | ✅ | — | — | — |
| Leave reviews (post-booking) | ✅ | ✅ | ✅ | ✅ |
| Verify/approve credentials | — | — | — | ✅ |
| Manage pharmacy-chain catalog | — | — | — | ✅ |
| Configure reward policy / adjust balances / work redemption queue | — | — | — | ✅ |
| Resolve disputes; cross-tenant analytics & user mgmt | raise | raise | raise | ✅ |

## 5. Data model

Supabase Postgres via Prisma. Full schema: [`server/prisma/schema.prisma`](../server/prisma/schema.prisma). Key changes from M1:

- **`Profile`** replaces `User` — `id` = Supabase auth UUID; no `passwordHash`; adds `platformRole`. `RefreshToken` removed (Supabase manages sessions).
- **`Organization`** replaces `PharmacyProfile` — the pharmacy tenant; `type` (PHARMACY; AGENCY reserved); optional `chainId`.
- **`Membership`** — Profile↔Organization with `OrgRole` (OWNER/MANAGER) + status; unique per (org, profile).
- **`OrganizationInvitation`** — pending email invitation to an org (ADR-018): invited email, role, SHA-256 hash of the acceptance token, expiry (7 days), status PENDING/ACCEPTED/REVOKED; one PENDING per (org, email). RLS on, no policy (API-only).
- **`PharmacyChain`** — platform-curated brand catalog (name, slug, logo). Organizations and locations reference it; null = independent.
- **`WorkerProfile`** — now 1:1 with `Profile`; profession captured as `workerRole` enum.
- **`PharmacyLocation`** / **`Shift`** — belong to an `Organization`; shift `roleRequired` is a `WorkerRole`; location carries an optional chain override.
- **`Application`** — who applied to a shift. The old single `proposedRate` field is **superseded by ADR-017** (drop in the M3a migration once confirmed empty). Gains status `VOIDED` (closed by the system because the shift was filled/cancelled — not an owner rejection).
- **Negotiation (ADR-017; schema change pending in M3a):**
  - **Negotiable terms**, one shared set: hourly rate, start/end time, assistant on site, technician on site, commute reimbursement (round trip, cents), accommodation reimbursement (cents). `Shift` gains `assistantOnSite`, `technicianOnSite`, `commuteReimbursementCents`, `accommodationReimbursementCents`.
  - **`ShiftChangeRequest`** — one row per proposal. `direction` `WORKER_TO_OWNER` (tied to an `Application`, pre-assignment) or `OWNER_TO_WORKER` (tied to a `Booking`, worker must accept); exactly one of `applicationId`/`bookingId` (DB CHECK). `proposedBy`, `status` (OPEN/ACCEPTED/DECLINED/COUNTERED/WITHDRAWN/VOIDED/EXPIRED), nullable `proposed*` deltas (≥ 1 required, DB CHECK), `baselineTerms` JSON, `parentRequestId` (counter-offer chain), `expiresAt` (capped at shift start). At most one OPEN per application / per booking; **many applicants may each hold one OPEN on the same shift**.
  - **`Booking` term snapshot** — `agreedHourlyRate`, `agreedStartAt`, `agreedEndAt`, `assistantOnSite`, `technicianOnSite`, `commuteReimbursementCents`, `accommodationReimbursementCents` (plus `rewardBoostCents`, ADR-015). Payments and rewards read the booking, never the shift.
  - **`ShiftEvent`** — append-only per-shift audit timeline (type, actor, optional application/booking/request link, data, timestamp), written in the same transaction as the change.
- **Rewards (ADR-015; schema change pending in M3b):** **`RewardAccount`** (`holderType` WORKER | ORGANIZATION; one of `workerId`/`organizationId`; cached `balanceCents`; no cap, no expiry), **`RewardTransaction`** (append-only ledger; EARN/BOOST/REDEEM/REVERSAL/ADJUST; `@@unique([accountId, bookingId, type])` → idempotent earn; `reversesTransactionId` for clawbacks), **`RewardRedemption`** (admin queue: requester, amount, requestedAt, sentAt, processedBy, optional Tango ref; REQUESTED/SENT/CANCELLED), **`RewardPolicy`** (platform-only: worker 500 / owner 1000 cents earn; 5000 / 10000 cents minimum to redeem). `Shift.rewardBoostCents` + `Booking.rewardBoostCents` (snapshot) for owner-funded boosts.
- Payment/reward **currency defaults to CAD**.

### ERD

```mermaid
erDiagram
    Profile ||--o| WorkerProfile : has
    Profile ||--o{ Membership : "member via"
    Profile ||--o{ Notification : receives
    Profile ||--o{ Message : sends

    Organization ||--o{ Membership : "has members"
    Organization ||--o{ PharmacyLocation : operates
    Organization ||--o{ Shift : posts
    Organization ||--o| RewardAccount : "owner rewards"
    PharmacyChain ||--o{ Organization : brands
    PharmacyChain ||--o{ PharmacyLocation : brands

    WorkerProfile ||--o{ Credential : uploads
    WorkerProfile ||--o{ Availability : sets
    WorkerProfile ||--o{ Application : submits
    WorkerProfile ||--o{ Booking : works
    WorkerProfile ||--o| RewardAccount : owns

    PharmacyLocation ||--o{ Shift : hosts
    Shift ||--o{ Application : receives
    Shift ||--o| Booking : results_in
    Application ||--o| Booking : becomes
    Shift ||--o{ ShiftChangeRequest : negotiates
    Application ||--o{ ShiftChangeRequest : "worker → owner"
    Booking ||--o{ ShiftChangeRequest : "owner → worker"
    ShiftChangeRequest ||--o| ShiftChangeRequest : counters
    Shift ||--o{ ShiftEvent : "audit timeline"

    Booking ||--o{ Payment : settles
    Booking ||--o{ Review : rated_by
    Booking ||--o| Dispute : may_have
    Booking ||--o| Conversation : thread
    Booking ||--o{ RewardTransaction : "earns (worker, boost, owner)"
    Conversation ||--o{ Message : contains

    RewardAccount ||--o{ RewardTransaction : ledger
    RewardAccount ||--o{ RewardRedemption : redeems
    RewardRedemption ||--o| RewardTransaction : "debits when SENT"
    RewardTransaction ||--o| RewardTransaction : reverses
```

## 6. API surface (v1)

Base: `/api/v1`. Non-public routes require a valid Supabase access token (Bearer); RBAC per §4.5. Flows marked **[supabase-js]** are handled client-side directly against Supabase, not by Express.

**Auth / session — [supabase-js]**
- `signUp`, `signInWithPassword`, `signOut`, `getSession`/`refresh`, `resetPasswordForEmail`. Express has no password endpoints.
- `GET /auth/me` (Express) — returns the resolved `Profile` + memberships + worker profile + effective capabilities after a Supabase sign-in.
- `POST /auth/bootstrap` (Express) — first-login provisioning: create the `Profile` row and, per sign-up intent, a `WorkerProfile` or an `Organization`+owner `Membership`. (Alternative: a Supabase DB trigger — open decision.)

**Workers**
- `GET/PUT /workers/me/profile`
- `GET/POST/DELETE /workers/me/availability` (built in M3) · `PUT /workers/me/availability/same-day` (on/off for the next 24 hours, ADR-024)
- `GET/POST /workers/me/credentials` · `DELETE /workers/me/credentials/:id`
- `GET /workers/me/credentials/:id/file` — authenticated download (streams, or issues a short-lived Supabase signed URL)

**Organizations (pharmacy tenant)**
- `GET/PUT /orgs/me` (owner) · `GET /orgs/me/members` · `DELETE /orgs/me/members/:id` (owner removes)
- Invitations (ADR-018, owner): `GET/POST /orgs/me/invitations` (invite by email → PENDING invitation + email; response reports the real `delivery` outcome) · `POST /orgs/me/invitations/:id/resend` (new link, old one dies) · `DELETE /orgs/me/invitations/:id` (cancel)
- Invitations (recipient): `POST /invitations/lookup` (public, token in body) · `POST /invitations/accept` (signed in with the invited email; creates the `Membership`, and the `Profile` for a new account). Web page: `/invite/accept?token=…`
- `GET/POST/PUT/DELETE /orgs/me/locations(/:id)` (owner/manager)

**Pharmacy chains**
- `GET /chains` (any authed; for selection + logos) · `POST/PUT/DELETE /admin/chains(/:id)` (super admin)

**Shifts & marketplace** (M3)
- `GET /shifts` (search: filters, `emergency`, `sort`, location/radius, role, date, rate; responses include chain name+logo)
- `GET /shifts/:id`
- `POST/PUT/DELETE /orgs/me/shifts(/:id)` (org-owned)

**Applications** (M3)
- `POST /shifts/:id/applications` (optional proposed changes → also opens a `WORKER_TO_OWNER` change request, same transaction) · `GET /workers/me/applications` · `GET /orgs/me/shifts/:id/applications` (each row flags an OPEN change request → Review vs Assign) · `PATCH /applications/:id` (assign / reject / withdraw — assign runs the shared assign transaction, §7a; refused while the application has an OPEN request)

**Change requests** (M3a — ADR-017)
- `POST /applications/:id/change-requests` (worker, own PENDING application) · `POST /bookings/:id/change-requests` (OWNER/MANAGER, CONFIRMED booking, shift not started) — ≥ 1 changed field required
- `GET /orgs/me/shifts/:id/change-requests` · `GET /workers/me/change-requests` · `GET /change-requests/:id` (with baseline vs proposed and the counter chain)
- `PATCH /change-requests/:id` `{ action: ACCEPT | DECLINE | WITHDRAW }` — responder accepts/declines, raiser withdraws; ACCEPT on a pre-assignment request auto-assigns (§7a)
- `POST /change-requests/:id/counter` (responder; creates the next proposal in the chain; 3 per application, ADR-024)
- `GET /orgs/me/shifts/:id/events` — shift audit timeline

**Bookings** (M3)
- `GET /bookings` (scoped) · `GET /bookings/:id` · `PATCH /bookings/:id` (check-in with optional location/complete/cancel) — COMPLETED alone does **not** earn; it re-runs the reward guard, which grants only once payment is also confirmed (§7). Booking responses carry the agreed-terms snapshot (ADR-017).

**Rewards** (built M3b — ADR-015)
- `GET /workers/me/rewards` · `GET /orgs/me/rewards` (OWNER) — balance, available amount, history (shift, date, base + boost, reversals)
- `POST /workers/me/rewards/redemptions` · `POST /orgs/me/rewards/redemptions` (OWNER) — request a redemption (≥ minimum; one open request per account)
- `GET /workers/me/rewards/redemptions` · `GET /orgs/me/rewards/redemptions` — request status/history
- `GET /admin/rewards/redemptions` — admin queue (who, how much, when) · `PATCH /admin/rewards/redemptions/:id` — mark SENT (sent date, optional Tango ref) or CANCELLED
- `GET /admin/rewards/policy` · `PUT /admin/rewards/policy` · `POST /admin/rewards/adjust` (super admin)
- Earn and reversal are driven by `POST /webhooks/stripe` (M4), not by a rewards endpoint. No gift-card catalog or provider webhook at launch.

**Messaging / Payments / Reviews / Disputes** (M4) — as M1, re-scoped to Profile/Org.
**Super admin** — `GET /admin/users`, `PATCH /admin/users/:id`, `GET /admin/orgs`, credential queue `GET/PATCH /admin/credentials`, chains, reward policy, `GET /admin/reports`.

## 7. Rewards system (design; build in M3b)

Governed by **[ADR-015](DECISIONS.md)** (supersedes the Blackhawk design in ADR-011). Client spec: `client-docs/shift-starter-shift-rewards-developer-one-pager.pdf`.

**Earn.** One guarded service, `grantShiftRewards(bookingId)`, runs in a single DB transaction and grants only when the booking is **COMPLETED**, its CHARGE `Payment` is **SUCCEEDED**, and that was confirmed by the **signed Stripe webhook**. It is called from the Stripe webhook (primary trigger) and on the COMPLETED transition (so event order does not matter). It posts worker `EARN` (500), worker `BOOST` (`Booking.rewardBoostCents`, if > 0) and owner `EARN` (1000, to the Organization's account), each idempotent on `(accountId, bookingId, type)`. Posted, cancelled, unfilled and no-show shifts never earn. Stripe lands in M4, so M3b tests the guard with simulated webhook events.

**Boost.** Set by the owner when posting (`Shift.rewardBoostCents`), charged to the owner with the shift, snapshotted onto the booking at acceptance, and shown to workers as the total reward before they apply.

**Redeem (pull-only, manual).** The holder requests a redemption once the available balance reaches the minimum ($50 worker / $100 owner) → `RewardRedemption{ REQUESTED }` (amount held; one open request per account) → the SUPER_ADMIN fulfils it by hand in the Tango portal → marks it **SENT** with the sent date (and optional Tango reference) → a `REDEEM` line is posted and the balance drops → the requester is notified. Fulfilment sits behind a `RedemptionFulfiller` interface so the Tango API can replace the manual step later.

**Clawback.** On a Stripe refund/dispute for the booking's charge, or a super-admin dispute resolution, each reward line of that booking gets a `REVERSAL` line (linked via `reversesTransactionId`) and the holder is notified. History is never edited.

**Limits.** No balance cap and **no expiry** — do not build expiry.

**Admin.** Super admin sets the policy amounts/minimums, works the redemption queue, and can post `ADJUST` entries (with note).

**Prerequisites (client-provided):** Tango Card portal access for the admin (launch); Tango API credentials only when the API swap-in is scheduled; Stripe test keys for the end-to-end earn rule (M4).

## 7a. Shifts → applications → change requests → bookings (design; build in M3a)

Governed by **[ADR-017](DECISIONS.md)**; open questions (TTL, boost effect, worker declining an owner change) are listed there.

**Assignable.** A shift can be applied to, negotiated or assigned only while `status = OPEN` **and** `startAt > now()` (DB clock). The API refuses otherwise; the UI hides Assign/Review on the same predicate ("Expired"). Never assign onto an expired or cancelled shift.

**Pre-assignment (`WORKER_TO_OWNER`).** Worker applies at posted terms, or applies/later requests changes (≥ 1 field differing from the baseline). Several applicants may each have one OPEN request on the same shift. Owner/manager per applicant: **Assign** (no OPEN request) or **Review** (OPEN request) → Accept / Counter offer / Decline. A counter is a new proposal the worker accepts or declines. Decline leaves the application PENDING at posted terms.

**Assign transaction (one service, one DB transaction — plain Assign and every Accept use it).** Lock shift row → re-check assignable, no booking, request still OPEN and unexpired → request + application ACCEPTED → create `Booking` with the agreed-terms snapshot (+ `rewardBoostCents`) → shift FILLED → **all other OPEN requests on the shift VOIDED and all other PENDING applications VOIDED** → `ShiftEvent` rows → in-app `Notification` for the assigned worker and every voided worker. All or nothing; email/push after commit (M4).

**Post-assignment (`OWNER_TO_WORKER`).** Owner/manager proposes changes on a CONFIRMED booking before the shift starts; nothing changes until the worker accepts, which updates the booking snapshot in one transaction. Editing the `Shift` after assignment never changes the booking.

**Expiry.** Each request has `expiresAt`, capped at shift start; enforced lazily on read and inside accept/counter.

**Downstream.** Payments (M4) compute from the booking snapshot (hours × agreed rate + reimbursements + boost); the reward guard (§7) reads `Booking.rewardBoostCents`. Every step writes a `ShiftEvent`; shift detail shows the timeline.

## 8. Pharmacy-chain branding & clean UX

- **Branding.** `PharmacyChain` is a platform-curated catalog (super admin adds major Canadian chains + logos; Bobby will supply them). Organizations/locations reference a chain; independents leave it null. Shift listings render the chain name + logo so a worker instantly recognises the brand. Logos live in Supabase Storage (or a public brand-assets path).
- **Clean-UX guideline (M3).** Direct response to Bobby's competitor critique ("the screen is very cluttered"). Shift listings must be scannable: one card per shift, chain logo + pharmacy name, role, date/time, rate, distance — nothing else above the fold; progressive disclosure for detail; generous whitespace; mobile-first. Follow [BRAND.md](BRAND.md) (navy headings, `brand-blue` primary, azure accents for large elements only). "Get your shift started" — fast, uncluttered, recognisable.

## 9. File storage (Supabase Storage)

Credential documents live in a **private** Supabase Storage bucket (`credentials`). The existing `StorageProvider` interface (`server/src/lib/storage/types.ts`) is retained; the local-disk impl is swapped for a **Supabase Storage** impl (service-role writes server-side; downloads via authenticated endpoint or short-lived signed URLs). Files are never public. Chain/brand logos may use a separate public `brand-assets` bucket.

## 10. UX — screens & primary flows

### Screen inventory (updated)
- **Public:** landing, login, register (intent picker: "I'm a worker" vs "I run a pharmacy"), shift browse preview (brand-forward, clean).
- **Worker:** dashboard, profile (profession/role), availability, credentials, shift search + detail (total reward incl. boost), my applications, my bookings, **rewards (balance, history, request redemption)**, messages, reviews.
- **Organization (owner/manager):** dashboard, org profile + chain selection, members/staff, locations, shift create/manage (owner: **reward boost**), applications review (**Assign / Review change request: accept, counter, decline**; shift history timeline), bookings (**request change on an assigned shift**), messages, payments, **owner rewards (balance, history, request redemption — OWNER only)**.
- **Super admin:** dashboard, users, organizations, credential verification queue, **pharmacy-chain catalog**, **reward policy & adjustments**, **redemption queue (Tango, manual)**, disputes, reports/analytics.

### Primary flows
1. **Worker:** sign up → build profile (role) → upload credentials → search shifts (clean, brand-forward) → apply (optionally request changes to rate/time/on-site/reimbursements — ADR-017) → owner accepts / counters / declines → assigned → booking (agreed terms snapshotted) → complete → owner billed via Stripe → **earn reward** → request redemption (≥ $50) → admin sends Tango gift card → review.
2. **Pharmacy org:** owner signs up → org created + chain selected → add location(s) → create shift → review applications and change requests (Assign / Review: accept, counter, decline; other applicants auto-voided on assign) → booking → optionally request a change on the assigned shift (worker must accept) → message worker → pay → review. Owner invites managers.
3. **Credential verification:** worker uploads → PENDING → super admin reviews → APPROVED/REJECTED → worker notified.
4. **Super admin:** manage tenants/users, curate chain catalog, set reward policy, resolve disputes, view cross-tenant analytics.

## 11. Deployment (plan)

- **Supabase project** per environment (staging + production): managed Postgres, Auth, Storage. Client-provided/owned.
- Server: Node service (hosting provider chosen in M5) connecting via Supabase pooled + direct connection strings; holds Supabase service-role key and Stripe secrets (Tango API secrets later, ADR-015) (env only, never committed).
- Web clients: two static Vite builds (`client/org/dist` → `app.`, `client/super-admin/dist` → `admin.`); each holds only the Supabase URL + anon key + API base URL. Hosting per ADR-014 (VPS + pm2 + nginx + certbot); `CLIENT_ORIGIN` lists both web origins.
- RLS policies applied via migration to each environment. Secrets via environment variables only.
- Third-party costs (Supabase, Stripe fees, Tango Card gift-card funding/fees, email/push, hosting) are the client's per the quotation.

## 12. Out of scope (now)
- Native mobile app **features** — `mobile/` is scaffolded (ADR-016: Expo SDK 58 + Expo Router, route groups `(auth)` / `(employer)` / `(worker)`, Supabase auth wired) but screens are navigation shells only; shift CRUD, applicant lists and push notifications are not built. Same single API.
- Staffing **agencies** as tenants (model reserves `OrganizationType.AGENCY`; not built — open decision).
- Ongoing maintenance/hosting management (separate engagement).

## 13. Commercial note
Supabase adoption, the multi-tenant SaaS model, the rewards system (incl. gift-card redemption — Tango Card per ADR-015, originally Blackhawk), and pharmacy-chain branding are **expansions beyond the original $2,200 / 5-milestone quotation**. Flagged for the user as a commercial matter (not an engineering decision). See MILESTONES.md.
