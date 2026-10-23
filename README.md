# LabPC Reserve

PC reservation service for Dongseo University: four labs, four PCs per lab.

Phase 1 implements the PostgreSQL/Supabase security foundation. Phase 2 adds the
Next.js application foundation: providers, typed Supabase clients, validated public
settings, and server-side account/admin access guards. Phase 3 adds semantic
design tokens, status cards/badges, a persistent theme switch, and feed freshness
primitives. The sign-in UI, live status
dashboard, booking UI, and admin controls belong to later phases.

## Application development

Use Node.js 24 (see `.nvmrc`) and npm. From the existing repository checkout:

```bash
npm ci
test -e .env.local || cp .env.example .env.local
npm run dev
```

The foundation runs without Supabase credentials and denies protected routes.
To connect a development Supabase project, apply the Phase 1 migration and set
the two public settings in `.env.local`. No service-role key is used by this app.
Restart the development server after changing settings. In this cloud workspace,
use `NPM_CONFIG_CACHE=/workspace/.cache/npm npm ci` if the home cache is unwritable.

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

With both public settings unset during the build, `npm run test:smoke` also checks
the production server's routes, fail-closed redirects, stylesheet and font assets.
See [application foundation notes](docs/app-foundation.md) for the environment
contract, routing strategy, scope, and validation limits.

For the Phase 3 component gallery, run `npm run dev` and open `/design-system` on
the same localhost port. Its sample states are development-only and unavailable
in production. See [design-system notes](docs/design-system.md) for component APIs,
contrast corrections, reduced motion and `npm run test:browser`.

## Database development

```text
app/                   # App Router shell and guarded route entry points
providers/             # Theme, TanStack Query and private-cache lifecycle
lib/auth/              # Verified identity, database membership and route guards
lib/supabase/          # Browser, request-scoped server and proxy clients
types/                 # Read-only database contract and reservation domain types
supabase/
  migrations/20261023000100_database_security_foundation.sql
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
migration, seeds twice, and exercises SQL permissions, RLS, booking rules, audit
history, and concurrent transactions. It never connects to a production database.

See [database setup and RPC contracts](supabase/README.md) for deployment steps,
DSU configuration, security assumptions, and the limits of local verification.
