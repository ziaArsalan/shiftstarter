# M3 Feedback Features — Live Verification Checklist

**Server:** dev.shiftstarter.ca / dev.admin.shiftstarter.ca / dev.api.shiftstarter.ca  
**Branch:** main @ `6a6adeb`  
**Date:** 2026-12-22  

---

## Pre-requisites

- [ ] `RESEND_API_KEY` added to server `.env`
- [ ] `EMAIL_FROM` set (e.g. `noreply@shiftstarter.ca`)
- [ ] `GOOGLE_PLACES_API_KEY` added to server `.env`
- [ ] PM2 restarted after env changes: `pm2 restart shiftstarter-api`

---

## 1. Registration Wizard (Worker)

### 1a. Create a new worker account
1. Go to `dev.shiftstarter.ca`
2. Click "I'm a worker" → Register with a fresh email
3. Confirm email via Supabase Auth
4. After login, you should be redirected to `/register/wizard`

**Verify:**
- [ ] Wizard starts at Step 1 (not blank)
- [ ] Progress bar shows "Step 1 of 14" and 0%

### 1b. Step 1 — Email OTP
1. Click "Send code"
2. Check inbox for branded email from Shift Starter with 6-digit code
3. Enter code in the segmented digit boxes

**Verify:**
- [ ] Email arrives via Resend (not just console log)
- [ ] 6 separate digit boxes, paste works
- [ ] Wrong code shows "That code is not right"
- [ ] Correct code advances to Step 2
- [ ] Progress bar updates to weighted %

### 1c. Step 2 — Province
1. Tap a province bubble (e.g. Ontario)

**Verify:**
- [ ] All 13 provinces/territories shown as tap bubbles
- [ ] Single-select (tapping another deselects previous)
- [ ] Minimum 44px touch target on each bubble

### 1d. Step 3 — Role
1. Tap a role (test each path separately)

**Verify:**
- [ ] 4 roles: Pharmacist, Pharmacy Technician, Pharmacy Assistant, Intern/Student
- [ ] Single-select

### 1e. Step 4 — Legal Declarations
1. Answer all yes/no questions

**Verify:**
- [ ] Q1-Q3 appear for all roles (eligible to work, criminal conviction, liability insurance)
- [ ] Q4 branches by role:
  - Pharmacist/Technician → "Is your licence active and in good standing?"
  - Student → "Are you currently enrolled in a CCAPP-accredited program?"
  - Assistant → "Do you have at least 6 months of pharmacy assistant experience?"

### 1f. Step 5 — Licence / School / Experience (role-branched)

**For Pharmacist/Technician:**
- [ ] Licence number field
- [ ] Licensing body field
- [ ] Province dropdown

**For Student:**
- [ ] School bubble list (10 PharmD universities or 22 Tech colleges based on role)
- [ ] "Other / not listed" option
- [ ] Program picker (PharmD, BScPhm, or Pharmacy Technician)
- [ ] Expected graduation year bubbles

**For Assistant:**
- [ ] Years of experience field
- [ ] No licence fields shown

### 1g. Step 6 — Home Area
1. If Google Places API key is set: type an address

**Verify:**
- [ ] Autocomplete dropdown appears with Canadian addresses
- [ ] Selecting an address fills city, province, postal code automatically
- [ ] "Or enter address manually" link works
- [ ] Without API key: manual entry with 60 Canadian cities autocomplete

### 1h. Steps 7-9 — Skills, Software, Languages
1. Tap to select, use search to filter

**Verify:**
- [ ] Step 7: 26 skills in two groups (Clinical services / Dispensing & operations)
- [ ] Step 8: 38 software systems with search
- [ ] Step 9: 30 languages + "Other" text field
- [ ] All three are skippable
- [ ] Search filters the bubble list

### 1i. Step 10 — Experience
**Verify:**
- [ ] Workplace type bubbles (8 options)
- [ ] Years of experience selector
- [ ] Work type (Full-time, Part-time, Casual, Contract)

### 1j. Step 11 — Availability
**Verify:**
- [ ] Day bubbles (Mon-Sun)
- [ ] Time bubbles (Morning, Afternoon, Evening, Night, Overnight)
- [ ] Travel distance selector
- [ ] Skippable

### 1k. Step 12 — Mobile + CASL
**Verify:**
- [ ] Phone number field
- [ ] SMS consent checkbox (unchecked by default)
- [ ] Email consent checkbox (unchecked by default)
- [ ] CASL consent text matches Bobby's wording and names the sender (legal name and address still needed from him)
- [ ] Neither checkbox required to proceed

### 1l. Step 13 — Documents

**For Licensed roles (Pharmacist/Technician):**
- [ ] ID Front upload slot
- [ ] ID Back upload slot
- [ ] Licence copy upload slot

**For Student/Assistant:**
- [ ] ID Front upload slot
- [ ] ID Back upload slot
- [ ] No licence upload shown

### 1m. Step 14 — Review & Submit
**Verify:**
- [ ] Shows "Step 14 of 14"
- [ ] All answers displayed with section labels
- [ ] Declarations shown with yes/no badges
- [ ] Uploaded documents listed with status
- [ ] Full name field for final confirmation
- [ ] "Submit" button

### 1n. Post-Submit
1. Click Submit

**Verify:**
- [ ] Success message
- [ ] In-app notification: "Registration submitted"
- [ ] Email received: "We got your registration" with status link
- [ ] Worker dashboard shows registration status banner (Pending Review)
- [ ] Cannot apply to shifts yet (VerifiedGate blocks it)

