# Server plan: separate dev and live, then release M4

**Status:** approved by Zia on 2026-12-23, including S1 to S3. Part A is next; each later part and every live restart still needs its own yes. Written 2026-12-23 from read-only checks of the server.
**Part of:** [MILESTONE-4.md](MILESTONE-4.md), Phase 0, steps 2 and 3.

## 0. Progress
**2026-12-23, Part A settings and restart done.** The live file has a working password and all four settings; the live API was restarted at 16:06 UTC and is healthy. The warning in section 1 no longer applies.

**Found and fixed the same day:** the live database was empty (no tables, no storage). With Zia's approval it now has the first 9 migrations (the ones the live code uses), 83 pharmacy chains, the reward policy, the super admin and both storage buckets (`credentials` private, `brand-assets` public). The live API reads all 27 models and the super admin can sign in. The 3 newer migrations stay for Part E.

**Still to do:** Zia tests sign-in and sign-up on the live site; change the super-admin password, which is the same as dev's.

**2026-12-23, Part C done.** Dev runs from `/var/www/shiftstarter-dev` on `M4` (`6579f41`) with its own settings and all 12 migrations; 2 GB swap added; the old `ecosystem.config.cjs` now lists live only. The dev web apps were built from `f27414d` plus the uncommitted logo change. The dev database was backed up first to `~/ShiftStarter-backups` on Zia's Mac (PostgreSQL 17) and a restore matched every row count; the 5 uploaded files in Supabase Storage are not in it. pm2 and nginx copies from before the switch are in `/root/shiftstarter-backups`.

**2026-12-23, Part E done.** Zia approved releasing before the Part D tests, because live had no workers, organizations or bookings. Live now runs `main` (`38384df`) from `/var/www/shiftstarter-live` with its own `.env` and all 13 migrations; both live web apps are served from that folder. The live database was backed up first to `~/ShiftStarter-backups` on Zia's Mac and a restore matched every table. Dev was not restarted. Payments are off (no Stripe keys).

**Way back:** the old folder `/var/www/shiftstarter` is untouched. Copies of the pm2 list, `ecosystem.config.cjs` and nginx `conf.d` from before the switch are in `/root/shiftstarter-backups` (`*-before-live-split*`).

**Next:** Part D tests, now on dev and live, then Part F.

## 1. Read this first: do not restart the live site

The live API is still running on settings it loaded on Dec 22 at 14:05. Its file, `server/.env.production`, was changed at 15:35 and no longer works:

| Setting | In the file now | What a restart would do |
|---|---|---|
| `PORT` | Missing | The API tries port 4000, which dev already uses, and stops. nginx looks for it on 4001. |
| `DATABASE_URL`, `DIRECT_URL` | Login rejected (P1000) | No database |
| `CLIENT_ORIGIN` | Missing | The browser blocks the live website from using the API |
| `NODE_ENV` | Missing | Runs in development mode, which opens the test-payment route to admins and can show sign-up codes on the page |

**Until Part A is done, avoid:** `pm2 restart all`, `pm2 restart shiftstarter-api-prod`, `pm2 reload`, rebooting the server, and `git pull` or a build in `/var/www/shiftstarter`. A reboot counts as a restart, because pm2 starts both APIs at boot. Ubuntu is currently asking for a reboot to finish its updates. Automatic reboots are not turned on, so leave it until Part A is done.

The old settings exist only inside the running program. Once it stops, they are gone.

## 2. How the server is set up today

| | Dev | Live |
|---|---|---|
| Sites | `dev.` and `dev.admin.shiftstarter.ca` | `shiftstarter.ca`, `admin.shiftstarter.ca` |
| API | `dev.api.`, port 4000, pm2 `shiftstarter-api` | `api.`, port 4001, pm2 `shiftstarter-api-prod` |
| Folder | `/var/www/shiftstarter` | **the same folder** |
| API build | `server/dist` | **the same build** |
| Web builds | `client/*/dist` | `client/*/dist-prod` |
| Settings | `server/.env` | `server/.env.production` |
| Database | Its own; 9 migrations applied, 3 to run | Its own; could not be checked |

