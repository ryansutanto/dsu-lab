# Phase 2: application foundation

## Runtime and dependencies

The App Router application uses Next.js 16, React 19, TypeScript strict mode,
Tailwind CSS 4, TanStack Query 5, Supabase JS/SSR, and next-themes. React Hook Form,
Zod 4, its compatible form resolver, Lucide, and the shadcn/ui setup/dependencies
are installed for subsequent phases. Use Node.js 24 and `npm ci`; exact direct
versions and transitive integrity hashes are recorded in `package-lock.json`.

`components.json` prepares shadcn/ui for Tailwind 4. Actual design-system controls,
status variants, and the theme toggle are implemented in [Phase 3](design-system.md). No SWR/global state store
or extra backend service is introduced.

## Public environment contract

Copy `.env.example` to `.env.local` only if the latter does not already exist.
Never commit `.env.local` or use privileged credentials in public settings.

| Name | Requirement |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API origin; HTTPS required except loopback HTTP for local development. No credentials, path, query, or fragment. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public `sb_publishable_...` key, or the legacy public JWT with role `anon`. Never a secret/service-role key. |
| `APP_URL` | Server-only trusted application origin required for Phase 5 signup email redirects; HTTPS in production, loopback HTTP in development. |

The two `NEXT_PUBLIC_*` values are public browser configuration, not secrets. Zod validates them in
`next.config.ts` **before** browser bundling and again at client initialization.
An invalid/partial pair stops the build/development startup without echoing its
values. If both are absent, the foundation still builds and serves the public
shell with unavailable public status; protected pages redirect to a safe
account-unavailable page.

Next.js embeds `NEXT_PUBLIC_*` values at build time. Set them before `npm run build`
and rebuild after changes; setting different values only on `npm start` does not
reconfigure an existing browser bundle. HTTPS is required for production account
flows because production auth cookies use `Secure` and `SameSite=Lax`.

The application does not use a Supabase service-role key. DSU email domains,
operating schedules, and optional quotas remain authoritative database settings;
see `supabase/README.md`. Do not add a permissive fallback domain or infer admin
membership from an email address.

## Fonts and root providers

Plus Jakarta Sans and Noto Sans KR are self-hosted through their checksum-locked
Fontsource variable-font packages. The Google Fonts domains are blocked in the
current cloud network, so this intentionally replaces the build prompt's
`next/font/google` transport while preserving the specified font families. Builds
and browsers need no Google Fonts connection. Unicode-range font faces load only
needed glyph subsets; Korean-marked content prefers Noto Sans KR.

`app/layout.tsx` supplies metadata, an English document language, a skip link,
semantic header/main, and the providers. Theme defaults to light, is stored under
`labpc-theme`, and uses the root `.dark` class. The hydration warning suppression
is limited to the root element that next-themes updates. Theme controls and
status styling are documented in [the design system](design-system.md).

TanStack Query is the only server-state cache. Every server render gets a fresh
QueryClient; the browser reuses one instance through navigations/suspension.
Mutations have automatic retries disabled. Query keys for profiles, bookings and
the admin ledger include the account ID and live in the `private` namespace.
The Auth listener cancels/removes the previous account's private queries on signout
or account change and clears stale private data on initial subscription, while
retaining sanitized public status. Same-account token refreshes retain its cache.
Future private query functions must use these keys and consume cancellation
signals where possible. Do not persist private query data to browser storage.

## Session and authorization flow

```text
Request to /dashboard, /admin or ordinary auth pages
  -> Next.js proxy refreshes Supabase session cookies
  -> Server page calls requireAccount / requireAdmin
  -> getAuthContext calls Supabase Auth getUser()
  -> RLS-filtered own profile supplies database role
  -> render protected page or redirect to a safe denial state
  -> future booking/admin mutations still use authorizing database RPCs
```

`lib/supabase/client.ts` supplies the typed browser client. The server client is
created per request from `next/headers` cookies and uses uncached requests. It is
marked `server-only` to prevent accidental client imports. No server client,
verified profile or authenticated response is cached across requests.

