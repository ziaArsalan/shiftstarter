# M3 Feedback — Registration Redesign Plan

Branch: `M3-feedback-registration-redesign`
Source: Bobby's Dec 20 feedback (4 documents, ~110 pages)
Target: January 3, 2027

## Phase 1 — DB Schema & Enums (foundation)

Everything else depends on this.

### Schema changes to `WorkerProfile`
- Add: `province`, `licensingBody`, `licensingBodyProvince`
- Add: `licenceExpiry DateTime?`
- Add: `skills String[]` (array of skill IDs)
- Add: `knownSoftware String[]` (array of software IDs)
- Add: `languages String[]` (array of language IDs)
- Add: `languageOther String?` (free text for "Other")
- Add: `experiencePlaces String[]` (array of place type IDs)
- Add: `experienceYears Int?`, `experienceMonths Int?`
- Add: `workType String[]` (e.g. ["PART_TIME", "FULL_TIME"])
- Add: `availabilityDays String[]`, `availabilityTimes String[]`
- Add: `travelDistanceKm Int?`
- Add: `smsConsent Boolean @default(false)`
- Add: `smsConsentAt DateTime?`
- Add: `smsConsentVersion String?`
- Add: `emailConsent Boolean @default(false)`
- Add: `emailConsentAt DateTime?`
- Add: `registrationStep Int @default(0)`
- Add: `registrationStatus RegistrationStatus @default(STARTED)`
- Add: `referralCode String?`
- Remove: `hourlyRateExpectation`, `bio`
- Rename: `state` → keep but also add `province` for the Canadian province code

### New enum: `RegistrationStatus`
```
STARTED → IN_PROGRESS → SUBMITTED → PENDING_REVIEW → VERIFIED → NEEDS_ATTENTION → REJECTED
```

### Extend enum: `CredentialType`
Add: `ID_FRONT`, `ID_BACK`, `PROFILE_PHOTO`, `ENROLMENT_PROOF`

### Add `Credential.rejectionReason String?`

### New model: `LegalDeclaration`
```prisma
model LegalDeclaration {
  id              String   @id @default(cuid())
  workerId        String
  questionKey     String   // e.g. "eligible_to_work", "criminal_conviction", "liability_insurance", "licence_good_standing"
  questionVersion String   // e.g. "v1-dec2026"
  questionText    String   // exact wording shown
  answer          Boolean
  attestedAt      DateTime
  ipAddress       String?
  userAgent       String?
  
  worker WorkerProfile @relation(fields: [workerId], references: [id], onDelete: Cascade)
  
  @@unique([workerId, questionKey])
  @@index([workerId])
}
```

### New model: `EmailOtp`
```prisma
model EmailOtp {
  id        String   @id @default(cuid())
  profileId String   @db.Uuid
  codeHash  String   // bcrypt hash, never stored plain
  expiresAt DateTime
  attempts  Int      @default(0)
  verified  Boolean  @default(false)
  createdAt DateTime @default(now())
  
  profile Profile @relation(fields: [profileId], references: [id], onDelete: Cascade)
  
  @@index([profileId])
}
```

### Extend `RewardTransactionType` enum
Add: `SIGNUP_BONUS`

### Seed: 85 pharmacy chains
Replace current chain data with Bobby's 85-chain list + province mappings.

---

## Phase 2 — Server API Endpoints

### Registration wizard endpoints
- `POST /api/registration/otp/send` — send 6-digit OTP to email
- `POST /api/registration/otp/verify` — verify OTP code
- `PATCH /api/registration/step/:step` — save one step's data (auto-save)
- `GET /api/registration/progress` — get current step, %, saved answers
- `POST /api/registration/submit` — final submit (validates all required fields per role)

### Legal declarations
- `POST /api/registration/declarations` — save Yes/No answers with attestation

### Credential slots
- `POST /api/credentials/upload` — upload with type (ID_FRONT, ID_BACK, LICENSE, PROFILE_PHOTO, ENROLMENT_PROOF)
- Server validates: ID_FRONT + ID_BACK required for all; LICENSE required for Pharmacist/Technician only