- **Memory:** 961 MB, no swap. A build on the server could run out of memory and stop the live API.
- **Disk:** 19 GB free.
- **Settings leak across:** Prisma also reads `server/.env`, so any setting missing from the live file is filled from dev's.
- **Settings files are readable by every user on the server** (mode 644).
- **No backups were found on the server.** Check Supabase for its own.

## 3. Where we end up

| | Dev | Live |
|---|---|---|
| Folder | `/var/www/shiftstarter-dev` | `/var/www/shiftstarter-live` |
| Settings | its own `server/.env` | its own `server/.env` |
| Code | branch being tested | `main` only |

The old folder stays untouched as the way back, and is removed later with approval. Each folder has one settings file, so nothing can leak between them.

## 4. Steps

**Who:** "Zia" steps involve settings or passwords, which Claude must not read or edit. "Claude" steps each need a yes first.

### Part A: Make the live site safe to restart
| # | Who | Step | Check |
|---|---|---|---|
| A1 | Zia | Sign in on `shiftstarter.ca` and open a page with data | If it fails, the live site is already broken: do Part A at once |
| A2 | Zia | Copy the settings file (below), then edit it: correct `DATABASE_URL` and `DIRECT_URL` from the **live** Supabase project, and add the three missing settings | A3 |
| A3 | Claude | Read-only: test both logins, check setting names, list applied migrations | Both logins work; `PORT` is 4001; database differs from dev |
| A4 | Claude | At a quiet time, restart **only** `shiftstarter-api-prod`. No code changes. | `/health` is OK, Zia can sign in, `/api/v1/dev/x` still gives 404 |

A2, on the server:
```bash
cd /var/www/shiftstarter/server && install -d -m 700 /root/shiftstarter-backups && cp -p .env .env.production /root/shiftstarter-backups/ && nano .env.production
```
```
NODE_ENV=production
PORT=4001
CLIENT_ORIGIN=https://shiftstarter.ca,https://admin.shiftstarter.ca
APP_BASE_URL=https://shiftstarter.ca
```
If the Supabase database password must be reset to get a working login, the running site loses its database at that moment. Do A2 to A4 together in that case.

**If A4 fails:** the old in-memory settings cannot be brought back. Fix the file and restart again. This is why A3 must pass first.

### Part B: Back up
| # | Who | Step | Check |
|---|---|---|---|
| B1 | Zia | In both Supabase projects, look under Database > Backups | Note the newest backup and how long they are kept |
| B2 | Zia, commands from Claude | Dump both databases to the Mac with `pg_dump` 17. The Mac has version 14, which refuses a newer server (dev is 17.11), so `postgresql@17` must be installed first. | Files are not empty; `pg_restore --list` reads them |
| B3 | Claude | Restore the live dump into a throwaway local database | Row counts match the live ones |
| B4 | Zia | Copy the uploaded documents from Supabase Storage. A database dump does not include them. | File count matches |
| B5 | Claude | Archive the old folder and the nginx and pm2 settings to `/root/shiftstarter-backups` | Archive lists correctly |

The dumps hold workers' personal details. Keep them out of the project folder, cloud drives and chat, and delete them once they are no longer needed.

### Part C: Give dev its own folder
Live is not restarted in this part.

| # | Who | Step | Check |
|---|---|---|---|
| C1 | Claude | Add a 2 GB swap file | `free -m` shows it; live `/health` is OK |
| C2 | Claude | Clone the repo to `/var/www/shiftstarter-dev` on branch `M4` | Commit matches GitHub |
| C3 | Zia | Copy dev's settings: `install -m 600 /var/www/shiftstarter/server/.env /var/www/shiftstarter-dev/server/.env`, then add `PORT=4000` | Claude checks names only |
| C4 | Claude | In the new folder: `npm ci`, `prisma generate`, `npm run build` | `server/dist/index.js` exists |
| C5 | Claude | Copy the current dev web builds across, so the site has something to serve | Both `index.html` files exist |
| C6 | Claude | After B2 for dev: run `npx prisma migrate deploy` from the new `server` folder | 12 migrations, none unfinished |
| C7 | Claude | Move pm2's `shiftstarter-api` to the new folder, take dev out of the old `ecosystem.config.cjs`, then `pm2 save` | Dev `/health` is OK; live's start time has not changed |
| C8 | Claude | Point the two dev nginx sites at the new folder; `nginx -t`, then reload | Dev and live sites all load |
| C9 | Claude | Build the web apps on the Mac and upload them with `deploy.sh` (needs `ADMIN_DOMAIN=dev.admin.shiftstarter.ca`; Zia supplies the dev `VITE_*` values) | The script ends with `DEPLOY OK` |

