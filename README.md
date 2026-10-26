# LabPC Reserve

PC reservation service for Dongseo University: four labs, four PCs per lab.

Phase 1 implements the PostgreSQL/Supabase security foundation. Phase 2 adds the
Next.js application foundation: providers, typed Supabase clients, validated public
settings, and server-side account/admin access guards. Phase 3 adds semantic
design tokens, status cards/badges, a persistent theme switch, and feed freshness
primitives. Phase 4 adds the public live-status homepage, sanitized status endpoint,
30-second polling, capacity summaries and failure recovery. Phase 5 adds campus
signup/login, email confirmation, profile eligibility checks and session sign-out.
Phase 6 adds the student booking dashboard, hourly availability, confirmation,
personal reservation history and cancellation. Phase 7 adds protected maintenance
controls, conflict handling, a filterable admin ledger and audited force cancellation.
Phase 8 adds reproducible validation, a CI workflow, acceptance coverage and
accessibility/setup checklists. Start with the [complete setup guide](docs/setup.md).
See the [final code review](docs/code-review.md) for verified fixes, validation
results and the required soft-deleted-account authorization migration.

## Application development

For a complete localhost trial with real seeded student/admin logins, start Docker,
then run:

```bash
npm ci
npm run dev:setup
npm run dev
```

Open `http://localhost:3000/auth/login`. See the [localhost trial guide](docs/development-trial.md)
for credentials, email confirmation, sample tasks and start/stop/reset commands.
The development setup uses a full local Supabase stack; no hosted project is needed.

Use Node.js 24 (see `.nvmrc`) and npm. From the existing repository checkout:

```bash
npm ci
test -e .env.local || cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. The app runs without Supabase credentials, shows an
honest unavailable state for live status, and denies protected routes.
To connect a development Supabase project, apply migrations in filename order and set
the two public settings in `.env.local`. No service-role key is used by this app.
For signup, also apply the Phase 5 migration, configure the approved domains and
email confirmation, and set `APP_URL`; see [authentication setup](docs/authentication.md).
Restart the development server after changing settings. In this cloud workspace,
use `NPM_CONFIG_CACHE=/workspace/.cache/npm npm ci` if the home cache is unwritable.

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

For the full automated acceptance run, install Docker/Python/Bash and Chromium,
stop servers on ports 3000/3100/54329, then run `npm run verify`. It runs all checks
without real Supabase credentials and saves logs plus a machine-readable report
under `validation-results/`. Its final production build is intentionally
unconfigured; rebuild normally to use your project. See the [validation guide](docs/validation.md)
for the 24 acceptance criteria and [accessibility checklist](docs/accessibility.md)
for manual release checks. Hosted Supabase and assistive-technology sign-off remain
explicitly pending; local fixtures do not establish those results.

With both public settings unset during the build, `npm run test:smoke` also checks
the production server's routes, fail-closed redirects, stylesheet and font assets.
See [application foundation notes](docs/app-foundation.md) for the environment
contract, routing strategy, scope, and validation limits.

For the Phase 3 component gallery, run `npm run dev` and open `/design-system` on
the same localhost port. Its sample states are development-only and unavailable
in production. See [design-system notes](docs/design-system.md) for component APIs,
contrast corrections, reduced motion and `npm run test:browser`.

See [public homepage notes](docs/public-homepage.md) for the Phase 4 data path,
polling behavior, privacy boundary, responsive layout and verification limits.
The isolated authentication browser suite is available as `npm run test:auth-browser`.
It includes student booking and admin flows; see [student dashboard setup](docs/student-dashboard.md)
and [admin panel setup](docs/admin-panel.md) for the new migrations and behavior.

## Database development

```text
app/                   # App Router shell and guarded route entry points
providers/             # Theme, TanStack Query and private-cache lifecycle
lib/auth/              # Verified identity, database membership and route guards
lib/supabase/          # Browser, request-scoped server and proxy clients
types/                 # Read-only database contract and reservation domain types
supabase/
  migrations/20261023000100_database_security_foundation.sql
  migrations/20261024000100_signup_domain_configuration.sql
  migrations/20261025000100_student_booking_reads.sql
  migrations/20261025000200_admin_reads.sql
  migrations/20261026000100_reject_deleted_accounts.sql
  seed.sql
  README.md
  tests/bootstrap.sql
  tests/run.py
scripts/test-database.sh
```

Run the database integration suite with Docker, Bash, and Python 3 installed:

```bash
./scripts/test-database.sh
```

The runner creates and removes a disposable PostgreSQL 17 container, applies the
migrations, seeds twice, and exercises SQL permissions, RLS, booking rules, audit
history, and concurrent transactions. It never connects to a production database.

See [database setup and RPC contracts](supabase/README.md) for deployment steps,
DSU configuration, security assumptions, and the limits of local verification.
