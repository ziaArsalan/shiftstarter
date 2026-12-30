# Call with Bobby: review M3 and M4

Internal. **Goal:** Bobby sees a working product, then says yes, or lists what must change, for Milestones 3 and 4. About 40 minutes.

## Before the call
- [x] `npm --prefix server run test:stripe` passes with a Stripe test key (4 of 4, 2026-12-29).
- [x] One paid shift on dev in Stripe test mode, from posting to worker pay (2026-12-29).
- [ ] Run the rest of the demo once on dev, with your own email addresses. Check that the emails arrive.
- [ ] Install `ShiftStarter-test-2026-12-29.apk` on a real Android phone and work one shift.
- [ ] Prepare on dev: one pharmacy account, one approved worker, one worker waiting for approval, 3 or 4 open shifts, one of them starting within the hour.
- [ ] Send Bobby `ShiftStarter-Milestone-4-Update.pdf`.

## Demo (20 minutes)
| # | Show | Milestone |
|---|---|---|
| 1 | Worker sign-up: a few steps, then the finished profile | M3 |
| 2 | Admin approves the waiting worker | M3, M4 |
| 3 | Pharmacy posts a shift; worker finds it with filters and sorting | M3 |
| 4 | Worker counters the rate, pharmacy accepts, booking email arrives | M3, M4 |
| 5 | Messages both ways | M4 |
| 6 | On the phone: check in; pharmacy sees the location | Dec 21 request |
| 7 | A shift paid before the call: charge, worker pay, rewards and ratings | M4 |
| 8 | Admin: rewards, reports, waitlist | M3, Dec 21 request |

## Say this before Bobby notices
- **Payments run in Stripe's test mode on dev, and are off on live.** No real money moves until Bobby's own Stripe account and the tax answer.
- **The fee is one hour of the agreed rate,** so it looks large on a very short test shift. Show an 8-hour example.
- **Phone notifications moved to M5.** Emails work now.
- **The phone app is a test version,** not in the stores yet.
- **Dev has the new features; live does not yet.**

## Agree on (15 minutes)
1. M3: accepted, or a written list of changes.
2. M4: accepted, or a written list of changes. Bobby must accept Stripe's refunds and chargebacks responsibility terms himself, in his own account: the business covers a worker balance that can't be recovered.
3. January 3: open sign-ups first, and turn payments on later?
4. Dates for: Stripe account, tax answer, policies (with check-in location and how long it is kept), business details.
5. Open rules: 48-hour cancellation, rating appeals, "AI" or "Rx" in the name.
6. From now on, new requests get a written price before work starts.

Leave the price of past extra work until last, and only if the call is going well.

## After Bobby says yes: release to live
Each step needs Zia's yes. Steps follow [SERVER-SPLIT.md](SERVER-SPLIT.md), Part E.
1. Merge `mobile-dec21-testing` into `main`. A trial merge on 2026-12-29 found five files to settle by hand, all from the waitlist: admin `App.tsx` and `AdminLayout.tsx`, `DECISIONS.md`, `rateLimit.ts`, `admin.routes.ts`. Then run every check again.
2. Back up the live database and test the restore.
3. Run the one new migration, `20261226120000_dec21_intern_checkin_location`. It only adds.
4. Build, restart only the live API, publish the web pages, check both sites.
5. Payments stay off: no Stripe keys on live until the tax answer.

**Hold back:** check-in location goes live only once the privacy policy covers it.
