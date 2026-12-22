# QA Report - M3 Client Feedback Implementation

Result: **QA FAILED - DO NOT DEPLOY**  
Date: 2026-12-21  
Scope: Claude's uncommitted M3 feedback implementation, the client feedback PDFs, `plans/M3-FEEDBACK.md`, and the Milestone 3 client update PDF.

## Executive summary

The code compiles, all existing automated tests pass, and the migration chain succeeds on a fresh isolated PostgreSQL database. However, the newly delivered functionality is not deployment-ready. Critical registration and authorization paths are broken or enforced only in the browser, the production OTP is not sent, admins cannot open uploaded documents from the new verification screen, and the migration is unsafe for existing worker rows.

The existing test suite has **no tests for the new registration, OTP, admin-verification, chain-picker, consent, document, or signup-bonus behavior**. Its passing result therefore does not support the handover PDF's end-to-end testing claim.

Browser-driven QA is still pending explicit browser permission under the repository's `AGENTS.md` rule. The failures below are independently reproducible from code/API behavior and already block deployment.

## Checks run

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | PASS | Server, org client, and super-admin client. |
| `npm run typecheck` | PASS | Server, both web clients, and mobile. |
| `npm run build` | PASS with warnings | Both web bundles exceed Vite's 500 kB warning threshold. |
| `npx prisma validate` | PASS | Schema is syntactically valid. |
| Full migration history on isolated PostgreSQL | PASS on empty DB | Seven migrations applied. This does not exercise upgrade/backfill of existing worker rows. |
| `npm --prefix server test` | PASS, 140/140 | No tests target the newly added feedback features. |
| `git diff --check` | PASS | No whitespace errors. |
| Milestone 3 update PDF render | FAIL | Content is clipped; see BUG-18. |
| Browser/end-to-end UI drive | BLOCKED | Waiting for Zia's explicit browser permission. |

## Bugs and missing requirements

### BUG-1 - Critical - New workers can land on a blank registration page

**Steps:** Register as a worker and finish onboarding. `WorkerProfile.registrationStep` is created with its database default of `0`; open `/register/wizard`.  
**Expected:** The wizard opens at email verification (step 1).  
**Actual:** `RegistrationWizard` sets its local step to `0`, but its switch renders only steps 1-14 and returns `null` for step 0. The page is blank.  
**Files:** `server/src/modules/auth/auth.service.ts`, `server/prisma/schema.prisma`, `client/org/src/features/registration/RegistrationWizard.tsx`.

### BUG-2 - Critical/Security - Verification gating is client-only and can be bypassed

**Steps:** Authenticate as an unverified worker and call `POST /api/v1/shifts/:id/applications` directly.  
**Expected:** The API rejects every worker whose `registrationStatus` is not `VERIFIED`.  
**Actual:** Only `WorkerShiftDetailPage` hides the Apply panel. `applications.service.ts::applyToShift` never checks registration status, so a caller can bypass the UI.  
**Files:** `client/org/src/features/search/WorkerShiftDetailPage.tsx`, `server/src/modules/applications/applications.service.ts`.

### BUG-3 - Critical - Production email OTP is never delivered and is not a server-side gate

**Steps:** In production, request an OTP. Also attempt step saves/submission through the API without verifying an OTP.  
**Expected:** A real email is sent; unverified accounts cannot enter/complete registration or apply.  
**Actual:** `sendOtp` contains `TODO: send actual email`; production returns `{sent:true}` without sending anything. Step save and submit endpoints do not require a verified OTP, and submission does not validate one. The request body's email is validated but ignored.  
**Files:** `server/src/modules/registration/registration.service.ts`, `registration.routes.ts`, `registration.schemas.ts`.

### BUG-4 - Critical - Admin verification screen cannot open documents

**Steps:** Open a worker in the new verification queue and click a document.  
**Expected:** The authenticated super admin receives the private file.  
**Actual:** The page requests `/admin/credentials/:id/file`, but no such server route exists. The only download route is `/workers/me/credentials/:id/file`. Document review therefore returns 404 and the core verification task cannot be completed.  
**Files:** `client/super-admin/src/features/admin/VerificationDetailPage.tsx`, `server/src/modules/admin/admin.routes.ts`, `server/src/modules/workers/workers.routes.ts`.

### BUG-5 - Critical/Database - Migration leaves required arrays null for existing workers

**Steps:** Apply the new migration to a database that already contains `WorkerProfile` rows.  
**Expected:** New required Prisma array fields are non-null and existing workers are backfilled with empty arrays.  
**Actual:** `skills`, `knownSoftware`, `languages`, `experiencePlaces`, `workType`, `availabilityDays`, and `availabilityTimes` are added as nullable `TEXT[]` columns with no default or backfill, while Prisma declares them required. Existing records receive `NULL`; code immediately calls `.length` on these fields.  
**Files:** `server/prisma/migrations/20261221120000_m3_feedback_registration_redesign/migration.sql`, `server/prisma/schema.prisma`, `server/src/modules/registration/registration.service.ts`.

### BUG-6 - High - Resume and progress tracking are incorrect