---

## 2. Admin Verification Queue (Super Admin)

1. Go to `dev.admin.shiftstarter.ca`
2. Log in as super admin
3. Navigate to "Verification" in the sidebar

### 2a. Queue Page
**Verify:**
- [ ] Shows the worker you just registered
- [ ] Displays: name, role, province, document count, status
- [ ] Pagination works

### 2b. Detail Page
1. Click on the worker

**Verify:**
- [ ] Full profile displayed (province, role, skills, software, languages, experience, availability)
- [ ] Legal declarations shown with yes/no for each question
- [ ] Uploaded documents listed with "View" button
- [ ] Document viewer opens the actual file

### 2c. Approve
1. Click "Approve"

**Verify:**
- [ ] Status changes to VERIFIED
- [ ] Worker receives in-app notification: "Registration approved"
- [ ] Worker receives email: "You're verified! $5 bonus credited"
- [ ] $5 appears in worker's Rewards wallet as SIGNUP_BONUS line
- [ ] Worker can now apply to shifts
- [ ] Dashboard banner updates to "Verified"

### 2d. Reject (test with a second worker)
1. Enter a reason, click "Reject"

**Verify:**
- [ ] Status changes to NEEDS_ATTENTION
- [ ] Worker receives in-app notification with reason
- [ ] Worker receives email: "Registration needs attention" with reason
- [ ] Worker can re-submit after fixing

### 2e. Revoke (test after approving)
1. On a verified worker, scroll to "Revoke verification"
2. Enter reason, click "Revoke verification & reverse bonus"

**Verify:**
- [ ] Status changes to REVOKED
- [ ] $5 bonus reversed (REVERSAL line in wallet)
- [ ] Worker receives notification
- [ ] Worker receives email: "Verification status changed"
- [ ] Worker can no longer apply to shifts

---

## 3. Shift Requirements (Org Owner)

1. Log in as a pharmacy owner
2. Go to Shifts → Post a shift

### 3a. Shift Form
**Verify:**
- [ ] "Required skills" chip picker with search (26 skills)
- [ ] "Required software" chip picker with search (38 systems)
- [ ] "Preferred languages" chip picker (30 languages)
- [ ] Selected count shown below each picker
- [ ] Skills/software/languages saved on create

### 3b. Shift Edit
1. Edit an existing shift

**Verify:**
- [ ] Previously selected skills/software/languages pre-filled
- [ ] Can add/remove and save

---

## 4. Worker Shift Search Filters

1. Log in as a verified worker
2. Go to Find Shifts

### 4a. Filter Controls
**Verify:**
- [ ] "Skills" collapsible chip filter
- [ ] "Software" collapsible chip filter
- [ ] "Languages" collapsible chip filter
- [ ] Selected count shown in label
- [ ] Clicking "Search" filters results by selected chips
- [ ] Reset clears all filters

---

## 5. Landing Page

1. Go to `dev.shiftstarter.ca` (logged out)

**Verify:**
- [ ] Dark navy theme with gold accents
- [ ] All 17 sections render (hero, tiles, audience toggle, stats, marquee, how-it-works, rewards, calculator, comparison table, waitlist, FAQ, footer)
- [ ] Countdown timer counting down to Jan 3
- [ ] "Join the waitlist" CTA scrolls to waitlist form
- [ ] Responsive on mobile viewport

---

## 6. Anti-Fraud & Edge Cases

### 6a. Disposable Email
1. Try registering with a disposable email (e.g. `test@mailinator.com`)

**Verify:**
- [ ] OTP send is blocked with error message

### 6b. OTP Rate Limiting
1. Request 6 OTPs within one hour

**Verify:**
- [ ] 6th request blocked with rate limit message

### 6c. Duplicate Licence
1. Submit registration with a licence number already used by a verified worker

**Verify:**
- [ ] Submit blocked with "licence number already exists" message

---

## 7. Accessibility Spot Checks

- [ ] All buttons are at least 44px tall (inspect element)
- [ ] All form inputs are at least 44px tall
- [ ] Tap bubbles are at least 44px tall
- [ ] Tab key navigates through the wizard steps
- [ ] Focus ring visible on keyboard navigation (blue ring)
- [ ] Tap bubbles have `aria-selected` attribute

---

## 8. Email Notifications (requires RESEND_API_KEY)

| Event | Email Subject | Verify |
|---|---|---|
| OTP sent | "[code] is your Shift Starter verification code" | [ ] Received, branded template, 10min expiry note |
| Registration submitted | "Shift Starter — Registration received" | [ ] Received, mentions $5 bonus, has status link |
| Registration approved | "Shift Starter — You're verified! $5 bonus credited" | [ ] Received, green bonus callout, "Find shifts" CTA |
| Registration rejected | "Shift Starter — Registration needs attention" | [ ] Received, red reason box, "Update my registration" CTA |
| Verification revoked | "Shift Starter — Verification status changed" | [ ] Received, reason shown, support email link |

---

## 9. Rewards Wallet

1. Log in as the approved worker
2. Go to Rewards

**Verify:**
- [ ] $5.00 SIGNUP_BONUS line shows as "Welcome bonus — $5 when verified"
- [ ] If balance is $0 (before approval): pending bonus banner visible
- [ ] After revocation: REVERSAL line appears, balance reflects deduction

---

## Sign-off

| Tester | Date | Result |
|---|---|---|
| | | |
