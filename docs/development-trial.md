# Localhost trial with seeded logins

This starts a real local Supabase stack using Docker: PostgreSQL, Auth and the
Data API run on your computer. The app uses its usual login/session/RLS paths.
You do not need a hosted Supabase project, a campus inbox or an existing PostgreSQL
installation for this trial. Node.js 24, npm and a running Docker Desktop/Engine
are required. On Windows, use WSL with Docker Desktop's WSL integration.

## First run

From the repository root, with Docker running:

```bash
npm ci
npm run dev:setup
npm run dev
```

Open **http://localhost:3000/auth/login**. The first setup downloads the service
images and may take several minutes. The pinned Supabase CLI and driver are
development dependencies installed by `npm ci`; no global CLI install or
`supabase login`/remote-project link is required.

`dev:setup` starts the stack from `supabase/config.toml`, applies pending local
migrations, ensures the development lab inventory exists, seeds three Auth
accounts/profiles, checks login, RLS profile reads and student/admin RPC separation,
and writes the public local connection settings into `.env.local`. Restart an
already-running Next.js server after this step so it loads the settings.

| Role | Email | Default password | Page after login |
| --- | --- | --- | --- |
| Student 1 | `student1@students.example.test` | `LabPC-Dev-2026!` | `/dashboard` |
| Student 2 | `student2@students.example.test` | `LabPC-Dev-2026!` | `/dashboard` |
| Admin | `admin@staff.example.test` | `LabPC-Dev-2026!` | Open `/admin` after login |

These are development-only accounts. They are pre-confirmed through the local
Auth Admin API, so login needs no email link. Normal signup still requires email
confirmation. Admin membership is assigned by exact Auth UUID through a trusted
local database connection; email domains and user-supplied metadata do not grant it.

The seeder permits only the local API on port 54321 and the local `postgres`
database on 54322. It obtains credentials from the local CLI status, never from a
hosted project link or arbitrary `DATABASE_URL`. It refuses production mode and
refuses to replace `.env.local` when it points to a different project. Back up
that file and remove it before intentionally switching to this local trial.