**Steps:** Complete a step, leave, and return; also skip optional steps and submit.  
**Expected:** Resume opens the first incomplete step and optional screens do not prevent 100% completion.  
**Actual:** `saveStep` stores the completed step number rather than the next step. Several saves therefore resume on the same screen. Skip buttons do not save progress. Optional steps still contribute 24% of the denominator but count only when data is selected, so a valid registration can remain well below 100%. Licensed-document completeness is also not represented accurately.  
**Files:** `server/src/modules/registration/registration.service.ts`, registration step components.

### BUG-7 - High/Security - Submission validation is incomplete and legal declarations are client-authored

**Steps:** Call registration APIs directly with one arbitrary declaration and omit OTP, phone, student school/program, or other required data.  
**Expected:** The server owns the legal question set and validates every role-specific required field before submission.  
**Actual:** The API accepts 1-10 arbitrary declaration keys/text supplied by the client. Submission checks only that at least one declaration exists, does not require OTP verification or phone, and does not require student school/program. The final attestation checkbox exists only in React and is not recorded server-side.  
**Files:** `server/src/modules/registration/registration.schemas.ts`, `registration.service.ts`, `client/org/src/features/registration/steps/Step14Review.tsx`.

### BUG-8 - High - Document resume/replacement is broken and creates duplicates

**Steps:** Upload documents, leave step 13, then resume or click Replace.  
**Expected:** Existing slots load, each slot has one current document, replacement supersedes/deletes only that slot, and status/rejection reason remains visible.  
**Actual:** `RegistrationWizard` always passes `existingDocs={{}}`, although progress has credential data available only internally. Returning users see every slot empty. Replace clears only local React state; it does not delete/supersede the stored credential, and the next upload creates another row. Worker credential responses also omit `rejectionReason`.  
**Files:** `RegistrationWizard.tsx`, `Step13Documents.tsx`, `server/src/modules/workers/credentials.service.ts`.

### BUG-9 - High - Admin approval can verify incomplete or ineligible registrations

**Steps:** Call the admin decision endpoint for a worker outside `SUBMITTED/PENDING_REVIEW`, or with missing/rejected required documents/declarations.  
**Expected:** Approval is allowed only for a submitted worker after server-side validation of role evidence, required documents, declaration completion, and review outcomes.  
**Actual:** `decideVerification` accepts any existing worker ID, unconditionally sets `VERIFIED`, bulk-approves every pending credential, and does not validate required slots, declaration count/answers, role evidence, current status, or fraud flags. Reject similarly bulk-rejects all pending documents with one reason.  
**Files:** `server/src/modules/registration/registration.service.ts`, `registration.routes.ts`.

### BUG-10 - High - Signup bonus guarantees are incomplete

**Steps:** Approve the same worker concurrently, then revoke verification.  
**Expected:** Exactly one bonus is guaranteed by a database constraint/idempotency key, and revocation writes the required reversal.  
**Actual:** Idempotency is a check-then-insert without a signup-bonus uniqueness constraint; the transaction uses the default isolation level, so concurrent approvals can both pass the check. No verification-revocation endpoint or signup-bonus reversal exists.  
**Files:** `server/src/modules/registration/registration.service.ts`, `server/prisma/schema.prisma`, migration SQL.

### BUG-11 - High - Popular chain picker is broken

**Steps:** Open the chain picker with a province selected.  
**Expected:** Up to 12 province-relevant chains display as text/monogram tiles even when logos are unauthorized.  
**Actual:** The server returns `{chains:[...]}`, while the client treats the response as a raw array. In addition, the server filters popular results to `logoAuthorized:true`, but the seed leaves every chain unauthorized. The popular list is therefore empty and the response shape would still break rendering if populated.  
**Files:** `client/org/src/features/chains/ChainPicker.tsx`, `server/src/modules/chains/chains.controller.ts`, `chains.service.ts`, `server/prisma/seed-chains.ts`.

### BUG-12 - High - Chain redesign is incomplete and its seed is not deployable through the normal command

**Steps:** Run the documented `npm --prefix server run seed`, then inspect/use the picker.  
**Expected:** The approved catalog is seeded; Independent and Other are pinned; search is accent-insensitive from two characters; categories are collapsed; province/recent behavior works.  
**Actual:** The new 83-row catalog is isolated in `seed-chains.ts`, which has no package script and is not called by `prisma/seed.ts`. The picker downloads all chains and filters client-side from one character, does not remove accents, has no category browse, no recent/frequent section, and no `Other (please specify)` workflow/admin queue. Only Independent is manually appended.  
**Files:** `server/prisma/seed-chains.ts`, `server/prisma/seed.ts`, `server/package.json`, `ChainPicker.tsx`.

### BUG-13 - High - Required tap-first/Places role flows are not implemented

**Steps:** Test student, assistant, and address steps.  
**Expected:** School/program and assistant experience use the specified tap choices; the home-area step uses Google Places autocomplete and stores normalized address/coordinates.  
**Actual:** Student school/program and assistant years are typed fields. Home area is three plain text inputs, accepts only city or street as sufficient, and does not implement autocomplete or populate coordinates.  
**Files:** `Step5Licence.tsx`, `Step6HomeArea.tsx`.

