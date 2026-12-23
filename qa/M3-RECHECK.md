# M3 re-check

Result: **R-1 to R-6 fixed on branch `M4`, not deployed. M3 still needs the steps under "Before deploying" and a browser pass.**
Date: 2026-12-23 · Code: `f819be7` · Follows [M3-FEEDBACK.md](M3-FEEDBACK.md)

**How it was checked:** code reading, the automated checks, all migrations on a throwaway local PostgreSQL 14 database, and a script that ran the registration service as a worker and admin would.
**Not checked:** the browser screens, mobile widths, real email delivery, and the state of the dev and production databases. No app code or server was changed during the re-check.

## Fixes (2026-12-23)

| Problem | Fix |
|---|---|
| R-1 Legal questions | Every question must be answered; no answer blocks by itself. The admin queue and detail page highlight answers to review. |
| R-2 Migration | The wrong table name is corrected. All 9 migrations apply to an empty database and to one that already has workers. |
| R-3 Email code | Returned only in development. Otherwise the worker sees "We couldn't send your code". The code is no longer in the email subject or the log. |
| R-4 Licence and role | Role, licence and school are fixed once submitted. Registration answers are also frozen during review. |
| R-5 Checks | Lint has 0 errors. 170 of 170 server tests pass, 30 of them new. |
| R-6 Analytics | Events are saved, and a failure now logs its reason. |

**Second round (ADR-021), also found and fixed:** a failed save or submit in the wizard showed no message; the review page hid the licence label; WebP files were offered but always refused; the server saw every visitor as 127.0.0.1, so stored IP addresses were useless and rate limits were shared by everyone (check on dev that the proxy sends `X-Forwarded-For`).

The review screen also showed raw names such as `criminal_conviction`; it now shows readable labels with Yes or No.
Typecheck and build pass. The changed screens have not been opened in a browser.

## Before deploying
1. **Confirm email works.** Corrected 2026-12-23: no email setting is missing. The code already accepts `RESEND_API_KEY` with `RESEND_EMAIL_FROM`, and has since 2026-12-08. Check that the domain is verified in Resend and that a real sign-up code arrives. Setting `APP_BASE_URL` is still recommended; without it, links use the first `CLIENT_ORIGIN`.
2. **Confirm `NODE_ENV=production` for production.** It is not in that settings file, but production answers 404 on `/dev/*`, so it is probably set by pm2. R-3 depends on it.
3. **Fix the production `DIRECT_URL`.** Its login is rejected, so production's migration state could not be read. Dev has all 9 applied. Dev and production use different databases.
4. **Check existing registrations.** Anyone who submitted before this fix had to answer "Yes" to the conviction question. Ask them to confirm it.
5. Never run `prisma migrate dev` against dev or production: the corrected file no longer matches the recorded checksum, and that command would offer to reset the database. `migrate deploy` is safe.

## Problems found (now fixed)

### R-1 Critical: honest workers cannot submit their registration
Submitting requires "Yes" to every legal question, including "Have you ever been convicted of a criminal offence...?".

| Worker | Result |
|---|---|
| Pharmacist, no conviction | **Blocked**: "Answer all the legal questions on Step 4" |
| Pharmacist, answers yes to a conviction | Submitted |
| Assistant with no pharmacy experience | **Blocked** |
| Assistant without liability insurance | **Blocked** |

The screen itself says some answers "just mean our team reviews your registration". Approval by an admin has the same rule.
**Fix:** require every question to be *answered*. Show the admin any answer that needs review. Which answers should block a worker is Bobby's decision.
**Where:** `submitRegistration` and `decideVerification` in `server/src/modules/registration/registration.service.ts`. Workers who already submitted by answering "Yes" to the conviction question need their answers checked.

### R-2 Critical: database migrations fail on a new database
`20261221120000_m3_feedback_registration_redesign` updates `WorkerProfile.provinces`, which does not exist. The column is on `PharmacyChain`. The migration stops with error 42703, so a new environment, including a separate production database, cannot be created. With that one line corrected in a scratch copy, all 9 migrations apply.
**Before fixing:** check how this migration is recorded on dev and production. Editing a migration that is already applied changes its checksum.

