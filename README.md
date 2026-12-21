# ShiftStarter — Pharmacy Staffing Marketplace

**ShiftStarter** ([shiftstarter.ca](https://shiftstarter.ca)) is a web platform connecting pharmacists/workers with pharmacies & employers. Workers find and apply for shifts; pharmacies post shifts, review applications, manage bookings, message workers, and handle payments.

Brand: [docs/BRAND.md](docs/BRAND.md).

## Stack
React + Vite + Tailwind (client) · Node + Express (server) · PostgreSQL + Prisma · JWT + RBAC · Stripe.

## Structure
```
server/              Express API + Prisma            (dev: http://localhost:4000, API at /api/v1)
client/shared/       Source-only UI/auth/lib code used by both web apps (@shared alias)
client/org/          Workers + pharmacies web app    (dev: http://localhost:5173)
client/super-admin/  Super-admin portal              (dev: http://localhost:5174)
mobile/              Expo app (scaffold — not functional yet)
docs/                Architecture, workflow, standards
```

## Getting started
<!--
`install:all` installs the mobile app with `--legacy-peer-deps`. expo-router@58 pulls in
@radix-ui/react-tabs, which peer-requires react@^19.3.1, but Expo 58 pins react at 19.3.0.
This is a known upstream peer-range mismatch (not a real incompatibility), so we tell npm to
ignore it for the mobile workspace only. Revisit when Expo bumps its pinned react.
-->
Requires Node 22+ and npm 10. Run everything from the repo root.

```bash
# 1. Install. Order matters: server, then client/shared BEFORE client/org and
#    client/super-admin (Vite resolves @shared imports from client/shared/node_modules),
#    then mobile with --legacy-peer-deps.
npm run install:all

# 2. Env files — one per app; copy each example and fill in. Never commit a .env.
cp server/.env.example            server/.env
cp client/org/.env.example        client/org/.env
cp client/super-admin/.env.example client/super-admin/.env
cp mobile/.env.example            mobile/.env       # only if you run the mobile app

# 3. Database schema (local/staging DB only — check DATABASE_URL first)
npm --prefix server run prisma:migrate

# 4. Run — one terminal each
npm run dev:server   # API        http://localhost:4000/api/v1
npm run dev:org      # org app    http://localhost:5173
npm run dev:admin    # admin app  http://localhost:5174
npm run dev:mobile   # Expo (optional)
```

`CLIENT_ORIGIN` in `server/.env` is a **comma-separated list** of the browser origins allowed by
CORS — it must include both web apps, e.g. `http://localhost:5173,http://localhost:5174`.
Full env reference, mobile notes and checks: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Working with Claude Code
Milestone-based workflow. See [CLAUDE.md](CLAUDE.md). Run a milestone with `/start`, `/start M2`, or `/start M2 --skip-qa`.

## Status
**M1 — Planning & Architecture: complete.** See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [server/prisma/schema.prisma](server/prisma/schema.prisma), and [MILESTONES.md](MILESTONES.md).
