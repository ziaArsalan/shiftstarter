# Brand — ShiftStarter

The product's public identity. UI work (M2+) follows this. Internal identifiers (repo name `pharmacy-staffing`, npm package names) stay as-is to avoid churn — this governs **user-facing** name, domain, logo, and colors.

## Name & domain
- **Product name:** ShiftStarter (stylized "ShiftStarter AI" / "Shift Starter").
- **Domain:** https://shiftstarter.ca
- **Theme:** racing / "fast start" — checkered flag, motion swoosh. Energetic, quick, reliable.

## Logo
- Current logo (from Zia, 2026-12-23): [`docs/brand/shiftstarter-logo.png`](brand/shiftstarter-logo.png), trimmed with a transparent background. The file as supplied is `docs/brand/shiftstarter-logo-original.png`.
- The web apps keep copies in `client/org/public/` and `client/super-admin/public/`, with a square `favicon.png`. The landing page uses `landing/logo.jpg` (white background) on navy.
- Checkered flag on a blue pole + wordmark "Shift / Starter" with an "Rx" accent (it was "AI" before) and a blue speed-swoosh ellipse.
- Use on white/light backgrounds. Keep clear space around it; don't recolor the flag.
- TODO (ask before sourcing): an SVG version and a favicon/app-icon derived from the flag mark.

## Color palette (sampled from the logo)

| Token | Hex | Use |
|---|---|---|
| `brand-navy` | `#0A2A5E` | primary text, headers, "Shift" wordmark |
| `brand-navy-deep` | `#001040` | darkest navy accents |
| `brand-blue` | `#1565E0` | primary action color, links, "Starter" wordmark |
| `brand-azure` | `#2E9BFF` | highlights, speed swoosh, hover/active |
| `brand-ink` | `#0A1F3C` | body text on light |
| `surface` | `#FFFFFF` | background |
| `surface-muted` | `#F3F6FB` | cards, subtle fills |

Primary gradient (swoosh / hero accents): `#1565E0 → #2E9BFF`.
These are wired into [`client/tailwind.config.js`](../client/tailwind.config.js) as `colors.brand.*`.

### Mobile app palette (decided 2026-12-23)

The worker mobile app (`mobile/`) uses the V5.0 mockup colours instead of the table above. The web apps are unchanged. Full token list and usage rules: [plans/MOBILE-UI-UPDATE.md](../plans/MOBILE-UI-UPDATE.md) §3.

| Token | Hex | Use |
|---|---|---|
| `ink` | `#0B0B0F` | text, primary buttons |
| `blue` | `#1D4ED8` | links, progress, booked status |
| `gold` | `#F5B400` | RxRewards, boosts and pending status; a fill with dark text, never gold text on white |
| `red` | `#D92D20` | emergency, errors, unread counts |

## Voice
Fast, confident, no-nonsense. "Get your shift started." Speaks to busy pharmacists and pharmacies who want to fill/find shifts quickly.

## Accessibility
- `brand-navy` / `brand-ink` on white meet AA for body text.
- `brand-blue` (`#1565E0`) on white is AA for large text / UI; for small text prefer navy. Never place `brand-azure` text on white for body copy (low contrast) — use it for accents/large elements only.