### R-3 High, security: the email code is sent to the browser when email fails
If the verification email cannot be sent, the API returns the code in its response, and the page shows it as "Dev code". This also happens with `NODE_ENV=production`. The code is also written to the server log. Anyone could then verify an email address they don't own.
**Fix:** use the existing `exposeLinksWhenUnsent` setting, as invitations do, and tell the user when sending failed.

### R-4 High: a verified worker can change their licence or role without review
The profile page shows these as read-only, but `PATCH` on the worker profile accepts them. In the test, the worker stayed verified after changing both.
**Fix:** refuse those fields after registration, or send the worker back to review.

### R-5 High: automated checks are failing
- `npm run lint` fails with 13 errors in `client/org`, all "unexpected any".
- `npm --prefix server test`: **41 of 140 fail**. The test workers are not marked verified, so the newer apply rule rejects them. With verified test workers, all 140 pass.
- No tests cover registration, email codes or admin verification.

### R-6 Medium: registration analytics are never saved
Every event fails, because the profile ID is sent as text to a UUID column. The error is hidden from users.
**Where:** `server/src/lib/analytics.ts`.

## The original 18 bugs

| Bug | Status | Note |
|---|---|---|
| 1 Blank registration page | Fixed | By code reading |
| 2 Unverified workers could apply | Fixed | API refuses them; confirmed by tests |
| 3 Email code | **Partly** | Code leak fixed. Real delivery needs the server settings above. |
| 4 Admin cannot open documents | Fixed | Route added; not opened in a browser |
| 5 Migration and existing workers | Fixed | See R-2 |
| 6 Resume and progress | Fixed | By code reading |
| 7 Submission checks | Fixed | The server owns the question wording and stores it; answers to old wording are refused |
| 8 Document replacement | Fixed | A new file replaces the old one of that type only. Files are frozen during review. |
| 9 Admin approval checks | Fixed | A rejected document blocks approval and resubmission. The admin picks which documents to reject. |
| 10 Signup bonus | Fixed | 4 simultaneous approvals gave 1 bonus; revoking reversed it |
| 11 Popular chains | Fixed | By code reading |
| 12 Chain picker | Fixed | Accent-free search, categories and "Other" added; admins add, link or dismiss typed names. Chain logos are not loaded, so initials show. |
| 13 Tap-first steps | Fixed | Assistant experience is tapped, not typed. Graduation year is saved. The full name can be corrected on the last step. |
| 14 Consent | **Partly** | Bobby's wording, full history and unsubscribe are in. Legal name, address, phone and weekly cap are still needed from Bobby, then a lawyer's check. |
| 15 Step count | Fixed | Every step says "of 14" |
| 16 Profile page | Fixed | See R-4 |
| 17 Notifications and audit | Fixed | Verification decisions, document decisions and document views are logged and shown to admins |
| 18 Milestone 3 PDF | Fixed | Claims corrected, cut-off text fixed, new logo. It still says "Milestone 3 Complete": send it after the dev checklist passes. |

**Count after the fixes:** 16 fixed, 2 partly fixed (3 needs a real email test, 14 needs Bobby and a lawyer).

**Third round (branch `M3-remaining`, not committed or deployed):** bugs 12, 13, 15 and 18. 220 of 220 server tests pass, and the changed screens were checked in a browser at 375 px. It adds migration `20261224120000_m3_chain_other_graduation` (two optional columns). After deploying, run the migration and `npm run seed:chains`, or the picker keeps the old category names.

The document step no longer says files "are deleted after verification", because nothing deletes them. How long to keep them is a Bobby or legal decision.

## Suggested order
1. **Done:** R-1 to R-6, with tests for registration and verification.
2. **Done:** bugs 7, 8, 9 and 17, the document wording, and the part of 14 that needs no answer from Bobby.
3. **Done:** bugs 12, 13, 15 and 18.
4. **Done locally:** a browser pass of registration (375 px wide), profile, unsubscribe and admin review, with stand-ins for sign-in and email. Still to do: the full checklist in [M3-FEEDBACK-VERIFICATION.md](M3-FEEDBACK-VERIFICATION.md) on dev after deploying.
