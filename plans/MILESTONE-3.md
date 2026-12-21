# Plan — M3: Marketplace Core Loop, Rewards & Branding

Status: **APPROVED by Zia 2026-12-03** (see §8 decisions). Mobile scope confirmed as worker-only (Phase C, Q-Z4); email-confirm approach confirmed (Q-Z5). Conforms to docs/ARCHITECTURE.md (§3 layout, §5 data model, §6 API, §7 rewards, §7a negotiation, §8 branding) and DECISIONS.md ADR-014..ADR-017. Branch: `M3` (already rebased onto `restructure/monorepo-3-apps`; carries the 4-app code and ADR-013..017). Do **not** re-branch from `main`.

## 1. Goal and scope
Ship the marketplace loop (post shift → search → apply / negotiate → assign → booking → complete) with the ADR-017 change-request mechanic, then the ADR-015 rewards ledger and brand-forward listings. Split into **M3a** (core loop), **Phase C** (worker-only mobile app on the same API, after M3a) and **M3b** (rewards + branding polish). Each has its own QA pass and its own commit set on `M3`.

**In scope:** Phase 0 housekeeping (CORS, run docs, email-confirmation UX, readable validation errors); shifts, search, radius, availability + matching; applications; **shift change requests / bidirectional terms negotiation (ADR-017 — new scope vs. the old "rate negotiation field")**; bookings; shift audit timeline; in-app notifications for loop events; rewards ledger, earn guard (simulated Stripe), boosts, redemption queue (manual Tango), reversals, policy admin; chain-logo listings; **worker-only mobile app (Phase C, Q-Z4 option (a))**: login/auth, shift search, apply to a shift (including ADR-017 requested changes), my applications, my shifts/bookings. It uses the same API as the web client.
**Out of scope:** live Stripe charges/payouts/webhook wiring (M4); email/push fan-out (M4 — in-app `Notification` rows only now); **mobile push notifications** (need an Expo dev build + EAS; M4); messaging, reviews (M4); disputes UI (M5 — reversal service is callable but no dispute flow); Tango API integration (fulfiller interface only); reward promotions / expiry / partial-redemption policy (pending Bobby); **employer/owner mobile screens: the `mobile/app/(employer)` route group stays unbuilt in M3**, and so does full web parity on mobile (worker rewards, availability, credentials upload and profile editing stay web-only in M3).
**Already done — not re-planned:** super admin portal split (ADR-014/016). `client/super-admin` holds AdminDashboard, Users, Orgs, CredentialQueue, Chains under `/admin/*` behind a SUPER_ADMIN guard; `client/org` has no admin feature dir. M3 only adds new admin screens (reward policy, redemption queue) to `client/super-admin`.

## 2. Schema change vs. UI work — at a glance
| Phase | Schema / migration | Server | Web UI | Mobile |
|---|---|---|---|---|
| 0 Housekeeping | none | CORS list, blank-string normalisation | confirm-email screens, field-mapped errors | — |
| A1 Shifts + search | **M3a migration** (one) | shifts CRUD, search, radius | org shift mgmt, worker search | — |
| A2 Apply + negotiate + assign | (same M3a migration) | applications, change requests, assign txn, events, notifications | applicant list Assign/Review, negotiation modals, timeline | — |
| A3 Bookings | (same M3a migration) | booking lifecycle, owner→worker requests | my bookings / org bookings | — |
| **C Mobile (worker-only)** | **none** | **none — no mobile-only endpoints** (reuses A1–A3 API) | — | auth wiring, search + filters, detail, apply (+ requested changes), my applications, my shifts/bookings, accept/decline owner changes |
| B1 Rewards ledger | **M3b migration** (one, includes destructive bits — §5.2) | ledger, guard, simulated webhook, redemption queue, reversals | worker/owner rewards, admin queue + policy | — (rewards not on mobile in M3) |
| B2 Branding polish | none expected | chain logo in responses | listing/detail polish | chain logo comes free via the same API fields |

Rule: each migration is authored by the database-specialist, reviewed, and applied to **local/staging only** after approval. No migration touches production.

