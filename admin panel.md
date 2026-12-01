# Admin Panel - Campus Pulse

Portal URL: **`/campus-admin`** (the old `/admin` path redirects there).

## What Has Been Implemented

The backend now includes a full Admin Portal API for manual news publishing.

1. Admin login using the Campus Pulse credentials below.
2. JWT-protected admin session endpoints.
3. Publish news endpoint for admin-authored news (always under Campus Pulse).
4. Endpoint to fetch only the logged-in admin's published news.
5. Public endpoint for all users to fetch Campus Pulse stories.
6. SQL migration to support username-based admin login and article-to-admin linking.

## Admin Credentials

- Username: `crisprisbest`
- Password: `1234`

These are read from `ADMIN_USERNAME` / `ADMIN_PASSWORD` in `Backend/.env`, with
the same values compiled in as defaults so the portal works on a fresh clone.
Change both to rotate the login.

Login works with or without a database: the backend checks `admin_users` first
and falls back to the env credentials. On the first login attempt the
env-configured admin is also given an `admin_users` row (with an unusable
random password hash) so that the posts it publishes can be attributed —
that account always authenticates against the env vars, never the database.

To add a real database-backed admin, whose password is bcrypt-hashed by
Postgres:

```bash
psql "$DATABASE_URL" -c "SELECT upsert_admin_user('username', 'email@example.com', 'password', 'Full Name');"
```

## Admin API Endpoints

Base path: `/api/admin`

### 1) Login Admin

- Method: `POST`
- URL: `/api/admin/login`
- Auth required: `No`
- Body:

```json
{
  "username": "crisprisbest",
  "password": "<ADMIN_PASSWORD from Backend/.env>"
}
```

- Success response:

```json
{
  "token": "<jwt-token>",
  "admin": {
    "id": "<uuid>",
    "username": "crisprisbest",
    "email": "crisprisbest@campuspulse.local",
    "role": "admin"
  }
}
```

### 2) Get Logged-In Admin Profile

- Method: `GET`
- URL: `/api/admin/me`
- Auth required: `Yes`
- Header:

```http
Authorization: Bearer <jwt-token>
```

### 3) Publish News (Admin)

- Method: `POST`
- URL: `/api/admin/news`
- Auth required: `Yes`
- Header:

```http
Authorization: Bearer <jwt-token>
```

- Body:

```json
{
  "title": "Campus Placement Drive 2026",
  "description": "Top companies visiting campus next week.",
  "url": "https://campuspulse.example/news/placement-drive-2026",
  "sourceName": "Campus Pulse Admin",
  "imageUrl": "https://example.com/image.jpg",
  "mainImage": "https://example.com/main-image.jpg",
  "publishedAt": "2026-04-13T10:30:00Z"
}
```

- Required fields: `title`, `description`, `url`
- Optional fields: `sourceName`, `imageUrl`, `mainImage`, `publishedAt`
- Category behavior: Always stored as `campus-pulse` so every admin post appears in the Campus Pulse section.

### 4) Get My Published News

- Method: `GET`
- URL: `/api/admin/news?limit=20&offset=0`
- Auth required: `Yes`
- Header:

```http
Authorization: Bearer <jwt-token>
```

### 5) Public Campus Pulse Stories (All Users)

- Method: `GET`
- URL: `/api/stories/campus-pulse?limit=20&offset=0`
- Auth required: `No`
- Purpose: Returns all stories under the Campus Pulse section, including admin-published stories.

## Database schema

The whole schema lives in [`Backend/src/db/schema.sql`](Backend/src/db/schema.sql):
`stories`, `articles`, `sources`, `story_clicks` and `admin_users`, plus their
indexes and two helper functions (`refresh_story_sources_count`,
`upsert_admin_user`). The backend applies it on boot, and it is written to be
idempotent so re-running it changes nothing.

(The older numbered migration files were removed from the repository because
they seeded demo credentials in plaintext. They are not needed: this one file
is the whole schema.)

A database is optional for the portal to function - with none configured,
posts are stored in `Backend/.cache/local-store.json` instead.

## Backend Files Added/Updated

### Added

- `Backend/src/middleware/adminAuth.js`
- `Backend/src/controllers/adminController.js`
- `Backend/src/routes/adminRoutes.js`
- `admin panel.md`

### Updated

- `Backend/src/models/adminService.js`
- `Backend/src/routes/index.js`

## Notes

1. JWT secret uses `ADMIN_JWT_SECRET` if configured; otherwise a testing fallback secret is used.
2. For production, always set a strong `ADMIN_JWT_SECRET` in environment variables.
3. News cache is invalidated automatically when admin publishes a new article, so
   a published post shows up in Campus Hub on the next page load.
4. A publish that is rejected as a duplicate URL cleans up the story row it
   created, so Campus Pulse never shows a bulletin with no content behind it.
5. Admin posts are written to disk immediately and are never evicted by the
   news-feed cap, so they survive a backend restart.

---

# Daily Tech News Digest (7 AM email)

An automated email of the day's tech news, sent through Gmail, to everyone
who subscribed from the homepage plus the optional operator address.

