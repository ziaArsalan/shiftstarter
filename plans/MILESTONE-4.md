# Plan: M4 Payments, Messaging, Notifications, Reviews and Mobile UI

Status: **APPROVED by Zia 2026-12-23, with the smaller launch scope.** Migrations and server changes still need approval each time.

**Launch scope:** Phase 0, Phase A, and the key emails from Phase B (hours to confirm, payment failed, pay sent, booking confirmed or cancelled), with the delivery queue they need. **After launch:** the rest of B, then C and D.
Builds on [ARCHITECTURE.md](../docs/ARCHITECTURE.md), [DECISIONS.md](../docs/DECISIONS.md) (ADR-015, ADR-017) and [MOBILE-UI-UPDATE.md](MOBILE-UI-UPDATE.md).

**Progress (2026-12-23):** Phase A steps 5 (payments ADR), 6-11 are built and tested locally with a stand-in for Stripe; not deployed. The key emails and their delivery queue (ADR-020) are also built locally. Left in the launch scope: a Stripe test-mode run (needs keys), the consent sender details from Bobby (M3 bug 14), and the server parts of Phase 0. See ADR-019.

## 1. Goal and scope

A pharmacy's card is charged after a completed shift, the worker is paid, and rewards are earned from the real payment. Both sides can message, get notified and leave ratings. The worker mobile app gets the V5.0 design.

**In scope**
- Stripe charges, payouts, webhooks and payment history (CAD)
- Pharmacy confirmation of completed hours, because it triggers the charge
- Email notifications and mobile push
- Messaging per booking
- Ratings and reviews, both directions
- Checking and closing the credential verification work already built in M3
- Mobile UI phases 1-4, except screen 29

**Out of scope**
- Dispute and support flows, including screen 29 and rating appeals (M5)
- Text messages, browser push, Tango API, employer mobile screens
- Cancellation fees, partial redemption, promotions, reward expiry

## 2. What exists today

| Area | State |
|---|---|
| Payments | `Payment` table and a **simulated** settlement for non-production only. No Stripe package, webhook or payment screens. |
| Rewards | Complete. `handlePaymentSettled(bookingId)` and `reverseBookingRewards(...)` are ready for real Stripe events. |
| Messaging, reviews | Tables only |
| Notifications | In-app rows, list, mark one as read |
| Email | Resend adapter, used for registration and invitations |
| Credential verification | Admin queue, approve, reject and revoke are built. Applying is blocked until verified. |
| Background jobs | None |
| Production | Live at `shiftstarter.ca`. The simulated payment route is correctly closed there. |

## 3. How the money moves (proposed)

Example: 8 hours at $65, with a $10 boost.

| Line | Amount | Goes to |
|---|---|---|
| Shift pay (hours × agreed rate) | $520 | Worker |
| Reimbursements, if agreed | $0 | Worker |
| Reward boost | $10 | Platform, to fund the worker's RxRewards |
| Employer fee (1 hour of the agreed rate) | $65 | Platform |
| **Pharmacy is charged, before any tax** | **$595** | |

From the $75 it keeps, the platform also funds $25 of rewards ($5 worker, $10 boost, $10 owner). That leaves **$50 before Stripe's fees and tax**.

**Flow**
1. The owner saves a card on Stripe's hosted page. Card details never touch our servers.
2. The worker sets up payouts on Stripe's hosted page. Bank details never touch our servers.
3. The worker checks in and completes the shift.
4. The pharmacy confirms the hours, or they auto-confirm after a set time (Q-B2).
5. The saved card is charged from the **booking snapshot**, never the shift.
6. Stripe's signed webhook confirms the payment. Only then are rewards granted.
7. Pay is transferred to the worker's Stripe account, then paid to their bank.

There is no charge before completion, so cancelling a booking needs no refund.

**Rules**
- One active charge per booking, enforced by the database and a Stripe idempotency key.
- Every webhook event is stored by its Stripe ID, so repeats do nothing.
- A failed charge pays nobody and earns nothing. The owner is told, can fix the card and retry, and cannot assign new shifts until it is paid.
- If the worker has no payout account yet, their pay is held and they are reminded.
- A full refund or lost chargeback reverses the rewards and the worker transfer. A partial refund is flagged for an admin and reverses nothing automatically.
- Refunds are super-admin only.

**The simulated charge leaves out the employer fee.** M4 replaces it with one shared calculation used by the charge, receipts and screens.