The seeder saves only these three app settings:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local public key supplied automatically>
APP_URL=http://localhost:3000
```

The local owner connection and secret/service-role key are used only by the CLI
seeding process. They are not written into the app environment or used by the
application. Keep this trial stack for development; these known accounts are not
production credentials.

## What is seeded

- Lab A, B, C and D, each containing PC-01 through PC-04.
- Weekly 09:00–18:00 KST hours every day, as development placeholders.
- `students.example.test` added to the local approved-domain list. Other domains
  and any configured quota are preserved.
- The two student profiles and one explicit admin profile above, backed by real
  password-authenticated Supabase users. No bookings are invented.

The `.test` domains and hours are trial settings, not DSU-approved policy. Outside
this explicit local seeding command, the baseline database seed still creates no
users/passwords/admins or approved domains.

## Try the flows

1. Open `/` as a guest: the live public grid reads the local database's sixteen PCs.
2. Sign in as Student 1. Choose tomorrow's KST date, a duration, PC and available
   hour between 09:00 and 18:00. Review and confirm; the saved booking appears in
   My Reservations. An occupied PC means an active reservation, not physical use.
3. Use a different browser/incognito session for Student 2. The first student's
   booking makes its slot unavailable without exposing that student's identity.
   Student 2 sees only their own reservations and cannot access `/admin`.
4. Sign in as Admin and open `/admin`. The ledger shows the actual booking. Before
   enabling maintenance on its PC, review affected reservations, explicitly force
   cancel with a reason, then enable maintenance. The cancelled row and audit remain.
5. Return to the public grid or refresh it. State updates from the same local
   database; normal polling runs every thirty seconds. Use the refresh buttons to
   check sooner. Sign out before changing accounts in the same browser profile.

To exercise signup/email confirmation, use another address ending in
`@students.example.test`. Open the local email inbox at http://127.0.0.1:54324
and follow the confirmation link in the browser where signup started. No real
email is sent. The seeded accounts do not test email delivery.

## Daily start, stop and reseed

Start the local services after a reboot, then start Next.js:

```bash
npm run supabase:start
npm run db:migrate
npm run dev
```

Stop Next.js with Ctrl+C. Stop Supabase while keeping the local data:

```bash
npm run supabase:stop
```

To repair/recreate trial accounts or restore their passwords:

```bash
npm run dev:seed
```

Rerunning updates only the accounts previously marked by this seeder, preserving
their UUIDs and bookings. It restores their documented roles and sets their
passwords to the default above. An unmarked existing account using a trial email
causes setup to stop rather than take over that account. Partial setup can be
repaired by rerunning. Do not run multiple seed commands concurrently.

For a different trial password, run in Bash/WSL:

```bash
LABPC_DEV_PASSWORD='Your local trial password 123!' npm run dev:seed
```

It applies to all three trial accounts; use that password to sign in. Supply the
same variable on later reseeds to keep it. It is not saved in `.env.local`.

To **erase local trial data** and start over, stop Next.js, then run:

```bash
npm run db:reset
npm run dev:seed
npm run dev
```

`db:reset` is explicitly local: it deletes local users/bookings, reapplies all
migrations and the inventory seed. Trial Auth accounts are recreated by the
separate `dev:seed` step. It does not reset a linked hosted project.

## Local addresses

| Service | Address |
| --- | --- |
| App | http://localhost:3000 |
| Supabase API/Auth | http://127.0.0.1:54321 |
| PostgreSQL | `127.0.0.1:54322` |
| Development email inbox | http://127.0.0.1:54324 |

The optional Studio UI is disabled to reduce Docker disk/RAM use. To use it, set
`[studio].enabled = true` in `supabase/config.toml`, restart the local stack, and
open http://127.0.0.1:54323. It is not needed for seeded login or bookings.

These addresses assume the browser and Docker run on the same PC/laptop. If using
a remote cloud workspace, forward the app and API ports to the same local ports
on your computer, or follow your workspace's port-forwarding configuration.
Forwarding only port 3000 does not make a remote loopback API reachable from your
browser. Do not replace the URLs with a hosted project just to run this seeder.

## Troubleshooting

| Problem | Resolution |
| --- | --- |
| Docker unavailable | Start Docker Desktop/Engine; ensure this shell has daemon access and WSL integration is enabled when applicable. |
| First startup slow | Allow initial image downloads and database initialization to finish; free the reported conflicting ports if startup fails. |
| Docker runs out of disk | Free Docker storage or increase Docker Desktop's disk allocation, then retry. The database image needs free space for download and unpacking; Studio is disabled by default to reduce the footprint. |
| Cloud Docker uses `vfs` | Layer copying can require much more space than the final image size. Prefer a normal local Docker Desktop/Engine installation or increase the runner's storage. |
| Auth health check gets proxy 403 | Ensure Docker's proxy configuration allows direct local health requests. A local readiness request must not be sent through an external HTTP proxy. |
| `.env.local` points elsewhere | Back up and remove that file, then rerun `dev:seed`. Unrelated settings in a local/unconfigured file are preserved. |
| Homepage still unavailable | Restart Next.js after seeding. Check shell variables and `.env.development.local` are not overriding the new public local settings. |
| Seed fails after a code update | Run `npm run db:migrate`, then `npm run dev:seed`; inspect local service health without copying secret keys into the app. |
| Trial email already exists, unmarked | Use that account's normal credentials or deliberately reset the disposable local database; the seeder will not overwrite it. |
| Login password incorrect | Rerun `dev:seed` to restore the default, or use the custom `LABPC_DEV_PASSWORD` supplied during the last seed. |
| Admin lands on dashboard | Login defaults to `/dashboard`; navigate to `/admin` or start at `/auth/login?next=%2Fadmin`. |
| No available hours | Pick a future KST hour within the development schedule, such as tomorrow at 09:00; check maintenance and other reservations. |

For an existing hosted development project, use [manual setup](setup.md) and the
owner-only [admin provisioning instructions](../supabase/README.md#admin-provisioning).
The automatic trial seeder deliberately does not target hosted projects.

## Verification record

Verified on 2026-10-25 (Asia/Seoul) with the pinned CLI and real local Supabase:

- All three seeded users signed in with passwords, read their profiles through
  RLS, and received the expected admin-RPC authorization outcome.
- Reseeding preserved profile UUIDs/roles and an existing confirmed reservation.
  The student could cancel that reservation afterward and read its retained history.
- Real Chromium at localhost completed both student logins, booking, second-student
  privacy/reserved-slot checks, student admin denial, admin login and audited force
  cancellation. This used the real local Auth/Data API, not the browser test fixture.
- 167 unit tests, typecheck, lint, all 30 isolated authenticated browser regression
  cases, an unconfigured production build and production smoke checks passed.

The cloud runner required temporary image-layer and health-proxy workarounds for
its Docker `vfs` driver/proxy. Those workarounds are not part of the checked-in
local-PC setup. Hosted email delivery and deployment-specific checks remain
separate from this local trial.
