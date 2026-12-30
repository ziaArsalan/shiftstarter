# Task: Update the mobile worker app UI to the V5.0 mockups

- **Status:** phase 1 built and merged into `main` 2026-12-23 ([status](#phase-1-status)). Phase 2 built and tested on the iPhone simulator 2026-12-24, branch `mobile-ui-phase-2` ([status](#phase-2-status)). Phases 3 and 4 built and tested on the iPhone simulator 2026-12-24, branch `mobile-ui-phase-3-4` ([status](#phase-3-and-4-status)). Open decisions: [section 2](#2-decisions-needed-before-building).
- **Created:** 2026-12-23
- **Schedule:** built as Phase D of [MILESTONE-4.md](MILESTONE-4.md)
- **App:** `mobile/` (Expo SDK 58, Expo Router, React Native 0.88)
- **Scope:** worker side only. The mockups exclude employer and admin screens.
- **Source:** [Shift Starter Worker Mockups](https://muse.ai/s/shift-starter-worker-mockups-op7jx0xaxvb12xc/8KblFysJVUu9QaxP3zbCjXjr6MmmLmDg4xzfjKceEOs) (30 screens, interactive)
- **Screenshots:** [docs/mobile-ui/screens/](../docs/mobile-ui/screens/) (36 PNGs, 390 pt wide at 2x, full scroll length)
- **Exact copy and approval notes:** [docs/mobile-ui/mockup-copy.md](../docs/mobile-ui/mockup-copy.md)

## 1. Goal

Rebuild the worker app's look, navigation and screens to match the mockups, using real API data. Existing behaviour must keep working, including terms negotiation, which the mockups do not show.

In the screenshots the whole page is expanded. In the app, the bottom action bar and tab bar stay fixed while the content scrolls. Do not build the fake 9:41 status bar.

## 2. Decisions needed before building

| # | Question | Recommendation |
|---|---|---|
| D1 | The mockup colours (black, blue `#1D4ED8`, gold `#F5B400`, red `#D92D20`) differ from [BRAND.md](../docs/BRAND.md) (navy `#0A2A5E`, blue `#1565E0`, azure `#2E9BFF`). | **Decided by Zia, 2026-12-23:** use the mockup colours in `mobile/`. Recorded in BRAND.md as the mobile palette. The web apps keep their current colours. |
| D2 | Mockups show a 4-step sign-up. The web has the 14-step tap-first wizard built from Bobby's Dec 20 feedback. | **Decided by Zia, 2026-12-23:** keep the 14 steps, with the wizard's fields and API. Apply the mockup style to them. |
| D3 | Mockups include "short bio" and "minimum rate". Both were removed from the worker profile after the Dec 20 feedback. | Drop the bio. Offer minimum rate only as a search filter, which the API already supports. |
| D4 | Mockups lock shift **browsing** until the worker is verified. The API locks only **applying**. | Ask Bobby. If confirmed, enforce it on the server too, not only in the app. |
| D5 | "You see shifts first" appears on screens 24 and 28, but the mockups list the preferred-worker window as undecided. | Hide it until the rule is decided. |
| D6 | Screens show "free cancellation up to 48 hours", appeals, and a check-in window. | Get the policy confirmed before showing this wording. Today either side can cancel until the start, and check-in opens 60 minutes before. See Q-B7 in [MILESTONE-4.md](MILESTONE-4.md). |
| D7 | Pharmacies confirm the timesheet in the mockups. Today the booking simply moves from checked in to completed. | New backend and employer-side scope, planned in [MILESTONE-4.md](MILESTONE-4.md) Phase A. |
| D8 | Screens 17-29 add features beyond a restyle (timesheets, payouts, ratings, disputes, messaging). | Agree scope and cost with Bobby. Build the UI in phases, as below. |

New packages also need approval (CLAUDE.md rule 1). Likely needs: Inter font, an SVG icon set, a map, document/photo picker, push notifications, network status. Install with `npx expo install` and check the SDK 58 docs first.

## 3. Rules for every screen

**Tokens** (update `mobile/src/theme/colors.ts`)

| Token | Value | Use |
|---|---|---|
| ink | `#0B0B0F` | Text, primary buttons, selected chips |
| surface / line / muted | `#F5F6F8` / `#E4E6EB` / `#5B6068` | Cards and inputs / borders / secondary text |
| blue / dark / tint | `#1D4ED8` / `#1E40AF` / `#E8EEFC` | Links, progress, booked, info banners |
| gold / tint | `#F5B400` / `#FFF6D6` | RxRewards and boosts; the mockups also use it for pending/review status |
| red / tint | `#D92D20` / `#FDECEA` | Emergency, errors, unread counts |

- **Type:** Inter. Title 33/800, body 15.5, card title 16/700, meta 13.5, eyebrow 12/800 uppercase.
- **Shape:** buttons 56 high, fully rounded. Inputs 54 high, fully rounded, grey. Cards radius 16. Wallet card radius 22. Page padding 20.
- One main full-width action per screen, fixed at the bottom.
- Gold is a fill with dark text. Never gold text on white.
- Every status has an icon and a word, never colour alone. Touch targets are at least 44 pt.
- Show total pay first (`$520`), then rate and hours.
- Pay and RxRewards are always separate. A boost is extra RxRewards, never wages.
- Rewards become available only after the shift is completed, the owner's card is billed and payment is received ([ADR-015](../docs/DECISIONS.md)).
- Worker redemption minimum is $50. Read reward amounts and minimums from the API; do not hardcode them.
- Redemption is a gift card, only on request, never cash.
- Students and assistants see **no licence fields or licence steps anywhere**.
- Chain logos always appear with the store name. Use initials when there is no logo. Production use of logos depends on authorization.
- Never ship sample data (Maya Patel, $85.00, store numbers). If the API has no value, hide the element.

**Shared components** (extend `mobile/src/components/ui.tsx`, splitting it if it grows): pill button, back button, bottom action bar, black top bar, icon tile with badge, chip, badge, banner (blue/gold/red), shift card, key-value rows with total, timeline, progress bar, number ring, switch, slider, calendar, wallet card, history row, skeleton, empty state.

## 4. Navigation

Replace the current tabs (Find Shifts, My Shifts, Profile, Credentials, Alerts) with **Shifts, Emergency, RxRewards, Schedule, Profile**. Replace emoji icons with SVG icons.

- Notifications move to the bell in the home top bar.
- Credentials move under Profile.
- My Shifts splits into Applications, Schedule and Completed shifts.
- Existing notification links must open the new routes.
- Routes live in `mobile/app/`. `mobile/AGENTS.md` says `src/app/`, but this repo does not use that.

## 5. Screens

**API:** `Ready` = existing endpoints cover the core of the screen. `Partial` = some parts need backend work. `Missing` = no worker endpoint today.

### Phase 1: Foundation and finding shifts

| # | Screen | Image | Current file | API | Notes |
|---|---|---|---|---|---|
| 1 | Welcome and role | [01](../docs/mobile-ui/screens/01-welcome.png) | `app/index.tsx`, new screen | Ready | "I run a pharmacy" goes to the existing employer path. |
| 7 | Home | [07](../docs/mobile-ui/screens/07-home.png), [map expanded](../docs/mobile-ui/screens/07b-home-map-expanded.png) | New | Partial | Map pins need shift coordinates. "Available today" needs a stored setting. |
| 8 | Shift list and filters | [08](../docs/mobile-ui/screens/08-list.png) | `(worker)/shifts/index.tsx` | Partial | Chain, city, date, rate and radius filters exist. Emergency and boosted filters do not. Keep current filters reachable. |
| 9 | Shift detail | [09](../docs/mobile-ui/screens/09-detail.png) | `(worker)/shifts/[id].tsx` | Ready | Drive time needs a routing service; show distance only. |
| 10 | Apply and confirm | [10](../docs/mobile-ui/screens/10-apply.png) | `(worker)/shifts/[id].tsx` | Ready | Keep **Propose different terms** (`TermsEditor`) as a secondary action. |
| 11 | Emergency shift | [11](../docs/mobile-ui/screens/11-emergency.png) | New | Partial | Emergency means starting within 24 hours (ADR-024). The tab needs a list when there are several, which is not in the mockups. |
| 12 | Applications tracker | [12](../docs/mobile-ui/screens/12-applications.png) | `(worker)/my-shifts.tsx` | Ready | Keep counter-offers and change requests here. |
| 13 | Application status | [13](../docs/mobile-ui/screens/13-confirmed.png) | New | Ready | Timeline after applying. Show later steps as upcoming. |
| 30 | Empty, loading, offline | [Empty](../docs/mobile-ui/screens/30-states.png), [loading](../docs/mobile-ui/screens/30b-states-loading.png), [offline](../docs/mobile-ui/screens/30c-states-offline.png) | Shared | Ready | Apply to every list. Offline needs cached schedule and balance. |

#### Phase 1 status

| # | Screen | Built | Left out, and why |
|---|---|---|---|
| 1 | Welcome | Yes | Reward amounts: the API needs a sign-in to give them |
| 7 | Home | Yes | Map (no coordinates in the API), "Available today" (no stored setting), Earnings and My numbers (phase 4) |
| 8 | Shift list | Yes, all old filters kept | "Boosted" needs the new API filter deployed; an older API ignores it |
| 9, 11 | Shift detail and emergency | Yes. Emergency = starts within 24 hours (ADR-024); the tab lists all of them | Drive time, "paid in 3 business days", 48-hour cancellation (D6), emergency alert settings |
| 10 | Apply | Yes, with "Propose different terms" | "No double-booking" line: the API does not check it |
| 12, 13 | Applications and status | Yes, with counter offers and withdraw | "Track it in My numbers" (phase 4) |
| 30 | Empty, loading, offline | Yes. Schedule, applications and rewards are readable offline and cleared on sign out | "Alert you when a match posts" (no such alert yet) |

- **Also added so the new tabs work:** a basic RxRewards balance and history, a bookings list under Schedule, and a simple Profile. Their full designs are phases 2 and 3.
- **Packages:** `@expo-google-fonts/inter`, `expo-font`, `lucide-react-native`, `react-native-svg`.
- **Code:** `mobile/src/components/kit.tsx` (mockup parts), `Text.tsx` (Inter; use it instead of React Native's `Text`), `src/contexts/WorkerDataContext.tsx`, `src/lib/{shifts,cache}.ts`.
- **API:** `GET /shifts?boosted=true` (tested).
- **Checked 2026-12-23** on an iPhone 17 simulator against a local stand-in: welcome, sign-in, home, search and the boosted filter, shift detail, applying with a changed rate, application status, applications, schedule, rewards, profile, alerts, offline and sign out. Screens: [phase-1-built.png](../docs/mobile-ui/phase-1-built.png).
- **Not checked:** Android, a 360 pt screen, larger system text, a real phone, and check-in, complete, cancel, withdraw and counter offers in the app.
- `npx expo lint` cannot run yet: ESLint is not set up in `mobile/`.

### Phase 2: Registration and profile

Build all 14 wizard steps on mobile, in the web order: verify email, province, role, legal declarations, licence, home area, skills, software, languages, experience, availability and travel, mobile number, documents, review and submit. Reference: `client/org/src/features/registration/`. Screens 2-6 set the visual style; they do not replace these steps. Show the wizard's real step count, not "Step 1 of 4". Save after each step and resume at the first incomplete one.

| # | Screen | Image | Current file | API | Notes |
|---|---|---|---|---|---|
| 2 | Create account | [02](../docs/mobile-ui/screens/02-register.png) | `(auth)/register.tsx` | Ready | Restyle login, forgot password and complete sign-up to match. |
| 3 | Profile gate | [03](../docs/mobile-ui/screens/03-profile.png) | `app/complete-signup.tsx` | Partial | Progress from `/registration/progress`. Payout details have no backend. See D2-D4. |
| 4 | Licence verification | [04](../docs/mobile-ui/screens/04-licence.png) | `(worker)/credentials.tsx` | Ready | Include needs-attention and rejected states. No approval-time promise. |
| 5 | Software experience | [05](../docs/mobile-ui/screens/05-software.png) | New | Ready | Use the wizard's full software list, not the 8 samples. |
| 6 | Smart preferences | [06](../docs/mobile-ui/screens/06-prefs.png) | New | Partial | Distance and availability exist. Emergency opt-in and quiet hours do not. |
| 27 | Notifications | [27](../docs/mobile-ui/screens/27-notifications.png) | `(worker)/alerts.tsx` | Partial | List and mark-one-read exist. Mark-all-read, alert settings and push do not. |
| 28 | Profile and ratings | [28](../docs/mobile-ui/screens/28-ratings.png) | `(worker)/profile.tsx` | Partial | Ratings have no endpoint. Keep Sign out and add profile editing. |

#### Phase 2 status

| # | Screen | Built | Left out, and why |
|---|---|---|---|
| 2 | Create account, login, forgot password, finish setting up | Yes | "I agree to the Terms" checkbox |
| 3 | Profile gate | Yes, as the registration checklist | Payout details (no worker flow in the app yet) |
| 4 | Verification | Yes: in review, needs attention, verified | Approval-time promise |
| 5, 6 | Software, preferences | Yes, as steps of the 14-step sign-up | Quiet hours and emergency alert settings (no API) |
| 27 | Notifications | Yes, with "Mark all read" | Alert settings and push (moved to M5) |
| 28 | Profile | Yes, with editing | Nothing; ratings were added with M4 Phase C |

- **Packages:** `expo-document-picker`, `expo-image-picker`. They need a new native build.
- **Code:** `mobile/src/features/registration/`, `src/lib/{registration,registrationOptions}.ts`, `app/(worker)/registration.tsx`, `app/(worker)/edit/[section].tsx`, `src/components/AuthScreen.tsx`.
- **Uploads use `XMLHttpRequest`** (`uploadForm` in `src/lib/api.ts`): Expo 58's `fetch` rejects files from the phone.
- **Verified status** refreshes with the shared worker data and when the app returns to the front, so an approval shows without signing in again.
- **Server:** the "needs changes" and "revoked" notifications no longer show two full stops.
- **Checked 2026-12-24** on an iPhone 17 simulator against a local stand-in: all 14 steps as a pharmacist, resume, photo and PDF uploads, submit, one document rejected and replaced, approval, profile edits, consent on and off, notifications, sign out, password reset request, an account with no profile, and the school and documents steps as a student.
- **Not checked:** the real camera, address search, the assistant role past step 1, a rejection with no rejected document, real email, Android, a 360 pt screen, larger system text and a real phone.

### Phase 3: Schedule, working a shift and wallet

| # | Screen | Image | Current file | API | Notes |
|---|---|---|---|---|---|
| 14 | Schedule | [14](../docs/mobile-ui/screens/14-schedule.png) | `(worker)/my-shifts.tsx` | Ready | Built from bookings and applications. The same-day toggle needs a stored setting. |
| 15 | Booked shift | [15](../docs/mobile-ui/screens/15-booked.png) | `(worker)/my-shifts.tsx` | Ready | Keep cancel and change-request actions, using `allowedActions`. |
| 16 | Check-in | [16](../docs/mobile-ui/screens/16-checkin.png) | `(worker)/my-shifts.tsx` | Partial | Check-in works. Directions can open the maps app. Messaging is missing. |
| 17 | In-shift | [17](../docs/mobile-ui/screens/17-inshift.png) | New | Partial | Elapsed time from `checkedInAt`. Breaks are missing. |
| 18 | Check-out and timesheet | [18](../docs/mobile-ui/screens/18-checkout.png) | `(worker)/my-shifts.tsx` | Partial | Complete works. Timesheet confirmation is missing (D7). |
| 19 | Shift completed | [19](../docs/mobile-ui/screens/19-completed.png) | New | Partial | Do not say the pharmacy confirmed until D7 is built. |
| 21 | RxRewards pending | [21](../docs/mobile-ui/screens/21-reward-pending.png) | New | Partial | Check the rewards response exposes pending items; otherwise add them. |
| 22 | Hub Wallet | [Default](../docs/mobile-ui/screens/22-wallet.png), [below $50](../docs/mobile-ui/screens/22b-wallet-below-minimum.png), [requested](../docs/mobile-ui/screens/22c-wallet-redeem-requested.png) | New | Partial | Balance, history and redemption use `/rewards/worker`. Pending items as above. |
| 25 | Completed shifts | [25](../docs/mobile-ui/screens/25-history.png) | `(worker)/my-shifts.tsx` | Partial | Pay status and yearly export are missing. |

### Phase 4: Needs payments, reviews and support (M4/M5 backend)

| # | Screen | Image | API | Needs |
|---|---|---|---|---|
| 20 | Payment tracking | [20](../docs/mobile-ui/screens/20-payment.png) | Missing | Stripe charges and payouts |
| 23 | Earnings | [23](../docs/mobile-ui/screens/23-earnings.png) | Missing | Payout data |
| 24 | My numbers | [24](../docs/mobile-ui/screens/24-numbers.png) | Missing | Stats endpoint, ratings, payouts |
| 26 | Shift receipt | [26](../docs/mobile-ui/screens/26-receipt.png) | Missing | Pay status, rating, receipt ID |
| 29 | Support and disputes | [Form](../docs/mobile-ui/screens/29-support.png), [case opened](../docs/mobile-ui/screens/29b-support-case-opened.png) | Missing | Dispute and support endpoints |

Do not ship Phase 4 screens with placeholder numbers. Hide their links until the data exists.

#### Phase 3 and 4 status

| # | Screen | Built | Left out, and why |
|---|---|---|---|
| 14 | Schedule | Yes, any month, tap a day to filter | Same-day toggle and quiet hours (no stored setting) |
| 15-17 | Booked, check-in, on shift | Yes, one screen that follows the booking, with change requests and cancelling | Breaks, 48-hour cancellation (Bobby). Messaging was added with M4 Phase C |
| 18, 19 | Check-out, shift complete | Yes. Pay uses the agreed hours (ADR-019) | Editing hours; a difference is reported instead |
| 20 | Payment tracking | Yes, real dates only | "About 3 business days", last bank digits |
| 21, 22 | Pending reward, Hub Wallet | Yes, redeeming included | Nothing |
| 23 | Earnings | Yes, with payout setup in the browser | Nothing |
| 24 | My numbers | Yes: week, month, all time, and rating | Completion rate and on-time (left out, Zia 2026-12-24) |
| 25, 26 | Completed shifts, receipt | Yes, with ratings both ways | Yearly export |
| 28 | Ratings | Yes, average and recent ratings | Appeals (no process agreed), completion rate |
| 29 | Help and reports | Yes, one report per shift, answered at `/admin/reports` | Reports not about a shift go by email |

- **Server:** new `/workers/me/disputes`, `/workers/me/summary` and `/admin/disputes`; pay stage and reward on worker bookings; pending rewards and totals on `/rewards/worker`. No migration: reports use the existing `Dispute` table. This brings part of the M5 dispute work forward.
- **Deploy order:** the server must be deployed before these screens work against dev or live.
- **While payments are off,** completed shifts are not tracked for pay and earn no RxRewards, as designed (ADR-015). The app says so after the shift, but booking screens still show the reward beforehand. Switch payments on before real workers use the app.
- **Checked 2026-12-24** on an iPhone 17 simulator with a local stand-in for Stripe: check-in to check-out, change request, cancelling, redeeming, a report answered by an admin, and every payment step except hours in review, no payment and reversed.
- **Messages and ratings checked 2026-12-24** on the same simulator: sending, a reply arriving, unread counts, rating a shift, the ratings screen and notifications.
- **Not checked:** Android, small screens, larger text, a real phone, real Stripe, the Stripe hand-off from the app, no-show, offline on the new screens.

## 6. Mistakes in the mockups: do not copy

- Completion rate is 93% on screen 24 and 95% on screen 28. Rating count is 12 and 17.
- After redeeming (22c), the rings still show $85 although the balance is $0.00.
- Tapping check-in jumps straight to screen 17, so its "Checked in" confirmation is never seen.
- The calendar on screen 14 stops at January 23. Build full months.
- The $100 progress target is also the owner minimum. For workers, make clear that redemption starts at $50.

## Device testing (Dec 24, 2026)

This replaces the Android, small-screen and larger-text gaps in the "Not checked" lines above. All of it used local test data.

- **Android 16 emulator, 360 dp wide:** main screens, login, apply, messages, and all 14 sign-up steps as a pharmacy assistant, with photo and camera uploads, through to "In review". Larger text (1.5x) on the main screens.
- **iPhone SE, larger text:** login, register, forgot password, home, find, emergency, apply, schedule, applications, completed shifts, receipt, check-out page, messages, numbers and notifications.
- **Fixed:** the keyboard covering buttons on Android, text and pay cut off at larger sizes, the Android Back button in sign-up, the check-out message before check-in, and a proper page for bad links.
- **Fixed after the last Android build, so not re-run there:** the check-out message, the Back button fix, the footer text, badge width and text field size.
- **Not checked:** a real phone, a full check-in to check-out run on Android, choosing a file (not a photo) on Android, sign-up steps on the iPhone SE, address search, real email, real Stripe.
- **Dec 21 requests checked 2026-12-28** on an Android 16 emulator with local test data: check-in with location allowed and refused, counter offers down to the last one and accepting it, sorting, and intern sign-up steps 2 to 5.
- **Fixed 2026-12-28:** on Android, a second Google question held up check-in, and declining it saved no location. Also double full stops after times ("p.m..").
- **Also checked 2026-12-28 on the emulator:** checking in late, check-out, the receipt, rating the pharmacy, the intern's licence upload slot, and the new app icon (the flag from the logo).
- **Website checked the same day, local test data:** post a shift, apply, assign, messages both ways, notifications, check-in location and ratings.
- **Known while payments are off:** the check-out screen mentions RxRewards, then the receipt says the shift earns none. It goes away once Stripe is on.
- **2026-12-29, `ShiftStarter-test-2026-12-29.apk` (`ea45d53`) on the Android emulator, against dev:** installs over the previous APK, signs in, Earnings shows the paid shift ($60) and the payout bank, "Manage on Stripe" opens the browser, a wrong postal code is refused and a right one is saved as "M5V 3L9". No crashes.
- **Still not checked:** a real phone.

## 7. Acceptance criteria

- [ ] D1-D8 answered and recorded here or in [DECISIONS.md](../docs/DECISIONS.md)
- [ ] Each built screen compared side by side with its screenshot on an iPhone and an Android device or simulator
- [ ] New five-tab navigation works, and every notification opens the right screen
- [ ] Search, apply, withdraw, negotiate terms, check in, complete and cancel still work
- [ ] All 14 registration steps work on mobile, save progress and resume, including for an account started on the web
- [ ] Student and assistant accounts never see licence content
- [ ] Loading, empty, error and offline states exist on every data screen
- [ ] No sample data, emoji icons or old navy headers remain in the worker app
- [ ] Layout holds on a 360 pt wide screen and with larger system text
- [ ] Screen reader labels on icon buttons, badges and rings
- [ ] Employer screens still open and work after the shared component changes
- [ ] `npm run typecheck` and `npx expo lint` pass in `mobile/` (root checks do not cover it)

## 8. Out of scope

Employer and admin screens, web app restyling, referral amounts, reward expiry, and partial redemption. The last two are still open with Bobby.