## 3. Build order
### Phase 0 — Housekeeping (first; no schema)
1. **Multi-origin CORS — NOT actually done yet.** `server/src/config/env.ts` still declares `CLIENT_ORIGIN: z.string().url()` (single origin) and `app.ts` passes it straight to `cors()`. Change: parse a comma-separated list (each validated as a URL, trimmed), pass an origin allow-list function; default `http://localhost:5173,http://localhost:5174`. Update `.env.example` only (never `.env`).
2. **Run docs for 4 apps.** README + DEVELOPMENT: `install:all` order (shared before org/super-admin; mobile `--legacy-peer-deps`), `dev:server` / `dev:org` (:5173) / `dev:admin` (:5174) / `dev:mobile`, per-app env vars, `CLIENT_ORIGIN` list. DEVELOPMENT.md §env is stale (still lists `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`) — replace with the Supabase set.
3. **Email-confirmation UX** (MILESTONES M3 item, QA M2 BUG-7): post-sign-up "Confirm your email" screen (address shown, **Resend** with cooldown via `supabase.auth.resend`, "wrong email? start over"); login with unconfirmed email → friendly message + Resend instead of raw `email_not_confirmed`; confirmation link lands signed-in on onboarding/dashboard with sign-up intent preserved (`emailRedirectTo` per env + intent in `user_metadata`, consumed by `/auth/bootstrap`). Lives in `client/shared/src/features/auth` (both web apps) — super-admin variant has no sign-up, so only the login-side message applies there. **Manual step for Zia:** re-enable "Confirm email" in Supabase and set Site URL / Redirect URLs per environment (dashboard config, not code).
4. **Readable validation errors.** Client: `lib/api` error type exposes `details[]`; shared form helper maps `details[].path` → `react-hook-form` `setError`, unmatched paths listed in plain words. Server: a shared Zod preprocess (`emptyToUndefined`) applied to optional string fields so `""` is treated as absent; also make `"Validation failed"` carry a first-issue summary.

### Phase A1 — M3a migration + shifts + search
5. **M3a migration** (database-specialist; additive except §5.1 item 5): Shift negotiable-term columns + `rewardBoostCents`; `ShiftChangeRequest`; `ShiftEvent`; Booking agreed-terms snapshot + `rewardBoostCents`; `ApplicationStatus.VOIDED`; enums; raw-SQL CHECKs + partial unique indexes; RLS policies for the two new tables (same pattern as `Application`). `rewardBoostCents` lands here (not M3b) because the booking snapshot is written at assign time in M3a.
6. **Shifts (org):** `POST/PUT/DELETE /orgs/me/shifts(/:id)`, DRAFT→OPEN publish, cancel (voids OPEN requests + PENDING applications, notifies). Editing negotiable terms of an OPEN shift voids its OPEN pre-assignment requests (stale baseline). Validation: `endAt > startAt`, rate > 0, cents ≥ 0, location belongs to caller's org, `startAt` in the future. Boost field: OWNER only (MANAGER cannot set it — RBAC matrix).
7. **Search:** `GET /shifts` — filters role, date range, min rate, city, chain; **radius** from the worker's profile lat/lng (Haversine in SQL with a bounding-box prefilter; no PostGIS) — see open decision Q-D3 on where coordinates come from. Only assignable shifts (`OPEN` and `startAt > now()`). Responses include chain name + logo (location override → org chain → none) and **total reward** (base + boost). `GET /shifts/:id`.
8. **Availability + role-based matching:** `GET/POST/DELETE /workers/me/availability`; search default filters to the worker's `workerRole`; optional "fits my availability" filter; org-side "matching workers" count/list per shift (role + availability overlap, read-only — no auto-invites).

### Phase A2 — Applications, change requests, assign (the core of M3a)
9. **Applications:** `POST /shifts/:id/applications` (optional deltas → also opens a `WORKER_TO_OWNER` request, same txn); `GET /workers/me/applications`; `GET /orgs/me/shifts/:id/applications` (flags OPEN request → Review vs Assign); `PATCH /applications/:id` assign / reject / withdraw. Plain assign refused while an OPEN request exists.
10. **Change requests** per ARCHITECTURE §6/§7a: create (≥ 1 changed field, none equal to baseline, `baselineTerms` frozen, `expiresAt` = shift `startAt` until TTL decided), list, get (baseline vs proposed + chain), `PATCH {ACCEPT|DECLINE|WITHDRAW}`, `POST /:id/counter`. One OPEN per application / per booking (partial unique index); **many applicants may each hold one OPEN on the same shift.** Counter rounds: unlimited behind one service constant until Bobby answers.
11. **`assignApplicant(shiftId, applicationId, acceptedRequestId?)` — the single assign service, one DB transaction.** `SELECT … FOR UPDATE` on the shift → re-check assignable + no booking + request OPEN and unexpired (conditional `updateMany … WHERE status='OPEN'` must hit exactly 1) → request + application ACCEPTED → Booking with term snapshot (+ boost) → shift FILLED → **every other OPEN change request on the shift → VOIDED, every other PENDING application → VOIDED** → `ShiftEvent` rows → in-app `Notification` for the assigned worker **and each voided worker** → commit. Plain Assign, Accept, and accept-of-counter all call it. Prisma: `$transaction` interactive + `$queryRaw` for the row lock. `Booking.shiftId @unique` stays as the backstop.
12. **ShiftEvent writer** used by every mutation above; `GET /orgs/me/shifts/:id/events`.
13. **Notifications (in-app only):** `GET /notifications`, `PATCH /notifications/:id/read`; bell + list in `client/org`.