**Stripe setup:** Connect with separate charges and transfers, which [Stripe supports in Canada](https://docs.stripe.com/connect/separate-charges-and-transfers). Each transfer is linked to its charge, so it waits until those funds are available.

## 4. Build order

### Phase 0: Make it safe to start
1. **Close M3.** Run and sign [M3-FEEDBACK-VERIFICATION.md](../qa/M3-FEEDBACK-VERIFICATION.md). The [last full QA report](../qa/M3-FEEDBACK.md) says "FAILED"; fixes were merged afterwards, but the 2026-12-23 [re-check](../qa/M3-RECHECK.md) found six problems, now fixed on this branch. Finish its "Before deploying" list and a browser pass, then mark M3 done.
2. **Separate dev and production.** Both APIs run from `/var/www/shiftstarter/server` and share one build. Give production its own folder, and confirm it has its own database and Supabase project. Steps: [SERVER-SPLIT.md](SERVER-SPLIT.md).
3. Back up the production database, and test a restore, before any M4 migration.
4. Create branch `M4` from `main`.
5. Write the ADRs for payments and for notification delivery.

### Phase A: Payments
6. Payments migration (section 5).
7. `payments` module: card setup, worker payout setup, charge, transfer, refund, history.
8. `POST /webhooks/stripe` with signature checks. It must be mounted **before** `express.json()` in `server/src/app.ts`, because Stripe signs the raw body.
9. Confirm hours: new pharmacy action, plus auto-confirm.
10. Background job runner for auto-confirm, charge retries and message delivery.
11. Web: owner billing page, worker payout page, payment history for both, admin payments list with refund.
12. **QA gate 1.**

### Phase B: Notifications
13. Delivery queue. Email and push are queued in the same transaction as the in-app row and sent after commit, with retries.
14. Emails for: application decision, booking confirmed, changed or cancelled, day-before reminder, hours to confirm, payment failed, pay sent, rewards earned, gift card sent.
15. Preferences: emergency alerts, quiet hours, email alerts. Add mark-all-read.
16. Shift alerts go only to people who consented, with a working unsubscribe link ([CASL](../client-feedbacks/M3/shift-starter-casl-consent-wording.pdf)). Account messages never contain offers.

### Phase C: Messaging and reviews
17. One conversation per booking, between the worker and the pharmacy's owners and managers. It opens when the booking is confirmed. Refresh by polling; no live connection in M4.
18. Reviews: 1-5 stars and an optional comment, once per side, after completion.
19. Worker stats endpoint: shifts, hours, earnings, rewards, rating, completion rate and on-time rate.
20. **QA gate 2.**

### Phase D: Mobile UI
Details, screenshots and rules are in [MOBILE-UI-UPDATE.md](MOBILE-UI-UPDATE.md).

| Step | Screens | Can start |
|---|---|---|
| D1: foundation, home, find and apply | 1, 7-13, 30 | After Phase 0, alongside A |
| D2: 14-step registration, profile, notifications | 2-6, 27, 28 | After D1. Alert settings need B; ratings need C. |
| D3: schedule, working a shift, wallet | 14-19, 21, 22, 25 | After A. Messaging button needs C. |
| D4: payment tracking, earnings, numbers, receipt | 20, 23, 24, 26 | After A and C |

21. Mobile push needs a development build. Remote push [does not work in Expo Go on Android](https://docs.expo.dev/versions/latest/sdk/notifications/).
22. **QA gate 3**, then changelog, client update PDF and walkthrough deck.

A and D1 touch different folders, so they can run at the same time. Everything else runs in order.

### Progress (2026-12-24)
| Phase | Status |
|---|---|
| 0 | Done, except closing M3 (needs the dev checklist and Bobby's consent details) |
| A | Built. Real Stripe test-mode run passed 4 of 4 (2026-12-29). Left: Stripe's own pages on dev, and the tax answer |
| B | Emails built. Push and preferences moved to M5 |
| C | Built (ADR-022). Completion rate and on-time rate left out |
| D | Built, tested on an iPhone simulator only |

Not on dev or live yet: messaging, ratings and the newer emails. They need no migration.

## 5. Database changes (proposed, not applied)

| Table | Change |
|---|---|
| `Organization` | Stripe customer ID, saved card ID, card brand and last 4 |
| `WorkerProfile` | Stripe account ID, payouts-ready flag |
| `Booking` | Hours confirmed at and by; auto-confirmed flag |
| `Payment` | Pay, reimbursement, boost, fee and tax amounts; Stripe charge ID; failure reason; attempt count; disputed status |
| `StripeEvent` (new) | Stripe event ID (unique), type, processed time, error |
| `NotificationDelivery` (new) | Channel, status, attempts, next attempt |
| `NotificationPreference` (new) | Emergency alerts, quiet hours, email alerts, time zone |
| `PushToken` (new) | User, token, platform, last seen |

- All changes add to the schema; none drop data.
- At most one pending or successful charge per booking, enforced by a partial unique index.
- New tables get RLS policies. Stripe IDs are never returned to the other party.
- `Conversation`, `Message` and `Review` already fit.
- Migrations run on local, then dev, then production, with approval each time.

## 6. New API endpoints

| Area | Endpoints |
|---|---|
| Owner billing | `GET /orgs/me/billing` · `POST /orgs/me/billing/setup` · `GET /orgs/me/payments` · `POST /payments/:id/retry` |
| Worker payouts | `GET /workers/me/payouts` · `POST /workers/me/payouts/setup` · `GET /workers/me/payments` |
| Hours | `PATCH /bookings/:id` with `CONFIRM_HOURS` |
| Stripe | `POST /webhooks/stripe` |
| Admin | `GET /admin/payments` · `POST /admin/payments/:id/refund` |
| Notifications | `POST /notifications/read-all` · `GET` and `PUT /notifications/preferences` · `POST` and `DELETE /notifications/push-tokens` |
| Messages | `GET /conversations` · `GET` and `POST /bookings/:id/messages` |
| Reviews and stats | `POST /bookings/:id/review` · `GET /workers/me/reviews` · `GET /workers/me/stats` |

Only an **owner** can manage the card, matching the reward rules. Managers can confirm hours.

## 7. New packages (approve before build)

| Where | Package | Why |
|---|---|---|
| Server | `stripe` | Payments and webhook checks |
| Mobile, D1 | Inter font, `react-native-svg`, an icon set | Match the design |
| Mobile, D2 | Document and image picker | Registration uploads |
| Mobile, B/D | `expo-notifications`, `expo-device`, `expo-web-browser` | Push and Stripe pages |
| Mobile, D | Network status | Offline screen |

No Stripe package is needed in the web or mobile apps, because both use Stripe's hosted pages. The map stays out until the API returns pharmacy coordinates.

## 8. Decisions

### Already decided
- **Push notifications move to M5** (Zia, 2026-12-24), with push tokens, quiet hours, emergency alert settings and Q-Z4. No new tables or packages in the rest of M4.
- **Completion rate and on-time rate are left out** until a rule is agreed (Zia, 2026-12-24).
- **Q-Z1, launch scope:** Phase 0, Phase A and the key emails first; the rest afterwards (Zia, 2026-12-23).
- 14-step registration on mobile, and mockup colours in the mobile app (Zia, 2026-12-23).
- Worker fees $0; employer fee is 1 hour of the rate; owner charged after completion (shown as founder-confirmed in the mockups).

### Zia

| # | Question | Recommendation |
|---|---|---|
| Q-Z2 | The new mobile UI and hours confirmation are beyond the $500 M4 scope. | Agree a price with Bobby before D1. |
| Q-Z3 | Background jobs: inside the API process, or a separate service? | Inside the API, with a database lock so only one process runs each job. No new service. |
| Q-Z4 | Push provider | Expo Push Service |
| Q-Z5 | One `M4` branch or several? | One, with three QA gates |

### Bobby

| # | Question | Recommendation |
|---|---|---|
| Q-B1 | Is tax charged on the employer fee or the shift? How are workers classified for tax? | Ask an accountant. **Blocks live payments.** |
| Q-B2 | How long does a pharmacy have to confirm hours? | Auto-confirm after 24 hours |
| Q-B3 | If actual hours differ from agreed hours, which are paid? | Agreed hours in M4; an admin handles exceptions |
| Q-B4 | "Paid about 3 business days after the shift" may be wrong for a first payout. Stripe lists a [7 business day delay on first payouts in Canada](https://support.stripe.com/questions/default-payout-speeds-in-europe-and-canada), then usually 3. | Say "your first payout can take longer" |
| Q-B5 | Must a pharmacy have a card saved before assigning a worker? | Yes |
| Q-B6 | Is browsing locked until a worker is verified? | Bobby's choice. Today only applying is locked. |
| Q-B7 | Cancellation: the mockups say free until 48 hours before. Today either side can cancel until the start. | Keep today's rule in M4 and correct the wording |
| Q-B8 | Do workers also rate pharmacies? | Yes, as in the architecture |

### Needed from the client
- Stripe account with Connect enabled: test keys now, live keys after business verification
- Legal name, mailing address, phone and email for consent and unsubscribe text
- Verified sending domain in Resend
- Apple Developer and Google Play accounts, plus Firebase for Android push
- Legal and privacy review of payment terms

## 9. Acceptance criteria

**Checked 2026-12-29 on `ea45d53`:** 266 of 266 server tests, lint, type checks and web builds pass.

**Paid shift on dev, 2026-12-29** (Stripe test mode, website, real webhooks): card saved and payouts set up on Stripe's own pages; one hour at $60 booked, checked in, completed and confirmed; card charged $120 ($60 pay, $60 fee); $60 transferred to the worker; rewards $5 worker and $10 pharmacy; five emails sent. Dev's records matched Stripe. Not covered: refund, declined card and dispute on dev (passed in `sandbox.test.ts`), and a real phone.

**To close M4:** (1) ~~`npm --prefix server run test:stripe` passes with a Stripe test key~~ (passed 4 of 4 on 2026-12-29); ~~one pass through Stripe's own card and payout pages on dev~~ (done 2026-12-29); (2) the main flow is run on dev with a real Android phone, and the emails are seen in the inbox (website run done 2026-12-29); (3) Bobby accepts it on the call; (4) release to live, with payments off until live keys and the tax answer.

**Phase 0**
- [ ] M3 checklist signed; M3 marked done *(open: dev run-through and Bobby's legal details)*
- [x] Restarting production does not pick up a dev build *(live and dev run from separate folders)*
- [x] Dev and production use different databases, and a backup restore was tested *(separate Supabase projects; restores checked)*

**Payments (Stripe test mode)**
- [x] Owner saves a card and worker sets up payouts without card or bank details reaching our server *(Stripe's own pages on dev, 2026-12-29; we only read the brand or bank name and last four digits)*
- [x] Complete, confirm, charge, webhook, rewards and transfer all work, and amounts match section 3 *(stand-in for Stripe: `payments.test.ts`; real Stripe test mode: `sandbox.test.ts`, 2026-12-29)*
- [x] Changing the shift after booking does not change the charge *(`payments.test.ts`)*
- [x] Repeated, simultaneous and out-of-order webhooks create one charge and one set of rewards *(`payments.test.ts`, `rewards.test.ts`)*
- [x] A webhook with a bad signature is rejected and changes nothing *(real Stripe signatures: `payments.test.ts`)*
- [x] A declined card pays nobody, tells the owner, blocks new assignments, and works on retry *(stand-in for Stripe: `payments.test.ts`)*
- [x] Refunds and chargebacks reverse rewards and the transfer *(stand-in for Stripe: `payments.test.ts`)*
- [x] A manager cannot change the card; one pharmacy cannot see another's payments *(other pharmacies tested; the owner-only card routes were checked by reading the code)*
- [x] The simulated payment route is still closed in production *(live answers 404)*

**Notifications, messaging, reviews**
- [x] A failed email or push never undoes the action that caused it, and is retried *(`notifications.delivery.test.ts`; push is M5)*
- [ ] Quiet hours and preferences are respected; unsubscribe works without logging in *(moved to M5; unsubscribe without login is tested in `registration.test.ts`)*
- [x] No shift alert is sent without consent *(no shift alerts are sent yet)*
- [x] Only the two sides of a booking can read or send its messages *(`messages.reviews.test.ts`)*
- [x] One review per side, only after completion *(`messages.reviews.test.ts`)*

**Mobile**
- [ ] All criteria in [MOBILE-UI-UPDATE.md](MOBILE-UI-UPDATE.md) section 7, for the phases built *(open: real phone)*
- [ ] Push arrives on a real iPhone and Android phone, and opens the right screen *(moved to M5)*

## 10. Testing

- `npm run lint`, `typecheck` and `build`, plus `npm --prefix server test`. Mobile: `npm run typecheck` and `npx expo lint` in `mobile/`.
- New server tests for the charge calculation, simultaneous charges, repeated webhooks, refunds and the delivery queue. These run against the local database only.
- Stripe test mode with its test cards. No live card is used in testing.
- Playwright for the web flows; simulators and real phones for mobile.

## 11. Main risks

| Risk | How the plan handles it |
|---|---|
| Production is live while M4 is being built | Split the servers first; back up before every migration |
| Double charging | Database rule, Stripe idempotency key, stored webhook events |
| Workers wait on a declined card | Early card check, retries, clear messages; the platform does not advance pay |
| Stripe business verification takes time | Start the account now; build in test mode |
| App store review delays the mobile release | Web launch does not depend on the mobile app |
| Tax treatment is unclear | Tax is a separate field; live payments wait for Q-B1 |
