# TechPulse

Campus tech news, opportunities, and community hub — a live feed of tech news aggregated from ~60 sources, campus-specific announcements, hackathons/internships, and a daily 7 AM email digest, all served from a single Vercel deployment.

## Features

- **Tech News Feed** (`/news`) — deduplicated, ranked stories aggregated from ~60 RSS feeds and NewsAPI, refreshed every 20 minutes.
- **Campus Pulse** (`/campus-pulse`) — admin-published campus announcements and updates.
- **Opportunities** (`/opportunities`) — tech jobs and internships pulled from several keyless job boards, refreshed daily.
- **Open Source** (`/opensource`, feature-flagged) — live GitHub data: good-first-issues and trending repos.
- **Fests & Clubs** (`/fests`, `/clubs`) — campus event and club listings.
- **Daily Email Digest** — an automated 7:00 AM email of the day's top 25 tech stories, sent through Gmail (SMTP, App Password). Visitors subscribe from the homepage by signing in with Google — open to any Google account, and the address is taken from the verified ID token rather than typed in; subscribers live in the `subscribers` table.
- **Admin Portal** (`/campus-admin`) — JWT-authenticated portal for publishing Campus Pulse posts and triggering the digest on demand.
- **Styleguide Extractor** (`/styleguide`) — extracts and previews website design tokens using Context.dev, with CSS, JSON, and Tailwind exports.

See [`admin panel.md`](./admin%20panel.md) for detailed documentation of the admin portal and the daily digest job (schedule, Gmail setup, subscriber flow, troubleshooting).

## Tech stack

