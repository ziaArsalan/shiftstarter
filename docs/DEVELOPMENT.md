# Development Standards & Setup

## Repo layout
```
server/              Node + Express + TypeScript + Prisma   (dev: http://localhost:4000, API at /api/v1)
server/prisma/schema.prisma   — data model (source of truth for the DB)
client/shared/       Source-only UI/auth/lib code, imported by both web apps via the @shared alias
client/org/          React + Vite + Tailwind — workers & pharmacies   (dev: http://localhost:5173)
client/super-admin/  React + Vite + Tailwind — super-admin portal     (dev: http://localhost:5174)
mobile/              Expo app (ADR-016) — scaffold; no feature work until assigned
```
No workspace tooling: each app has its own `package.json` and `node_modules`, driven by root npm scripts.

## Language & tooling
- **TypeScript** everywhere (`strict: true`).
- **ESLint + Prettier** — committed configs; run before QA.
- Node 22, npm 10.
- Package manager: **npm** (no pnpm/yarn).

## Install & run
From the repo root:

```bash
npm run install:all
```
It installs in this order, and the order matters:
1. `server`
2. `client/shared` — **before** the web apps. Shared files live outside each app's root, so Vite
   resolves their bare imports (`react`, `@supabase/supabase-js`, …) from `client/shared/node_modules`.
3. `client/org`, then `client/super-admin`
4. `mobile` with `--legacy-peer-deps` (expo-router's peer range vs. Expo's pinned React — see the
   note in README.md). Root `lint` / `typecheck` / `build` do not cover `mobile/`.

Dev servers, one terminal each:

| Script | App | URL |
|---|---|---|
| `npm run dev:server` | API | http://localhost:4000 (routes under `/api/v1`) |
| `npm run dev:org` | client/org | http://localhost:5173 |
| `npm run dev:admin` | client/super-admin | http://localhost:5174 |
| `npm run dev:mobile` | Expo (`expo start`) | Expo Go / simulator |

## Environment
Each app has its own `.env` (gitignored) and a committed `.env.example` with no secrets. Copy the
example and fill it in. **A local `.env` may point at production** — check `DATABASE_URL` /
`SUPABASE_URL` before running migrations, seeds or QA.

### `server/.env` (validated at startup by `server/src/config/env.ts`; the server exits on a bad value)
| Var | Notes |
|---|---|
| `NODE_ENV` | `development` (default) / `test` / `production` |
| `PORT` | default `4000` |
| `CLIENT_ORIGIN` | **Comma-separated list** of browser origins allowed by CORS. Each entry is trimmed and must be a URL; empty entries (stray commas) are rejected. Default `http://localhost:5173,http://localhost:5174`. Any other origin gets no CORS headers. Mobile needs no entry (native `fetch` has no CORS). |
| `DATABASE_URL` | Supabase Postgres, pooled (pgbouncer, port 6543) |
| `DIRECT_URL` | Supabase Postgres, direct (port 5432) — used by migrations |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | **secret**, server-only; bypasses RLS |
| `SUPABASE_JWKS_URL` | `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json` — verifies access tokens |
| `STORAGE_PROVIDER` | `supabase` (default) or `local` |
| `CREDENTIALS_BUCKET` / `BRAND_ASSETS_BUCKET` | default `credentials` / `brand-assets` |
| `UPLOAD_DIR` | only for `STORAGE_PROVIDER=local` (default `uploads`) |
| `MAX_UPLOAD_MB` | default `10` |
| `EMAIL_PROVIDER` | Who sends the API's own emails (registration codes and updates, organization invitations, ADR-018). `console` (default) **sends nothing**: in development it prints the message and link to the server log; in production it only warns. `resend` sends through Resend. |
| `RESEND_API_KEY` | **secret**; required when `EMAIL_PROVIDER=resend` |
| `EMAIL_FROM` | required when `EMAIL_PROVIDER=resend`, e.g. `ShiftStarter <no-reply@shiftstarter.ca>`. The domain must be verified in Resend (SPF/DKIM DNS records). |
| `EMAIL_REPLY_TO` | optional reply-to address |
| `APP_BASE_URL` | Origin of the org web app; invitation links are built on it. Defaults to the **first** `CLIENT_ORIGIN` entry. Set it explicitly in production. |
| `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` | only used by `npm --prefix server run seed`. The API never reads them: setting them creates no account. Run the seed once per environment (safe to re-run) to create or repair the Supabase Auth user **and** its `Profile` row. |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | set both to switch payments on (ADR-019); test keys outside production. Webhook: `POST /api/v1/webhooks/stripe` |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | the secret of a second Stripe destination, same URL, **thin** payload, for worker accounts: `v2.core.account[requirements].updated` and `v2.core.account[configuration.recipient].capability_status_updated`. Without it, a worker's payout status only refreshes when they open their payouts page |
| `STRIPE_LIVE_APPROVED` | must be `true` before a live key is accepted. Leave empty until tax is settled |
| `STRIPE_SANDBOX_KEY` | never saved: `npm --prefix server run test:stripe` asks for a Stripe **test** key and runs the payment flow against the real Stripe, on the local database |
| `HOURS_AUTO_CONFIRM_HOURS` | hours until a pharmacy's hours confirm automatically (default 24) |