### Admin verification queue (super-admin)
- `GET /api/admin/verification-queue` — list workers pending review
- `GET /api/admin/verification/:workerId` — view worker's docs, declarations, fraud flags
- `POST /api/admin/verification/:workerId/decide` — approve/reject with reason
- Approve → credit $5 signup bonus (idempotent, one per person)
- Reject → set status NEEDS_ATTENTION, notify worker

### Signup bonus
- Extend existing reward system: new transaction type SIGNUP_BONUS
- Credit on admin verification, reverse on revocation
- One per verified person (unique constraint)

### Chain picker
- `GET /api/chains?province=ON&search=whole` — search with province filter
- `GET /api/chains/popular/:province` — top 12 by province

---

## Phase 3 — Frontend: Registration Wizard

Replace `OnboardingPage` + `ProfilePage` with a multi-step wizard.

### Shared components to build
- `ProgressBar` — weighted % bar with "Step X of 13" and "X% complete"
- `TapBubble` / `BubbleGrid` — single/multi-select tap bubbles, searchable
- `StepLayout` — one-question-per-screen layout with Back, Continue, progress bar

### 13 Registration Steps
1. **Verify email** — 6-digit OTP, segmented input boxes
2. **Province** — 13 tap bubbles
3. **Role** — 4 large tap cards + optional referral code
4. **Legal declarations** — 4 Yes/No bubble questions (role-adapted)
5. **Licence** — licensing body auto-filled by province, type number (Pharmacist/Technician only); school/program for Student; experience for Assistant
6. **Home area** — Google Places autocomplete
7. **Skills** — tap bubbles, Clinical + Dispensing groups, searchable, skippable
8. **Known software** — 38 exact systems, searchable, skippable
9. **Languages** — ~30 bubbles + Other, skippable
10. **Experience** — workplace type bubbles + years/months picker + work type
11. **Availability & travel** — day/time bubbles + distance picker, skippable
12. **Mobile number** — typed + CASL consent checkbox
13. **Documents** — ID front, ID back, licence (role-based), profile photo
14. **Review & submit** — all answers listed with Edit links

### Auto-save
- Each step saves on Continue (and on tap for bubbles)
- Resume on return: redirect to first incomplete step

---

## Phase 4 — Admin Verification Queue (super-admin app)

### New page in `client/super-admin`
- List of workers in SUBMITTED/PENDING_REVIEW status
- Detail view: ID front/back side-by-side, licence, legal declarations, fraud flags
- Approve/Reject buttons with reason picker
- Approve → credits $5 bonus automatically
- Audit log of all decisions

---

## Phase 5 — Chain Picker Redesign

### Replace chain dropdown with search-first picker
- Search box (matches from 2 chars, accent-insensitive)
- "Popular in [province]" logo grid (max 12)
- Collapsed category browse (Drugstore, Grocery & mass, Independent banners, LTC & specialty)
- Independent + Other always pinned
- Seed 85 chains with province mappings

---

## Phase 6 — Privacy, Gating & Polish

- Apply gate: only verified workers can apply for shifts
- Privacy matrix: ID/legal/address never visible to owners/managers (API-level enforcement)
- Profile page shows same bubble UI for editing after registration
- Notification events for registration milestones (OTP, docs approved/rejected, bonus credited/reversed)

---

## Build Order

```
Phase 1 (schema)  →  Phase 2 (API)  →  Phase 3 (wizard UI)
                                      →  Phase 4 (admin queue)
                                      →  Phase 5 (chain picker)
                  →  Phase 6 (gating/privacy/polish)
```

Phases 3, 4, 5 can partially overlap once the API is in place.

---

## Out of Scope (post-Jan 3)

- Full anti-fraud suite (disposable email blocking, duplicate detection, bot checks)
- Save-and-resume email reminders (max 2)
- Drop-off analytics (11 event types)
- Full WCAG AA accessibility audit
- French/Quebec language support
- Licence expiry reminders (60/30/7 days)
- SMS/email sending infrastructure (we build the consent UI, not the sender)
- Student licence-upgrade path