- **Frontend**: React 19 + Vite, React Router
- **Backend**: Express 5, running as a single Vercel serverless function (`api/index.js`)
- **Database**: PostgreSQL, over [node-postgres](https://node-postgres.com) — any local, Docker or managed Postgres. Falls back to an in-memory/on-disk store when no database is configured
- **Cache**: Redis (optional — used for API response caching)
- **Email**: Gmail SMTP via [nodemailer](https://nodemailer.com), authenticated with an App Password
- **Scheduled jobs**: Vercel Cron (production) / `node-cron` (local dev)

## Project structure

```
├── Backend/                 # Express API
│   ├── src/
│   │   ├── routes/          # Route definitions, mounted under /api
│   │   ├── controllers/     # Request handlers
│   │   ├── models/          # Data access (SQL + fallback store)
│   │   ├── db/schema.sql    # Tables, indexes and helper functions
│   │   ├── services/        # Fetchers, email, cache, source config
│   │   └── jobs/            # Worker (news ingest) and daily digest
├── frontend/                # React + Vite app
│   └── src/
│       ├── pages/           # One file per route
│       ├── components/      # Shared UI (navbar, ticker, footer, etc.)
│       └── services/        # apiClient.js — all backend calls
├── api/index.js             # Vercel serverless entry point (wraps the Express app)
├── architecture/            # System architecture diagrams (SVG)
└── vercel.json              # Rewrites + cron schedules for production
```

## Getting started

Requires Node 22.x.

```bash
npm install
```

Copy the environment template and fill in your own values:

```bash
cp Backend/.env.example Backend/.env
```

At minimum you'll need a Postgres database (`DATABASE_URL`), plus `GMAIL_USER` and a Gmail App Password (`GMAIL_APP_PASSWORD`) to enable the digest email. For the homepage subscribe button you also need a Google OAuth client ID set as **both** `GOOGLE_CLIENT_ID` (backend) and `VITE_GOOGLE_CLIENT_ID` (frontend) — create an OAuth 2.0 Web application client at [console.cloud.google.com](https://console.cloud.google.com) → APIs & Services → Credentials, and add `http://localhost:5173` plus your production origin to its Authorized JavaScript origins — see `Backend/.env.example` for the required values. Without a database configured, the backend runs on a local on-disk store so the site still works for development.

For local scheduled delivery, copy `Backend/.env.example` to `Backend/.env` (or use the repository-root `.env.local`) and set `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GMAIL_USER`, and `GMAIL_APP_PASSWORD`. Keep `DIGEST_ENABLED=true` and `ENABLE_LOCAL_CRON=true`; the backend scheduler uses `DIGEST_CRON` and `DIGEST_TIMEZONE`, which default to `0 7 * * *` and `Asia/Kolkata`. Start the persistent backend with `npm run start:api` and leave it running. It sends to active subscribers stored in Postgres; it skips delivery if there are no active subscribers. `DIGEST_TO_EMAIL` is optional for an additional operator recipient. Verify Gmail and send one test digest to an address you control with `npm run email:test -- you@example.com --digest`.

For the styleguide extractor, create a Context.dev API key and add `CONTEXT_DEV_API_KEY=...` to the repository-root `.env.local` (copy the single-variable `.env.example` if needed). The backend loads this file server-side; never prefix the key with `VITE_`. In production, configure `CONTEXT_DEV_API_KEY` in the deployment environment. The extractor uses Context.dev's default cache age and its refresh button requests fresh data with `maxAgeMs: 0`. Exports are generated in the browser; applying a theme writes mapped existing CSS variables to this browser's local storage and does not edit the source stylesheet.

### Database

Create the database and its role once:

```bash
sudo -u postgres psql -c "CREATE ROLE techpulse LOGIN PASSWORD 'techpulse';"
sudo -u postgres psql -c "CREATE DATABASE techpulse OWNER techpulse;"
```

Then point `DATABASE_URL` at it:

```
DATABASE_URL=postgres://techpulse:techpulse@localhost:5432/techpulse
```

The backend applies [`Backend/src/db/schema.sql`](Backend/src/db/schema.sql) itself on boot, so there is nothing else to run — the tables, indexes and helper functions are created if they're missing. The file is idempotent, so it is also safe to apply by hand (`psql "$DATABASE_URL" -f Backend/src/db/schema.sql`); set `DB_AUTO_MIGRATE=false` if you'd rather manage the schema that way.

Prefer not to install Postgres locally? `docker compose up` starts one alongside the app — see [`DOCKER.md`](./DOCKER.md).

Then start both the API and the frontend with one command:

```bash
npm run dev       # Express API on :3000 + Vite dev server on :5173
```

The frontend proxies `/api` requests to the local backend during development. If you'd rather run them in separate terminals (or only one of them):

```bash
npm run dev:api   # Express API on :3000
npm run dev:web   # Vite dev server on :5173
```

## Deployment

This repo deploys as a **single Vercel project**: the React app builds to static files, and the entire Express API runs behind one serverless function at `/api/*` (see `vercel.json`'s rewrites). Two scheduled jobs run via Vercel Cron:

| Job | Schedule (UTC) | Purpose |
| --- | --- | --- |
| `/api/cron/ingest` | `0 1 * * *` | Refresh the news feed from all sources |
| `/api/cron/digest` | `30 1 * * *` | Send the daily 7:00 AM IST email digest |

Environment variables must be set separately in the Vercel dashboard (Project → Settings → Environment Variables) — `Backend/.env` is never deployed. `DATABASE_URL` there must point at a Postgres reachable over the network (a managed one such as Neon or RDS, or your own server): a serverless function cannot reach a database on `localhost`, and most managed providers require `PGSSLMODE=require`. Set `VITE_GOOGLE_CLIENT_ID` too — it is read at build time, so the subscribe button stays unconfigured without it. Note: on Vercel's Hobby plan, Cron Jobs fire within a **1-hour flexible window** of the scheduled time, not the exact minute.

For Vercel, configure `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and a strong `CRON_SECRET` in the Production environment. Keep `DIGEST_ENABLED=true`; Vercel invokes `/api/cron/digest` at `01:30 UTC` (07:00 Asia/Kolkata). Vercel Cron runs only on production deployments. Do not set `ENABLE_LOCAL_CRON=true` for serverless deployments; the cron endpoint is the scheduler there.

### Running as a standalone container

TechPulse can also run as a single self-contained Docker image (frontend + API + scheduled jobs all in one process) — see [`DOCKER.md`](./DOCKER.md) for build/run instructions and important notes on not double-running the scheduled jobs if this is deployed alongside the Vercel hosting above.

## License

No license specified — all rights reserved by the repository owner.