Next.js 16 calls its session interception file `proxy.ts`. The proxy forwards
refreshed cookies to both the current rendering request and the browser response,
and retains Supabase SSR's `Expires`/`Pragma` headers with `Cache-Control: private,
no-store`. Server Components cannot persist cookies themselves; the proxy runs
before they render. Do not cache authenticated routes at a CDN/reverse proxy or
override these headers. Phase 5 Auth Route Handlers preserve their own cookie
writes and private headers, and skip proxy refresh to avoid session races.

The proxy performs session maintenance, not authorization. Protected pages call
server-only guards even if requested directly. `getAuthContext` uses React's
per-render `cache`, verifies identity via `getUser()` (not the cookie-backed
`getSession()`), requires email confirmation, and reads the profile by that exact
verified UUID. Role values are runtime-validated and come only from the database;
neither metadata nor an email domain grants administration.

| Condition | Protected-page behavior |
| --- | --- |
| No valid session | Redirect to `/auth/login` with a restricted internal return destination |
| Unverified account, missing/malformed profile | Redirect to `/auth/access-denied` |
| Verified student profile | May enter `/dashboard`; denied `/admin` |
| Verified admin profile | May enter `/dashboard` and `/admin` |
| Missing settings or Auth/database outage | Deny access and redirect to `/auth/unavailable` |

Auth outages do not masquerade as a successful session or expose upstream error
messages. The safe-return helper restricts destinations to `/dashboard` or `/admin`
and their child paths. It rejects external/protocol-relative/backslash redirects.

Account access is deliberately separate from permission to create a reservation:
an existing verified profile whose domain loses eligibility can still reach its
own records and cancellation tools. The booking RPC rechecks the current domain
and all policy rules. RLS and database membership checks remain authoritative for
every read and mutation, including clients that bypass this application's pages.

Each future Server Action, protected Route Handler and page must perform its own
appropriate identity/role check, then use the RLS client/RPC. A parent layout or
hidden navigation item is never sufficient authorization. API handlers should map
denials to appropriate HTTP statuses rather than copying page redirect behavior.

## Types and phase boundaries

`types/database.ts` models the Phase 1 public-schema tables, relationships and RPC
signatures. It is a hand-maintained application contract, not a claim of hosted
schema introspection. Its direct `Insert`/`Update` types are `never` because client
writes must use the RPCs. Keep it in sync with future migrations. JSONB results are
typed as JSON until mutation implementations validate their domain outcomes at
runtime; do not simply cast untrusted JSON to a success result.

`types/domain.ts` centralizes reservation states, duration choices, sanitized
workstation rows and discriminated RPC outcomes. Shared constants record Seoul
display time, the fixed MVP window/durations, and the 30-second polling interval.
They mirror fixed rules and never replace database validation.

The public homepage now implements [Phase 4 live status](public-homepage.md).
The protected dashboard/admin entry points are active. [Phase 5](authentication.md)
implements signup/login, confirmation, safe rejection and sign-out. There are no
fake app sessions or seeded demo credentials. [Phase 6](student-dashboard.md) adds
the booking dashboard and guarded booking/cancellation endpoints. Administrative
controls are implemented in [Phase 7](admin-panel.md) with independent API/database
membership checks. Phase 3 supplies design-system primitives and a
development gallery; Phase 4 supplies the public live-status homepage.

## Verification

From the existing checkout (no extra worktree is needed):

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run test:smoke
```

The smoke check is for a build with **both Supabase public settings unset**. It
starts its own production server on an ephemeral loopback port, checks public and
auth pages, protected redirects, 404 handling, stylesheet/font delivery, then stops
only that server. It does not create an external preview or contact a hosted
Supabase project. A configured build should instead be exercised against its
development Supabase project with genuine guest/student/admin sessions.

Unit tests cover unsafe configuration and build rejection, safe return URLs,
verified-identity/database-role decisions, denied route access, request cookie
isolation, refresh response headers, private cache eviction and late responses.
They mock Supabase Auth/PostgREST and are not proof of hosted authentication.
The production smoke test verifies rendering/HTTP assets, not browser-level theme
persistence, keyboard/screen-reader behavior or accessibility conformance.

The PostgreSQL integration suite, including Phase 5 domain-query coverage, is available separately:

```bash
npm run test:database
```

Hosted Auth delivery, real JWT/session refresh, Data API exposure and the final
end-to-end authorization flows still require a configured Supabase project and
later-phase integration/release checks. No hosting configuration or production
database was changed by Phase 2.

The implemented Phase 8 [validation guide](validation.md) combines the current
application/database/browser checks, with hosted integration explicitly separate.
Use the [final setup guide](setup.md) when configuring the complete application.