## Schedule

- Runs at **07:00 Asia/Kolkata**, every day (`DIGEST_CRON`, `DIGEST_TIMEZONE`
  locally; on Vercel the schedule lives in `vercel.json`'s `crons` instead).
- Registered in `Backend/src/jobs/scheduler.js`; the job lives in
  `Backend/src/jobs/dailyDigest.js`.
- Locally, the backend process must be running for the cron to fire.

## Subscribing (homepage)

The homepage digest card shows a **Sign in with Google** button instead of an
email field. Google Identity Services returns a signed ID token which the
frontend posts to `POST /api/subscribe` as `{ "credential": "<ID token>" }`.

`Backend/src/services/googleAuth.js` verifies that token locally — RS256
signature against Google's cached JWKS, plus issuer, audience
(`GOOGLE_CLIENT_ID`) and expiry — and only then is the `email` claim trusted.
A request with a missing, forged or expired token is rejected with a 401, and
an unverified Google email with a 401 as well. There is no typed-email path,
so nobody can sign up an address they don't own.

Signups are open to **any** Google account; the old `@iiitn.ac.in`
restriction is gone. Verified addresses go into the `subscribers` table
(`Backend/src/models/subscribersService.js`) along with the Google display
name and account id.

`POST /api/subscribe/unsubscribe` (or `GET /api/subscribe/unsubscribe?email=...`)
sets `is_active = false` rather than deleting the row, so signup history
survives and a later re-subscribe is recognised as a return rather than a
first signup. Unsubscribing an address that was never subscribed succeeds
quietly — answering differently would reveal who is on the list.

### Setup

Create an OAuth 2.0 **Web application** client at
[console.cloud.google.com](https://console.cloud.google.com) → APIs &
Services → Credentials. Add every origin the site is served from
(`http://localhost:5173` for dev, plus production) under *Authorized
JavaScript origins*. No client secret and no redirect URI are needed — this
flow only uses an ID token. Set the resulting client ID as both
`GOOGLE_CLIENT_ID` (backend) and `VITE_GOOGLE_CLIENT_ID` (frontend); if the
frontend one is missing the card shows a configuration warning instead of the
button.

Recipients for the 07:00 send are every active subscriber plus
`DIGEST_TO_EMAIL` (if set), deduplicated. Recipient addresses ride in `Bcc`
(with one address as the visible `To`) so they are never exposed to each
other. See `Backend/src/jobs/dailyDigest.js:getRecipients`.

## Required setup — Gmail App Password

The digest sends over Gmail's SMTP server as `GMAIL_USER`, authenticated with
an **App Password**: a 16-character credential scoped to one application,
separate from the account password.

1. Turn on **2-Step Verification** for the account
   (<https://myaccount.google.com/security>) — App Passwords are unavailable
   without it. On a Workspace account (`@iiitn.ac.in`), an administrator must
   also leave App Passwords enabled for the domain.
2. Open <https://myaccount.google.com/apppasswords>, name it (e.g.
   "TechPulse digest") and copy the generated password.
3. Put both values in `Backend/.env`:

   ```
   GMAIL_USER=bt25csh002@iiitn.ac.in
   GMAIL_APP_PASSWORD=abcd efgh ijkl mnop
   ```

   Spaces are stripped automatically, so Google's four-group display can be
   pasted as-is. **Restart the backend** — `.env` is read at startup.
4. Verify without waiting for 07:00:

   ```bash
   npm run email:test -- you@example.com            # short test message
   npm run email:test -- you@example.com --digest   # today's real digest
   ```

   The script checks the credentials against Gmail before sending, so a bad
   App Password fails immediately with a clear message instead of a silent
   non-delivery.

Without these set, the job still builds the email, logs the story count, and
skips the send with a clear message — it does not crash.

### Why an App Password and not OAuth

An OAuth refresh token issued while the consent screen is still in *Testing*
expires after seven days, which would stop the digest without any visible
error. An App Password does not expire, needs no consent screen, and works
identically from cron, Docker and a serverless function.

### Sending limits

Gmail caps daily recipients: roughly **500/day** on a personal account and
**2,000/day** on Workspace. Every Bcc counts individually, so one digest to
400 subscribers uses 400 of the quota. Past that, Gmail returns a temporary
failure and the send is logged as failed — a mailing-list service is the
right tool beyond a few hundred subscribers.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `GMAIL_USER` | _(empty)_ | Gmail account the digest is sent from. Required to send. |
| `GMAIL_APP_PASSWORD` | _(empty)_ | 16-character App Password for that account. Required to send. |
| `GOOGLE_CLIENT_ID` | _(empty)_ | OAuth client ID that subscribe-button ID tokens must be issued for. Comma-separate to accept several. Required for signups. |
| `VITE_GOOGLE_CLIENT_ID` | _(empty)_ | Same client ID, in the **frontend** env — compiled into the bundle at build time. |
| `DIGEST_TO_EMAIL` | `bt25csh002@iiitn.ac.in` | Optional operator address, always included alongside subscribers. Comma-separate for several. |
| `DIGEST_FROM_EMAIL` | `TechPulse <GMAIL_USER>` | Display name and address. Gmail rewrites the address unless it is a verified alias of `GMAIL_USER`. |
| `DIGEST_CRON` | `0 7 * * *` | Cron expression (local `node-cron` only). |
| `DIGEST_TIMEZONE` | `Asia/Kolkata` | Timezone the local cron is evaluated in. |
| `DIGEST_ENABLED` | `true` | Set `false` to turn the job off. |
| `DIGEST_SITE_URL` | _(empty)_ | Optional "open the full feed" link. |

## Sender address

Gmail only lets an account send as itself, or as an alias it has verified
(Gmail → Settings → **Accounts and Import** → *Send mail as*). If
`DIGEST_FROM_EMAIL` names any other address, Gmail silently rewrites the
`From` to `GMAIL_USER`. The backend warns about that mismatch at startup
rather than letting it surprise you in a delivered email.

Confirm a real send at any time with:

```
POST /api/admin/digest/send
Authorization: Bearer <admin-jwt>
```

A `200` with an `emailId` means Gmail accepted it.

## Contents

The email carries the **top 25 stories of the day**, not the newest 25.

- The window is stories published **today** in the configured timezone. If
  fewer than 5 exist so far, it widens to the last 24 hours; the email says
  which window it used.
- Every story in the window is scored, then the top 25 are shown newest-first.
  Scoring combines:
  - **Freshness** — halves roughly every 8 hours, so the morning's news leads.
  - **Source weight** — a wire report outranks a personal blog post. Community
    feeds (Dev.to, Reddit, HN Ask/Show) are deliberately down-weighted so a
    changelog cannot top the email.
  - **Corroboration** — how many *distinct* outlets carried the same headline.
    Repeats from a single source do not count; that is repetition, not
    significance. Shown in the email as "+N more outlets".
- Entries without a real source link are skipped.
- Sent as HTML plus a plain-text alternative.

## News sources

`Backend/src/services/sources/rssSources.js` holds ~60 verified feeds across
general tech press, mainstream technology desks, developer and engineering
blogs, AI research, cloud, security, consumer hardware, and India tech. A
typical run pulls ~1,270 articles in about 6 seconds.

Each entry supports:

- `trusted: true` — the feed is entirely tech, so items skip keyword filtering.
  Without it, tech coverage that avoids obvious keywords gets dropped.
- `maxItems` — caps how much of a feed is taken per run. Some feeds return
  their whole archive (OpenAI's returns >1000 entries).

Feeds returning 403/404/406/410 were removed rather than left failing on every
run. Reddit's RSS answers 429 to server traffic almost every time, so only one
low-volume subreddit is included and it is expected to fail intermittently.

To add a source, append it to that file and restart. Verify it parses first —
a dead feed costs a request every run and returns nothing.

## Testing without waiting for 7 AM

Preview the rendered email without sending:

```
POST /api/admin/digest/send?dryRun=true
Authorization: Bearer <admin-jwt>
```

Send it for real:

```
POST /api/admin/digest/send
Authorization: Bearer <admin-jwt>
```

Both require admin auth.

---

# Open Source Page

Live GitHub data at `/opensource`, served from `/api/github-opportunities`.

## What it shows

Two tabs:

1. **Good first issues** — unassigned beginner issues across JavaScript,
   TypeScript, Python, Go, Rust and Java, filterable by language.
2. **Trending repos** — repositories with >1,000 stars pushed in the last week,
   with stars, forks, open-issue counts and topics.

Issues are filtered with `comments:<5`, `no:assignee` and `created:>` the last
60 days. The usual problem with "good first issue" lists is that the top
results are months old and already claimed; these constraints keep the list to
issues actually open for work. Languages are interleaved so one ecosystem does
not fill the page.

## Credentials

None required. `GITHUB_TOKEN` in `Backend/.env` is optional and only raises the
rate limit.

| | Search requests |
| --- | --- |
| Unauthenticated | 10 / hour |
| With `GITHUB_TOKEN` | 30 / minute |

One refresh spends 7 search requests, and results are cached for 24 hours, so
the unauthenticated budget is sufficient.

To add a token: create a GitHub personal access token with **no scopes**
(public data only) at https://github.com/settings/tokens and set
`GITHUB_TOKEN=` in `Backend/.env`.

## Caching and failure behaviour

- Cached in Redis for 24 hours, and mirrored to
  `Backend/.cache/github-opensource-daily.json`.
- After a Redis flush or restart the snapshot is warmed from disk rather than
  re-querying GitHub.
- If GitHub is rate limited or unreachable, the last good snapshot is served.
- With no snapshot at all, the endpoint returns 503 with an actionable message
  instead of an empty page.

## Note

The previous implementation always sent `Authorization: token ${GITHUB_TOKEN}`.
With no token configured that header read `token undefined`, which GitHub
rejects with 401 — so the page showed "Failed to fetch" rather than falling
back to unauthenticated access. The header is now only sent when a token exists.
