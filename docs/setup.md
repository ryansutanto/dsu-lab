# Run LabPC Reserve

The application runs on localhost. Live reservations require Supabase's PostgreSQL,
Auth and Data API together. A standalone PostgreSQL installation can run the SQL
tests, but does not supply the Auth/session/Data API services used by this app.
There is no production demo login or alternative authentication backend.

## Quick start: complete local trial with login accounts

With Node.js 24 and Docker running, execute from the repository root:

```bash
npm ci
npm run dev:setup
npm run dev
```

Open `http://localhost:3000/auth/login`. The local setup supplies the full Supabase
stack, migrations, inventory and two student accounts plus one admin, and writes
the local public app settings to `.env.local`. All three default to password
`LabPC-Dev-2026!`: `student1@students.example.test`,
`student2@students.example.test`, and `admin@staff.example.test`.
Use the [localhost trial guide](development-trial.md) for the account table,
step-by-step flows, email inbox, daily start/stop, reset and troubleshooting.

The sections below also cover running the shell without a backend and connecting
an existing hosted development project manually.

## 1. Install and open localhost

Use Node.js 24, npm and the checked-in lockfile. From the repository root:

```bash
npm ci
test -e .env.local || cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Without project settings the public page explains
that live status is unavailable; authentication is disabled and protected routes
redirect to `/auth/unavailable`. This is expected. `/design-system` is a development
gallery and returns 404 in production.

In a cloud container, use `npm run dev -- --hostname 0.0.0.0 --port 3000` to expose
the forwarded development port. If the home npm cache is unwritable, use
`NPM_CONFIG_CACHE=/workspace/.cache/npm npm ci`. Set `NEXT_TELEMETRY_DISABLED=1`
when the environment cannot write Next.js telemetry settings.

## 2. Create the development database

The quick start above provisions the local stack automatically. For manual setup,
use a disposable Supabase project or another complete local Supabase stack. Its
database must provide Supabase Auth's schema, roles and JWT identity function.

Apply the following migrations **once**, as the trusted database owner, in order.
For an existing project, apply only migrations not already recorded by your
migration runner. The Next.js app never applies SQL automatically.

```bash
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261023000100_database_security_foundation.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261024000100_signup_domain_configuration.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261025000100_student_booking_reads.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261025000200_admin_reads.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261026000100_reject_deleted_accounts.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

`DATABASE_URL` is an owner connection used only by the SQL tool, outside source
control. It is not an app setting. Supabase's SQL editor is another way to apply
each file. Never apply `supabase/tests/bootstrap.sql` to this project; it is a
minimal test fixture for an empty disposable PostgreSQL container.

The development seed creates four labs, sixteen PCs and weekly 09:00–18:00 hours
every day. It is idempotent and preserves existing schedules. These hours and
location notes are placeholders requiring DSU confirmation, not production policy.
Provision approved inventory/hours separately for production.

## 3. Configure policy and authentication

As database owner, set exact student domains in
`app_private.reservation_settings.allowed_email_domains`. The empty default denies
new eligible signups/bookings. The example domain below is illustrative only:

```sql
UPDATE app_private.reservation_settings
SET allowed_email_domains = ARRAY['students.example.test'],
    max_future_bookings_per_user = NULL
WHERE singleton;
```

Replace it with DSU-approved domains; matching is exact and case-insensitive, and
subdomains require their own entry. `NULL` leaves the additional future-booking
quota unconfigured. A positive integer enables it. Confirm domains, quota,
operating hours, password/provider limits and audit retention with DSU before
launch. An `ALLOWED_EMAIL_DOMAINS` environment variable does not configure the DB.

Enable Supabase's Email provider and **Confirm email**. Set Auth Site URL to
`http://localhost:3000` and allow `http://localhost:3000/auth/callback` as a redirect.
Use the same localhost alias throughout signup and confirmation. Configure working
email delivery. [Authentication](authentication.md) documents same-browser PKCE
confirmation and the optional token-hash email template for cross-device use.

Populate `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PROJECT_PUBLISHABLE_KEY
APP_URL=http://localhost:3000
```

Both public values are required together. A legacy anon JWT is accepted in the
publishable-key field. Use no secret/service-role key or database password in
these fields; the build rejects known privileged key formats. `APP_URL` is the
trusted server-only origin used for email links. Restart `npm run dev` after edits.
Expose only the `public` Data API schema; keep `app_private` and `auth` unexposed.

Sign up with an approved email, confirm it and sign in to `/dashboard`. The database
trigger provisions a student profile; metadata cannot create an admin. For staff,
verify the account and provision the exact Auth UUID through the owner-only SQL in
[database admin provisioning](../supabase/README.md#admin-provisioning). Then sign in
and open `/admin`. Staff domains alone do not confer a role.

## 4. Validate and run a production build locally

The full automated validation run requires Bash, Python 3, a running Docker daemon,
and Chromium in addition to Node. Windows developers can use WSL with Docker
integration. Install the Playwright browser when a system Chromium is unavailable:

```bash
npx playwright install chromium
npm run verify
```

Linux hosts may also need `npx playwright install-deps chromium`. Alternatively set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an installed executable. Stop development
servers using ports 3000, 3100 or 54329 before verification. The database runner
downloads a checksum-pinned official PostgreSQL 17 image on its first run.

`verify` deliberately overrides Supabase settings in its child processes, runs all
eight checks, and leaves an **unconfigured** production build for safe smoke tests.
It does not edit `.env.local`, contact a real project, migrate one, or deploy. Its
Auth fixture exists only for tests and is stopped after the browser suite.
See [validation](validation.md) for individual commands and evidence.

To run with your actual development project after verification, rebuild with the
configured settings, then start the server:

```bash
npm run build
npm start
```

Open `http://localhost:3000`. Production signup expects an HTTPS `APP_URL`; use
`npm run dev` for HTTP localhost signup. `NEXT_PUBLIC_*` values are compiled into
the browser build, so rebuild when changing projects. Do not run the unconfigured
smoke suite against a configured build. A deployment should use its actual HTTPS
origin in `APP_URL`, Site URL and allowed redirects, then complete the hosted
checks in [validation](validation.md#real-supabase-acceptance).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Live status unavailable | Both public settings, matching project/key, migrations and Data API access; restart/rebuild after settings change. |
| No approved domains / signup disabled | Authoritative DB allowlist, Phase 5 migration and valid `APP_URL`; an environment allowlist has no effect. |
| Verified account denied | Trigger-created profile, current verified/unbanned Auth account, approved email; owner-only backfill is documented in the database guide. |
| `/admin` denied | Provisioned `public.users.role = 'admin'` for the verified UUID; metadata and email suffixes grant nothing. |
| No selectable hours | KST date, future start, configured weekly schedule, PC/lab activation and maintenance state. |
| Docker permission or readiness error | Start Docker and grant this shell normal daemon access; the DB runner uses its own container and no host DB port. |
| Browser server port busy | Stop your own server or the earlier test process before the full runner; CI mode refuses to reuse it. |

Detailed behavior lives in the [student dashboard](student-dashboard.md),
[admin panel](admin-panel.md) and [database contracts](../supabase/README.md).
