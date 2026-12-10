# IMVU Volunteers Hub

One site for VU volunteers, on the Cloudflare free plan:

- `/` – Volunteer Hub: Home, Calendar, Upcoming, Moderators, Storytellers, Requests.
- `/design/` – Design Hub, for designers only (checked on the server).

Everyone logs in once with Discord. Data lives in Cloudflare D1 (`DB`) and files in Cloudflare KV (`FILES`).

## Layout
- `public/` – the pages (Cloudflare Pages serves these).
- `functions/` – the server routes (`/api/*`, `/_blob/*`), which call into `src/`.
- `src/lib/` – login, permissions, Design Hub workflow, Volunteer Hub data, push alerts.
- `migrations/` – the database tables (created automatically on first use).

## Settings
Non-secret settings have defaults in `src/lib/env.js`; any can be overridden with a Cloudflare variable.
The people and role IDs have no defaults and must be set as Cloudflare variables: `DISCORD_ROLE_IDS`, `ADMIN_DISCORD_IDS`, `VOLUNTEER_ROLE_IDS`, `VH_OWNER_IDS`, `VH_ADMIN_IDS`, `VH_ADMIN_ROLE_IDS` (the Program Coordinator role) and `GUEST_DISCORD_IDS`.
The only secret is `DISCORD_CLIENT_SECRET`. Reminders run hourly via `/api/cron` (or when someone uses the site).

## Backup
Every hour (with the reminders), new photos and artwork are copied from KV to the private R2 bucket `vu-hub-backup` (binding `BACKUP`), under `files/`. Copies of images still on the site are always kept. When an image is deleted from the site, its copy is kept for 90 days, then removed automatically.
Once a day each database table is saved as JSON under `db/<date>/`, and the last 30 days are kept. Login sessions are left out.
The bucket stays private: no public access and no custom domain. To restore an image, download it from the bucket in the Cloudflare dashboard.

## Local test
`npx wrangler pages dev public` with a `.dev.vars` file containing `SESSION_SECRET=…` and `SITE_URL=http://localhost:8788`.

## Cloudflare Pages setup (done once)
- Project `imvu-volunteers-hub`, production branch `cloudflare`, build output `public`, no build command.
- Database (D1) `vu-hub` and file storage (KV) `vu-hub-files` are bound in `wrangler.toml`.
- Secret `DISCORD_CLIENT_SECRET` is set in the Cloudflare dashboard.
- Discord redirect: `https://imvu-volunteers-hub.pages.dev/api/callback`.

## Database library

`src/vendor/drizzle.js` is a ready-made copy of drizzle-orm, so Cloudflare needs no `npm install`.
After changing which drizzle functions are used, update `tools/drizzle-entry.js` and run `npm run vendor`.