**Way back:** point pm2 and nginx at the old folder again. The migrations only add things, so the old code still runs with them.

### Part D: Test on dev
- [ ] A sign-up code email really arrives
- [ ] [M3-FEEDBACK-VERIFICATION.md](../qa/M3-FEEDBACK-VERIFICATION.md) passes
- [ ] A consent record shows the visitor's real IP address, not `127.0.0.1`
- [ ] Booking confirmed and cancelled emails arrive. **Dev sends real email**, so use only addresses you own.
- [ ] A document uploads to Supabase Storage and an admin can open it
- [ ] Stripe test mode, when Bobby sends test keys. The release can go ahead without it, because payments stay off until keys are added.

### Part E: Release to live
Only after Parts A to D pass, and with a separate yes for this release.

| # | Who | Step | Check |
|---|---|---|---|
| E1 | Zia and Claude | Fresh live backup (repeat B2) | As B2 |
| E2 | Claude | Clone `main` to `/var/www/shiftstarter-live`; install and build there | Same commit as tested on dev |
| E3 | Zia | Copy `.env.production` to `/var/www/shiftstarter-live/server/.env` with mode 600 | Claude repeats the A3 checks |
| E4 | Claude | Copy the live web builds (`dist-prod`) into the new folder as `dist` | Both `index.html` files exist |
| E5 | Claude | Read-only: list pending migrations, and check for bookings with two charges, which would block the payments migration | None found |
| E6 | Claude | At a quiet time: run `npx prisma migrate deploy` in the new `server` folder | None unfinished |
| E7 | Claude | Switch pm2's `shiftstarter-api-prod` to the new folder, then `pm2 save` | `/health` is OK; `/api/v1/dev/x` gives 404 |
| E8 | Claude | Point the live nginx sites at the new folder and reload, then upload the new web builds with `deploy.sh` (live domains, `API_PORT=4001`, `PM2_APP=shiftstarter-api-prod`) | `DEPLOY OK` |
| E9 | Zia | Sign in as each role; sign up with a real email address | All work |

**What visitors see:** a short API interruption at E7. Between E7 and the end of E8 the old website talks to the new API, and sign-up can fail on the changed steps, so run them back to back.

**Way back:** switch pm2 and nginx to the old folder. Leave the migrations in place. Restore the database only if data is damaged, because a restore loses everything entered since the backup.

### Part F: Afterwards
- Ask workers who already registered to confirm their criminal-conviction answer, because the old form forced a "Yes".
- Ask workers who were sent back before the release to upload their documents again.
- Correct the default server details in `deploy.sh`'s help text, which says there is no admin site.
- Do the pending Ubuntu reboot at a quiet time, then check that both sites come back.
- After a week without problems, ask before removing the old folder and local dumps.

## 5. Rules for every step
- One approval covers one part. Part E and every live restart need their own.
- Never run `prisma migrate dev`, `migrate reset` or `db push` on the server.
- One older migration (the broken one fixed in M3) differs from the copy already applied. `migrate deploy` does not run it again. If it reports an error, stop; do not use `migrate resolve` without asking.
- Never use `pm2 restart all`. Name the app.
- If a check fails, stop and go back. Do not continue to the next step.

## 6. Decisions for Zia
S1 to S3 approved as recommended (2026-12-23). S4 is open.

| # | Question | Recommendation |
|---|---|---|
| S1 | New folder for live too, or update the old one in place? | **New folder.** Installing packages under a running API is risky, and the old folder gives a fast way back. |
| S2 | Add 2 GB of swap? | **Yes.** It uses disk only. A larger server costs more and isn't needed yet. |
| S3 | Install `postgresql@17` on the Mac for backups? | **Yes.** It sits beside version 14 and doesn't replace it. |
| S4 | When is the quiet time for A4 and E7? | Zia to choose with Bobby |

## 7. Not checked
- Whether the live site can reach its database right now (A1).
- The live database's version, migrations and data, because its login is rejected.
- Supabase backups and storage.