### BUG-14 - High/Compliance - Consent implementation does not meet the supplied wording/record requirements

**Steps:** Compare step 12 and persisted fields to the supplied CASL document; consent, withdraw, and re-consent.  
**Expected:** Exact approved/versioned wording identifies the legal sender, mailing address, phone/email, purpose and frequency; every consent/withdrawal change is auditable with time/version/IP/device; STOP/unsubscribe is operational.  
**Actual:** The UI omits the legal entity, address, and support contacts, hard-codes an unapproved 10-message cap, and mixes account updates with marketing wording. The client does not send a wording version. Turning consent off does not clear or version the old timestamp and no withdrawal history/IP/device is stored. STOP/unsubscribe/settings handling is absent. The PDF's “CASL-compliant” claim is not supportable.  
**Files:** `Step12Mobile.tsx`, `server/src/modules/registration/registration.service.ts`, `server/prisma/schema.prisma`.

### BUG-15 - Medium - Review screen and step count are inconsistent/incomplete

**Steps:** Reach Review & submit.  
**Expected:** The header and handover consistently describe the flow; review lists every answer, legal declarations, documents and statuses with Edit links.  
**Actual:** Review renders `Step 14 of 13`. The handover calls it a 13-step wizard while code has 14 screens. Review omits legal declarations, document names/statuses, and full-name review/edit.  
**Files:** `RegistrationWizard.tsx`, `Step14Review.tsx`, all step components, Milestone 3 update PDF.

### BUG-16 - Medium - Post-registration profile redesign is missing

**Steps:** Open `/worker/profile` after registration.  
**Expected:** The profile uses the same bubble UI and allows editing the new registration fields, with sensitive changes re-triggering review.  
**Actual:** The legacy typed form remains and exposes only a subset of fields. It has no skills/software/languages/experience/availability/consent bubble editor and no re-verification logic for sensitive edits.  
**Files:** `client/org/src/features/worker/ProfilePage.tsx`, `server/src/modules/workers/workers.service.ts`.

### BUG-17 - Medium - Required registration notifications and verification audit are absent

**Steps:** Send/verify OTP, submit, approve/reject/revoke, and inspect notifications/audit history.  
**Expected:** Defined registration events are emitted; every admin decision/document view is auditable.  
**Actual:** The registration module never calls the notification service, there is no decision audit model/log, and document views are not audit-logged. `PENDING_REVIEW` is defined but never assigned.  
**Files:** `server/src/modules/registration/*`, Prisma schema, notification module.

### BUG-18 - Low/Client deliverable - Milestone update PDF is clipped and overstates QA

**Steps:** Render both pages of `client-docs/ShiftStarter-Milestone-3-Update.pdf`.  
**Expected:** All status/content/footer text fits, and testing statements are traceable to actual results.  
**Actual:** Page 1 clips the right side of “On track - 3 of 5 milestones.” Page 2 clips the “Why this matters” cards/closing/footer at the bottom. Claims such as “Milestone 3 Complete,” “All routes tested end to end,” “Only admin-verified workers can apply,” “CASL-compliant,” and “Ontario launch-ready” conflict with the implementation. The stated “18 of 18 automated checks” is not present in the repository; the actual suite is 140 tests and contains no new-feature coverage.  
**Files:** `client-docs/ShiftStarter-Milestone-3-Update.pdf`, `client-docs/updates/M3/update.html`.

## Additional observations

- The org production bundle is about 807 kB minified and the admin bundle about 644 kB; Vite warns both exceed 500 kB. This is not a release blocker by itself, but route-level code splitting should be considered.
- The full server suite warns that only the 18-FSA development centroid fixture is installed. Production distance behavior still needs the full dataset.
- The migration deliberately drops `WorkerProfile.bio` and `hourlyRateExpectation`; deployment will permanently remove existing values. Confirm backup/acceptance before applying it.
- The document-step UI says uploaded documents are deleted after verification, but no such deletion exists. Product/legal must decide retention; the UI must not promise behavior the server does not perform.

## Required automated coverage before retest

At minimum, add integration tests for:

1. OTP send/expiry/attempt lockout/resend/verified gate and production provider failure.
2. All four role paths, required-field matrices, optional-step progress, resume, and final submit.
3. API-level application gating for every registration status.
4. Credential slot uniqueness/replacement/resume/private download/rejection reason.
5. Admin queue authorization, document access, incomplete-approval rejection, decision audit, notifications, and rejection correction/resubmission.
6. Exactly-once signup bonus under concurrent approval plus reversal on revocation.
7. Chain seed count/content, accent-insensitive search, province popular response, Independent/Other/category behavior.
8. Consent opt-in/opt-out/re-consent audit records and wording version.
9. Migration upgrade test starting with existing worker rows, not only a fresh database.

## Retest gate

Do not deploy until all Critical and High findings are fixed, targeted tests are added, the migration is proven against a copy of existing data, and browser QA passes on worker (all four roles), super-admin, organization chain picker, mobile widths, refresh/resume, validation, success, and failure states.