**Invitation email in production** needs all of: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`,
`EMAIL_FROM` on a Resend-verified domain, and `APP_BASE_URL` (the org app origin). Until then
invitations are still saved, but the API answers `delivery.status = "not_sent"` and the Members page
says the email was not sent — nothing is faked. Outside production the response also carries
`devAcceptUrl` so the flow can be tested without a provider; production never returns or logs the link.
These variables are not in `server/.env.example` yet — add them there when the provider is chosen.
Other providers plug in by implementing `EmailProvider` (`server/src/lib/email/types.ts`) and
selecting it in `server/src/lib/email/fromEnv.ts`.

### `client/org/.env` and `client/super-admin/.env`
Only `VITE_*` vars reach the browser. Both apps use the same three:
- `VITE_API_URL` — e.g. `http://localhost:4000/api/v1` (include `/api/v1`)
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — the anon key is safe for the browser

### `mobile/.env`
Only `EXPO_PUBLIC_*` vars are bundled into the app:
- `EXPO_PUBLIC_API_URL` — **must include `/api/v1`**, e.g. `http://localhost:4000/api/v1`.
  On a **real device**, `localhost` is the phone itself: use the dev machine's **LAN IP**
  (e.g. `http://192.168.1.20:4000/api/v1`) and make sure the API is reachable on that interface.
  `localhost` works only in the iOS Simulator (Android emulator: `10.0.2.2`).
- `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`

**Demo APK (Android):** `npm --prefix mobile run build:demo-apk` builds a sideloadable release APK
that talks to the dev VPS API. It ignores `mobile/.env*`; the values it uses and what it needs
(about 10 GB free disk, JDK 17, Android SDK) are in the header of
[mobile/scripts/build-demo-apk.sh](../mobile/scripts/build-demo-apk.sh).
`npm --prefix mobile run check:demo-bundle` is the fast JS-only check.

### Supabase dashboard (not code)
Email confirmation is handled in the UI whether Supabase's **Confirm email** setting is on or off.
When it is on, set **Auth → URL Configuration**: Site URL, and Redirect URLs for each environment's
`<org origin>/onboarding` and `<admin origin>/admin` (e.g. `http://localhost:5173/onboarding`,
`http://localhost:5174/admin`). The confirmation link returns there; `/onboarding` finishes setup
from the sign-up intent saved in `user_metadata`.

## Conventions
- REST API under `/api/v1/*`. JSON request/response. Errors: `{ error: { code, message, details? } }`.
- Validation errors are `422 VALIDATION_ERROR`. `details` is `[{ path, message }]` and `message`
  summarises the first issue (`Validation failed: <path>: <message> (and N more)`). On the client,
  use `applyApiError` (`client/shared/src/lib/formErrors.ts`) to put each detail on its
  react-hook-form field; anything it can't place comes back as a plain-words banner message.
- Optional free-text fields: wrap with `optionalText(...)` (`server/src/lib/validation.ts`) so a
  blank `""` is treated as absent. Exception: PATCH fields where `""` means "clear the value".
- Auth: Supabase Auth issues the session; the API verifies the access token against the project
  JWKS. RBAC middleware enforces roles/capabilities.
- Validation at the boundary (Zod) before hitting services.
- Services/controllers/routes separation on the server; feature-folder structure on the client.
- No new significant dependency without approval (CLAUDE.md rule 1).
- Follow existing patterns; avoid unnecessary refactoring.

## Pre-handoff checks (developer runs before QA)
- From the repo root: `npm run lint`, `npm run typecheck`, `npm run build` (server + client/org +
  client/super-admin) all pass.
- App builds and starts.