### Phase A3 — Bookings
14. `GET /bookings` (scoped), `GET /bookings/:id`, `PATCH /bookings/:id` check-in / complete / cancel (org or worker per RBAC); completion calls the reward guard hook (no-op until M3b). `OWNER_TO_WORKER` change requests on CONFIRMED, not-started bookings; accept updates the snapshot; **decline leaves the booking unchanged and notifies the owner** (ADR-017's non-destructive default, pending Bobby).
15. **M3a web UI (`client/org`):** org — shift list/create/edit (boost for OWNER), applicant list with green Assign / blue Review, review modal (original vs requested, Accept / Counter / Decline), shift history timeline, bookings + "request change"; worker — search + filters + radius, clean shift cards (chain logo, role, date/time, rate, distance, total reward), shift detail, apply (+ optional "request changes" with Submit disabled until a field differs), my applications (with request status, accept/decline counters), my bookings (accept/decline owner changes), availability. UI hides Assign/Review when not assignable (cosmetic; API is the guard).
16. **M3a QA gate** → bug loop → commit on `M3`.

### Phase C — Mobile (worker-only) (after A3 + the M3a QA gate; no schema)
**Why here:** the app uses the same API as the web client, so every endpoint it calls must exist and have passed QA first (A1–A3, item 16). Phase C touches only `mobile/` and root `package.json`, so it can overlap with B1 if needed: separate ports, only the orchestrator commits. It has its own QA pass and its own commit set on `M3`. (Items are numbered 24–34 so the existing B1/B2 item numbers 17–23 stay valid.) **No mobile-only endpoints and no server changes.** If the app needs something the API doesn't return, stop and raise it as an A-phase bug. Don't add a mobile route. Build with the `mobile-developer` agent, and follow `mobile/AGENTS.md`: check the Expo SDK 58 versioned docs before using any Expo or RN API, and run `npx expo install` (never plain `npm add`), which still needs §7 approval.

**Scaffold facts (read before building):**
- Routes live in `mobile/app/` (`(auth)`, `(worker)`, `(employer)`). `mobile/AGENTS.md` says `src/app/`, but the scaffold uses `app/`. Keep `app/` and don't move routes in M3.
- The **`(employer)` route group exists but stays unbuilt in M3.** Leave its placeholder screens as they are, and stop any user from reaching it (C1).
- `src/contexts/AuthContext.tsx` does not match the server yet. It sends **`GET /auth/bootstrap`**, but that route is `POST` only and provisions identity. It also reads `data.role`, but the server returns `capabilities.{isWorker,isOrgOwner,isOrgManager,isSuperAdmin,provisioned}`. So `role` is always `null`, and every user is routed to `(worker)` by accident.
- There is no API client, no lint script and no typecheck script. `mobile/` installs with **`--legacy-peer-deps`**.

24. **C1 — Auth wiring through the existing `AuthContext`** (fix it; don't replace it). On session, call `GET /auth/me` and keep `capabilities` instead of a made-up `role`. Login uses the existing Supabase `signInWithPassword` with AsyncStorage persistence. **Worker-only sign-up:** `(auth)/register` → Supabase `signUp` → `POST /auth/bootstrap` with `intent: "worker"` + `workerRole`. Forgot-password → `supabase.auth.resetPasswordForEmail`. Unconfirmed-email login shows the same friendly message and Resend as the web (Phase 0 item 3), so it works as soon as Zia turns on Confirm email (Q-Z5). The confirmation link opens the web app; a mobile deep link is not in M3. **Gate in `app/index.tsx`:** worker → `(worker)`. Org owner, manager or super admin → a "Pharmacy accounts use the web app at shiftstarter.ca" screen with Sign out, **never `(employer)`**. Unprovisioned → finish worker sign-up.
25. **C2 — Small API client** (`mobile/src/lib/api.ts`): `EXPO_PUBLIC_API_URL` base, a fresh Supabase access token on each call, and the same `{ error, details[] }` error shape the web uses, shown in plain words. `client/shared` is React-DOM code and is **not** imported. Response types are written by hand to match the A-phase contracts.
26. **C3 — Shift search + filters** (`(worker)/shifts`): `GET /shifts` with role (defaults to the worker's `workerRole`), date range (preset chips plus a simple from/to input, no native date-picker dependency unless approved), min rate, city, chain, radius (from the worker's profile FSA coordinates on the server, **no `expo-location`**), and "fits my availability". Cards show chain logo, role, date/time, rate, distance and total reward. Pull-to-refresh, empty and error states, and paging if the API pages.
27. **C4 — Shift detail** (stack screen from search): `GET /shifts/:id`, with all negotiable terms shown.
28. **C5 — Apply, including ADR-017 requested changes:** `POST /shifts/:id/applications` at posted terms, or with the optional change-request fields (rate, start/end, assistant on site, technician on site, commute and accommodation reimbursement). Submit stays disabled until a field differs from the baseline, matching the web rule. The API is still the guard. Mobile is not a second-class client: anything a worker can request on the web, they can request here.
29. **C6 — My applications** (`(worker)/my-shifts`, "Applications" segment): `GET /workers/me/applications`, showing status (PENDING / ACCEPTED / REJECTED / WITHDRAWN / VOIDED) and the request state (OPEN, countered, accepted, declined, voided). The worker can accept or decline an owner counter, and withdraw an application or request, using the same `PATCH` change-request and application endpoints as the web.
30. **C7 — My shifts / bookings** (same screen, "Booked" segment): `GET /bookings` (worker-scoped) and `GET /bookings/:id`, showing the agreed-terms snapshot and status.
31. **C8 — Accept or decline an owner-initiated change request** on a CONFIRMED booking: show baseline vs. proposed, then `PATCH` with ACCEPT or DECLINE. On accept, the booking snapshot updates. On decline, the booking stays unchanged and the owner is notified (that part is server-side, from A3).
32. **C9 — Alerts tab (read-only, in-app):** `GET /notifications` + `PATCH /notifications/:id/read`. The app reads the same `Notification` rows as the web. There are no push notifications: those need an Expo dev build + EAS setup and belong to M4. Credentials and Profile tabs stay as they are, or link to the web.
33. **C10 — Checks:** add `"typecheck": "tsc --noEmit"` to `mobile/package.json` and append `npm --prefix mobile run typecheck` to the root `typecheck` script. Mobile has **no lint script**, so it is not added to root `lint`. Adding `expo lint` would add ESLint dependencies, which need approval and are not planned. Root `build` stays as it is, because there is no EAS build in M3.
34. **Phase C QA gate** (manual, §10) → bug loop → commit on `M3`.

### Phase B1 — Rewards (M3b)
17. **M3b migration** (database-specialist; contains destructive steps — §5.2, needs explicit go-ahead): reward schema per ADR-015.
18. **Ledger services:** `postLedgerLine` (updates cached `balanceCents` in the same txn); `grantShiftRewards(bookingId)` — one txn, re-checks COMPLETED + CHARGE `Payment` SUCCEEDED + webhook-confirmed flag; posts worker EARN 500, worker BOOST (snapshot, if > 0), owner EARN 1000 to the **Organization** account; idempotent on `(accountId, bookingId, type)`. Called on COMPLETED and from the payment-settled handler.
19. **Simulated Stripe settlement:** a `handlePaymentSettled(paymentId)` service invoked by a **dev/test-only** route or script that writes a SUCCEEDED CHARGE `Payment` marked webhook-confirmed. Not reachable in production (guarded by `NODE_ENV` + SUPER_ADMIN). M4 replaces the trigger with the signed `POST /webhooks/stripe`. Same for refund/dispute → `reverseBookingRewards(bookingId, reason)`.
20. **Redemption queue:** request endpoints (worker; org OWNER only), ≥ minimum, one open per account, available = balance − open; `RedemptionFulfiller` interface with `ManualTangoFulfiller`; admin `GET/PATCH /admin/rewards/redemptions` (mark SENT with date + optional Tango ref → REDEEM line in same txn + notify; or CANCELLED with reason). Policy `GET/PUT /admin/rewards/policy`; `POST /admin/rewards/adjust` (ADJUST + note).
21. **M3b web UI:** worker + owner rewards pages (balance, available, history with shift/date/base+boost/reversals, request redemption); `client/super-admin` reward policy page + redemption queue page.

### Phase B2 — Branding polish
22. Finish chain-branding surfaces: logo on cards/detail/booking, fallback monogram for independents, 375px layout pass per ARCHITECTURE §8 clean-UX guideline.
23. **M3b QA gate** → bug loop → commit on `M3`.

## 4. Server structure additions (`server/src/modules/`)
```
shifts/          org CRUD + search + matching (radius helper in lib/geo.ts)
applications/    apply / reject / withdraw
changeRequests/  create / respond / counter / list
assign/          assignApplicant (single txn) — imported by applications + changeRequests
bookings/        lifecycle + owner→worker requests
shiftEvents/     writer + timeline read
notifications/   in-app list / mark read; createNotification helper (txn-aware)
availability/    worker availability
rewards/         ledger, grantShiftRewards, reverseBookingRewards, redemptions, fulfillers/manual.ts
admin/           + rewards policy, redemption queue, adjust
dev/             simulated payment settlement (non-production only)
lib/             env CLIENT_ORIGIN list parser, zod emptyToUndefined, geo.ts
```

## 5. Database changes (proposed — not applied; database-specialist implements after approval)
### 5.1 M3a migration (ADR-017 + boost)
1. `Shift` + `assistantOnSite Bool @default(false)`, `technicianOnSite Bool @default(false)`, `commuteReimbursementCents Int @default(0)`, `accommodationReimbursementCents Int @default(0)`, `rewardBoostCents Int @default(0)`.
2. `ShiftChangeRequest` (fields per ADR-017) + enums `ChangeRequestDirection`, `ChangeRequestParty`, `ChangeRequestStatus`. Raw SQL: CHECK exactly-one-of `applicationId`/`bookingId` matching `direction`; CHECK ≥ 1 `proposed*` non-null; partial unique `(applicationId) WHERE status='OPEN'` and `(bookingId) WHERE status='OPEN'`; `parentRequestId @unique`.
3. `ShiftEvent` (append-only) + enums `ShiftEventType`, `ActorKind`; index `(shiftId, createdAt)`.
4. `Booking` + `agreedHourlyRate`, `agreedStartAt`, `agreedEndAt`, `assistantOnSite`, `technicianOnSite`, `commuteReimbursementCents`, `accommodationReimbursementCents`, `rewardBoostCents`. NOT NULL — safe only because no Booking rows exist yet (verify before applying).
5. `ApplicationStatus` + `VOIDED`. **Drop `Application.proposedRate`** — destructive; ADR-017 says ask first after confirming no row holds a value (Q-Z3).
6. RLS SQL for `ShiftChangeRequest` + `ShiftEvent` in `server/supabase/policies/`, applied in the migration.

### 5.2 M3b migration (ADR-015) — contains destructive/reshaping steps
- `RewardAccount`: + `holderType`, `organizationId? @unique`; `workerId` becomes optional; CHECK exactly one set.
- `RewardTransactionType` + `BOOST`, `REVERSAL`. `RewardTransaction`: drop `bookingId @unique` → `@@unique([accountId, bookingId, type])`; + `reversesTransactionId? @unique`, `reason?`. `Booking.rewardTransaction` 1:1 relation → 1:many (`rewardTransactions`).
- `RewardRedemption` reshaped to the admin queue (`requestedById`, `processedById?`, `sentAt?`, `externalRef?`, `adminNote?`, `cancelReason?`); **`RewardRedemptionStatus` replaced** (`REQUESTED | SENT | CANCELLED` — drops PENDING/FULFILLED/FAILED); **`RewardProvider` `BLACKHAWK` → `TANGO_MANUAL` + `TANGO_API`**; drop Blackhawk-only columns (`giftCardBrand`, `externalOrderId`, `externalCardRef`, `failureReason`, `fulfilledAt`). Partial unique: one `REQUESTED` per account.
- `RewardPolicy`: + `workerEarnCents 500`, `ownerEarnCents 1000`, `workerMinRedeemCents 5000`, `ownerMinRedeemCents 10000`; **drop `organizationId` and `earnAmountCents`** (per-org override dropped by ADR-015); seed update.
- Enum value removals and column drops are destructive. Expected to be empty tables (no reward logic has ever run) — **verify row counts, then ask before applying.**

## 6. Client changes
- `client/shared/src`: auth confirm-email + resend, unconfirmed-login message, API error `details`, form-error mapper, `emptyToUndefined` mirror if needed.
- `client/org/src/features`: `shifts/` (org), `search/` (worker), `applications/`, `changeRequests/` (modals, shared terms-diff component), `bookings/`, `notifications/`, `availability/`, `rewards/` (worker + owner).
- `client/super-admin/src/features`: `rewards/` (policy, redemption queue).
- `mobile/` (Phase C, **worker-only**; `(employer)` untouched):
  - `src/contexts/AuthContext.tsx`: fix the bootstrap call (`GET /auth/me`, capabilities instead of `role`), add worker sign-up via `POST /auth/bootstrap` with `intent: "worker"`, forgot-password, and the unconfirmed-email message + Resend.
  - `src/lib/api.ts`: new typed fetch client (token, base URL, error `details`).
  - `app/index.tsx`: worker → `(worker)`; org/admin accounts → "use the web app" screen, never `(employer)`.
  - `app/(auth)/register.tsx`, `forgot-password.tsx`: worker-only sign-up and reset.
  - `app/(worker)/shifts.tsx` + a new shift-detail stack screen: search, filters, cards, detail, and apply with optional requested changes.
  - `app/(worker)/my-shifts.tsx`: Applications segment (status, request state, accept/decline counter, withdraw) and Booked segment (bookings, agreed terms, accept/decline owner change request).
  - `app/(worker)/alerts.tsx`: in-app notifications list + mark read (no push).
  - `package.json`: `typecheck` script; root `package.json` `typecheck` chain now includes mobile.
  - Not changed: `(employer)/*`, `(worker)/credentials.tsx`, `(worker)/profile.tsx` (placeholder or web link), `app.json` native config (no plugins, no EAS).

## 7. New dependencies (approve before build)
- **Server test runner** (`vitest` recommended, dev-only) — there is no `test` script today. Needed to prove the concurrency rule (N parallel accepts → exactly 1 booking, N−1 VOIDED + notified) and the reward guard/idempotency. QA via Playwright alone cannot exercise a race reliably. See Q-D2.
- No runtime dependencies planned. Geocoding would add one only if Q-D3 picks a provider.
- **Mobile (Phase C):** no new dependencies planned. The scaffold already has `expo-router`, `@supabase/supabase-js`, AsyncStorage and the URL polyfill. If a native date picker or anything else turns out to be needed, get approval first, then add it with `npx expo install`. It must be a module bundled in Expo Go, or it would force a dev build. Do not add `expo-notifications` or `expo-location` in M3.

## 8. Decisions & open questions

### DECIDED by Zia (2026-12-03) — plan approved with these answers
- **Q-Z1 → (a)** Pin `Shift.slots` to 1 / drop it and hide in the UI. Multi-slot = post N shifts. `Booking.shiftId @unique` stays.
- **Q-Z3 → approved**, conditional on a row-count check first: drop `Application.proposedRate` (M3a) and the reward enum/column drops (M3b) only after verifying the affected tables/columns hold no data. Report counts before applying.
- **Q-Z2 → absorb for now.** No re-quote raised with the client at this time; ADR-017 is built inside the existing M3 amount. The dated commercial note in MILESTONES.md stands as the record that this is added scope.
- **Q-D1 → M3b stays inside M3** (two QA gates on the single `M3` branch, not promoted to its own milestone).
- **Q-D3 → (b)** Canadian postal-code (FSA) centroid table, no external geocoding provider, for M3.
- **Q-D2 → yes, plus Playwright.** Add `vitest` (dev-only) for server service tests AND cover the same behaviour in the Playwright QA pass — automated race test is not a substitute for the UI pass, both are required.
- **Q-Z4 → mobile IS in scope for M3, worker-only (option (a)).** Scope: login/auth (including worker sign-up), shift search, applying to a shift (including ADR-017 requested changes), my applications, and my shifts/bookings (including accepting or declining an owner-initiated change request). **Not** employer/owner features: the `(employer)` route group stays unbuilt. **Not** full web parity. Built as Phase C (§3) after A3, with no schema work and no mobile-only endpoints. Push notifications are excluded (they need an Expo dev build + EAS, and notifications are M4). Mobile `typecheck` joins the root chain; there is no lint script.
- **Q-Z5 → resolved.** Keep Supabase "Confirm email" **disabled** for now. Build the confirm-email UX (web Phase 0 item 3, and the mobile login message in C1) so it works the moment Zia turns the setting on and sets Site/Redirect URLs. **Phase 0 acceptance does not depend on the dashboard change.** With the setting off, QA checks the flow by confirming that sign-up still works, and that the unconfirmed-email branch handles the `email_not_confirmed` error. The live email round-trip is checked after Zia turns the setting on. **No Resend-SMTP workaround.**
- **Q-D4 → unchanged recommendation** (simulated settlement route, non-production only).

### Needs Zia
- **Q-Z1 — `Shift.slots` is meaningless today.** It defaults to 1, but `Booking.shiftId @unique` allows one booking per shift, and the assign txn fills the shift on first assign. Options: (a) **drop `slots` / pin it to 1 and hide it in the UI** (recommended for M3; multi-slot = post N shifts); (b) honour `slots > 1` — remove `Booking.shiftId @unique`, fill when bookings = slots, void-others only on the last slot (more schema + concurrency work, more scope). Not resolved by this plan.
- **Q-Z2 — ADR-017 scope/commercial impact** (bidirectional negotiation is added scope vs. "rate negotiation field" in the $550 M3). Also whether M3b should be promoted to its own milestone if M3 overflows.
- **Q-Z3 — Destructive migration steps:** drop `Application.proposedRate` (M3a); reward enum/column drops (M3b). Approve after row-count check?
- ~~Q-Z4~~ — resolved above (worker-only mobile, Phase C; mobile `typecheck` joins the root chain, root `lint` and `build` still exclude mobile).
- **Q-Z5 follow-up (not blocking):** whenever Zia chooses, re-enable "Confirm email" and set Site/Redirect URLs per env in the Supabase dashboard (manual; Zia/Bobby account owner). Not a gate for Phase 0.
### Needs a technical decision (recommendation given)
- **Q-D1 — M3a/M3b split** as two QA gates on one `M3` branch (recommended) vs. two branches.
- **Q-D2 — Add `vitest`** (dev-only) for server service tests (recommended).
- **Q-D3 — Radius search coordinates:** where lat/lng come from. (a) owner/worker enter address, geocoded by a provider (Mapbox/Google — new external account + key, client-paid); (b) Canadian postal-code (FSA) centroid table, no external service (recommended for M3 — approximate, offline); (c) browser geolocation for the worker origin only. Haversine SQL either way; no PostGIS.
- **Q-D4 — Simulated settlement route** exists only outside production (recommended) vs. script-only.
### Needs Bobby (do not build policy until answered — schema fits either answer)
- ADR-017: counter-offer round cap; request TTL (and worker vs owner); does renegotiation change boost / displayed total reward; worker declining an owner change on an assigned shift (default: booking unchanged, owner notified).
- ADR-015: partial vs full redemption; promotions (none built); expiry (none built); confirm $10 owner reward goes to the Organization account and any OWNER may redeem.
### Prerequisites
- Tango Card portal access for the admin (M3b fulfilment; no API keys). Stripe keys not needed until M4. Chain logos from Bobby (B2).

## 9. Acceptance criteria
**Phase 0**
- [ ] API accepts requests from both `:5173` and `:5174` origins and rejects an unlisted origin; `CLIENT_ORIGIN` parses a comma list.
- [ ] README/DEVELOPMENT run steps work from a clean clone for server + both web apps (+ mobile install).
- [ ] Confirm-email UX is built and works whichever way the Supabase setting is set. **With "Confirm email" disabled (current state, Q-Z5):** sign-up still works end-to-end, and the `email_not_confirmed` login branch shows the friendly message + Resend (checked by forcing that error). **After Zia enables it (not a Phase 0 gate):** sign-up → "Confirm your email" screen with the address + a working Resend with cooldown; clicking the link lands the user signed in on onboarding/dashboard, with the sign-up intent kept.
- [ ] A form with an invalid field shows the error on that field; a blank optional string is accepted as absent.

**M3a**
- [ ] Owner/manager creates, publishes, edits, cancels shifts at own locations only; cross-org access 403/404; only OWNER can set a boost.
- [ ] Worker search: role/date/rate/chain filters + radius work; cards show chain logo, role, date/time, rate, distance, total reward; expired/cancelled/filled shifts never appear.
- [ ] Worker applies at posted terms, or with requested changes; Submit disabled and API rejects when no field differs.
- [ ] **Four workers each hold an OPEN request on one shift; owner accepts one → exactly one booking with the agreed terms; the other three requests VOIDED, other PENDING applications VOIDED; each voided worker gets a notification** (verified by an automated parallel-accept test and in the UI).
- [ ] Counter offer → worker accepts → assigned on countered terms; Decline → application stays PENDING at posted terms; Withdraw works.
- [ ] Plain Assign refused while an OPEN request exists; Assign/Accept refused on an expired (start passed) or cancelled shift at the API.
- [ ] Owner requests a change on a CONFIRMED booking; nothing changes until the worker accepts; accept updates the booking snapshot; decline leaves it unchanged and notifies the owner. Editing the Shift afterwards does not change the booking.
- [ ] Shift detail shows a full timeline (actor, action, time) for every step above.
- [ ] Booking check-in / complete / cancel by the right roles.

**Phase C — Mobile (worker-only)**
- [ ] **Full loop on a phone, against the same API as the web:** a worker signs in on mobile → finds a shift (filters + radius) → opens detail → applies **with requested changes** → sees the request as OPEN in My applications → the owner accepts it (or counters, and the worker accepts the counter on mobile) on the web → the worker sees the application ACCEPTED and the **booking** with the agreed terms in My shifts.
- [ ] Applying at posted terms works. In "request changes" mode, Submit stays disabled until a field differs from the baseline, and the API's rejection message is shown in plain words.
- [ ] Owner-initiated change request on a CONFIRMED booking: the worker sees baseline vs. proposed on mobile. Accept updates the booking. Decline leaves it unchanged, and the owner gets the notification on the web.
- [ ] A worker whose OPEN request was voided by another applicant's assignment sees VOIDED on mobile, and the notification in Alerts.
- [ ] Worker sign-up on mobile creates a worker profile (`POST /auth/bootstrap`, intent `worker`). Forgot-password sends a reset. A pharmacy owner or manager signing in on mobile gets the "use the web app" screen and **cannot reach any `(employer)` route**.
- [ ] Network calls on mobile only use endpoints the web client already uses; there are no new server routes in Phase C.
- [ ] Runs on **both iOS and Android in Expo Go** (SDK 58; no native modules beyond what Expo Go bundles), on a real device or simulator/emulator, with no red-screen errors along the loop above.
- [ ] Root `typecheck` includes mobile (`tsc --noEmit`) and passes.

**M3b**
- [ ] COMPLETED booking alone earns nothing; COMPLETED + simulated webhook-confirmed SUCCEEDED charge → worker EARN 500 + BOOST (if any) + org EARN 1000; event order irrelevant; replays create no duplicates.
- [ ] Cancelled/no-show bookings never earn. Simulated refund → REVERSAL lines linked to originals + notification; balance may go negative.
- [ ] Worker requests redemption only at ≥ $50 available, owner (OWNER only, not MANAGER) at ≥ $100; one open request per account.
- [ ] Super admin marks SENT (date + optional ref) → REDEEM line, balance drops, requester notified; CANCELLED releases the hold.
- [ ] Super admin edits policy amounts/minimums and posts ADJUST with note.
- [ ] Listings/detail show chain logos (fallback for independents); 375px: no horizontal scroll, clean cards.

## 10. Testing strategy
Developer pre-handoff: root `lint`, `typecheck`, `build`. All three cover server + client/org + client/super-admin. **From Phase C on, `typecheck` also covers `mobile/` (`tsc --noEmit`).** Mobile has no lint script and no build step in M3, so `lint` and `build` still exclude it. Install mobile with `npm --prefix mobile install --legacy-peer-deps`. Also run `prisma validate`; migrations applied to the **local/staging** DB only; server service tests (if Q-D2 approved) for `assignApplicant` concurrency, change-request validation, reward guard/idempotency/reversal. QA via Playwright interactive (ADR-006) with multiple worker accounts in separate contexts; API checks with `curl`. Servers run with an explicit local env (no production `.env`), QA scripts refuse non-local hosts.

**Mobile QA (Phase C) is a manual pass. Playwright does not drive React Native.** Run `npx expo start` with an explicit env: `EXPO_PUBLIC_API_URL` set to the dev machine's **LAN IP** (on a phone, `localhost` means the phone), and `EXPO_PUBLIC_SUPABASE_URL`/`ANON_KEY` set to the dev project. Never read them from an `.env` that may point at production. Bind the local server to the LAN interface for the session. Then open the app in **Expo Go** on a real iPhone and a real Android device (or iOS Simulator + Android emulator), on a version that matches SDK 58. The tester walks the §9 Phase C checklist on both platforms. Owner-side steps (accept, counter, owner change request) are done in `client/org` via Playwright or by hand. Results and screenshots go to the QA report, with platform and device noted for each item. API-level checks of the same endpoints use `curl`, as for the web. The "refuse non-local hosts" rule allows private LAN ranges (10/8, 172.16/12, 192.168/16) for this pass only. Native `fetch` is not subject to CORS, so mobile needs no `CLIENT_ORIGIN` entry.

## 11. Risks & sequencing notes
- **Biggest correctness risk:** the assign transaction. A missed row lock or non-conditional update lets two accepts both create bookings or leave stale OPEN requests. Mitigation: one service, row lock, conditional update, `Booking.shiftId @unique` backstop, automated race test.
- **Tenant scoping:** Express bypasses RLS; every new query filters by caller org / worker. New RLS policies are defence-in-depth.
- **Prisma limits:** partial unique indexes and CHECK constraints are raw SQL in the migration and invisible to `schema.prisma` — document them in the migration and the schema header.
- **Stripe absent until M4:** the earn path is only proven with simulated settlement; M4 must wire the signed webhook to the same `handlePaymentSettled` and re-test.
- **Scope:** ADR-017 + ADR-015 make M3 materially larger than its $550 line (Q-Z2). Q-Z4 adds the worker mobile app on top. **Decided by Zia 2026-12-03: absorb the mobile scope too — no re-quote.** All three additions (ADR-017 negotiation, ADR-015 rewards, worker mobile app) are built inside the existing M3 amount. The dated commercial note in MILESTONES.md remains the record that this is added scope beyond the original quotation; if M3 overruns, slip scope per the order below rather than reopening price mid-milestone. Realistic order: Phase 0 (small) → A1 → A2 (largest, ~half of M3a) → A3 → QA → C (mobile; may overlap B1) → C QA → B1 → B2 → QA. If time runs short, B2 polish and the org-side "matching workers" view are the first candidates to slip; the assign transaction and void-others rule are not.
- **Mobile realities (Phase C):**
  - The `(employer)` route group exists in the scaffold but stays unbuilt. The index gate must keep org users out, because today's `AuthContext` routes everyone to `(worker)` by accident.
  - There are no push notifications: those need an Expo dev build + EAS and are M4. Mobile reads in-app `Notification` rows only, so a worker learns about an assignment when they open the app.
  - Mobile has no lint, so typecheck is the only automated gate.
  - It installs with `--legacy-peer-deps`.
  - Expo Go only runs the SDK it was built for. Testers need a matching Expo Go.
  - QA is manual, so mobile regressions are not caught automatically between passes.
  - Mobile API types are hand-written. A contract change in A-phase endpoints must be mirrored in `mobile/src/lib/api.ts`.
- Branch `restructure/monorepo-3-apps` content is already on `M3`; merging `M3` to `main` brings it in — only with Zia's explicit permission.
