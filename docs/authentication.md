# Phase 5: campus authentication

`/auth/login` and `/auth/signup` now provide email/password forms using React Hook
Form and Zod. The same schemas validate the server requests. Email is normalized;
passwords are preserved exactly. Signup requires 8–128 characters and matching
confirmation. This is an application minimum, not a confirmed DSU password policy;
configure any stronger provider policy in Supabase as well. Existing login accepts
shorter passwords. Forms label errors, focus the failure summary, expose pending
states, permit password-manager autofill and work in both themes.

## Connect a development project

1. Apply all migrations in filename order (see the [setup guide](setup.md)). The Phase 5 migration exposes only
   `get_signup_email_domains()` from the private authoritative allowlist; no user
   identities, quotas or other private settings become public. Use the existing
   seed only in a disposable development project.
2. Set exact DSU-confirmed domains in
   `app_private.reservation_settings.allowed_email_domains`, following
   [database setup](../supabase/README.md). The default is empty and signup fails
   closed. An unrelated environment allowlist is not used.
3. Configure `.env.local` with both public Supabase settings and `APP_URL`, for
   example `APP_URL=http://localhost:3000` during development. `APP_URL` is a
   server-only trusted origin used to build email redirects. It must have no
   credentials, path, query or fragment. Production requires HTTPS. Restart
   development, or rebuild a production bundle, after configuration changes.
4. Enable Supabase's Email provider and **Confirm email**. Configure Site URL to
   the application origin and allow that origin's `/auth/callback` redirect path
   in Auth URL settings. Use the same localhost alias throughout signup and the
   confirmation browser session; cookies for `localhost` and `127.0.0.1` differ.
5. Set up email delivery and Supabase Auth rate limits appropriate to the project.
   The application maps rate-limit failures to a wait-and-retry message. It does
   not create a separate password database or bypass the provider's protections.

The normal Supabase confirmation email can use `{{ .ConfirmationURL }}`. Signup
uses Supabase SSR's PKCE flow; the callback exchanges its one-use code and the
browser's verifier cookie. Open the email in the browser where signup began
(another tab in that browser works). Newer links carrying `sb_flow_id` preserve
that flow selector during exchange; legacy SSR verifier cookies also work.

For confirmation across different browsers/devices, configure the Supabase
**Confirm signup** email template to use the token-hash route instead:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email&amp;next=/dashboard">Verify campus email</a>
```

Set Site URL correctly before using that template. `/auth/confirm` accepts only
`type=email`; recovery, invite and other flow types are rejected. Confirmation
routes exchange/verify through Supabase, reverify the session with `getUser()`,
read the RLS-protected profile and remove tokens from the resulting URL. Invalid,
expired and already-used links lead to `/auth/error` with safe retry guidance.
No token or raw provider diagnostic is rendered.

## Eligibility and authorization

Signup reads domains again at submission, so browser props are never authoritative.
Exact domain matching is case-insensitive; subdomains require separate approval.
An empty/malformed/unreachable allowlist or missing `APP_URL` disables signup.
New and obscured existing-account signup responses share a generic check-email
message, avoiding an application-level account-existence distinction.

Only Supabase Auth receives credentials. After email confirmation, the existing
trusted database trigger creates an eligible `student` profile and ignores role
metadata. The application never inserts a profile, sends a role at signup, or
uses a service-role key. A domain change before confirmation can prevent profile
creation; the callback then denies access. Auto-confirmed signup sessions are
signed out and rejected because this app expects email confirmation enabled.

Login allows separately provisioned staff without a student domain, then verifies
the authenticated UUID and database profile before success. Admin membership still
comes only from a trusted database change. Every protected page performs its own
guard. A student reaching `/admin` is denied, including when metadata says admin.
As in Phase 2, existing verified accounts can view their own records after domain
eligibility is revoked; the booking RPC rechecks current eligibility separately.

Return destinations are restricted to the app's `/dashboard` and `/admin` routes.
Every destination still performs authorization; a requested admin return path
does not grant membership. No-session requests preserve the safe destination in
the login link. Auth failures never grant a synthetic session.

## Sessions and request boundaries

Login, signup and sign-out use same-origin JSON POST Route Handlers. They reject
missing/cross-origin Origin headers, cross-site Fetch Metadata, unsupported body
types and bodies over 4KB before contacting Auth. Sign-out has no GET mutation.
Provider calls use timeouts and sanitize errors. Loopback aliases account for
NextURL's hostname normalization without trusting arbitrary Host overrides.

Route clients are request-scoped and preserve every Supabase cookie write,
including PKCE, refreshed cookies and deletions. Responses are private/no-store
with no-referrer and the SSR cache headers. Auth mutation/confirmation handlers
manage their own session lifecycle; the proxy refreshes protected and ordinary
auth pages. Production cookies require HTTPS. Do not add shared/CDN caching to
authenticated responses.

Login clears the private query namespace before navigation. Sign-out revokes the
current Supabase session (`scope: local`), clears private queries, and fully
navigates to the public homepage to discard authenticated UI/router caches.
Other sessions on other devices remain signed in. An identity-free BroadcastChannel
signal refreshes other open tabs and clears their private cache. The first
authenticated mount also sends this signal after a server email callback, covering
confirmation that switches accounts in another tab. The existing
Auth listener also clears data on account changes and initial subscription.
Authorization never depends on a cache, broadcast message or hidden link.

## Local verification and limits

Without Supabase settings, localhost still serves the pages with disabled forms
and explicit unavailable text. Trial credentials require the explicit local setup below. A standalone
PostgreSQL installation does not replace Supabase Auth; direct PostgreSQL support
has not been added by this phase. The separate [local development trial](development-trial.md)
now supplies the full local Supabase stack and explicitly seeded, pre-confirmed
accounts through a CLI command. These are real Auth accounts, not fake app sessions.

```bash
npm run typecheck
npm run lint
npm test
npm run test:database
npm run test:browser
npm run test:auth-browser
npm run build
npm run test:smoke
```

`test:auth-browser` starts a separate app on `127.0.0.1:3100` with generated output
under `.next-auth-test`, plus a test-only Auth/Data API fixture on port 54329.
It explicitly overrides project settings with fixture values, never contacting a
real Supabase project. Neither service is exposed outside loopback, and Playwright
stops both. Do not use the fixture as a development or production auth service.

Chromium exercises actual app handlers, session-cookie writes, cryptographic PKCE
challenge/verifier matching against the fixture, confirmation, reload, student/
admin separation, cross-tab sign-out, safe failures/redirects, keyboard navigation,
320px reflow and automated axe checks. The PostgreSQL suite independently verifies
the actual profile trigger, domain query privileges and RLS/booking constraints.
Unit tests cover malformed inputs, origin/body guards, server domain enforcement,
cookie isolation and sanitized outcomes.

The fixture does not implement real JWT validation, hosted Auth or email delivery.
Hosted Supabase configuration is not included in source control: hosted email delivery,
token refresh, deployed redirect settings and real guest/student/admin sessions
still need a configured development project. Automated axe checks do not certify
WCAG conformance. [Phase 6 booking tools](student-dashboard.md) are now implemented;
[Phase 7 admin controls](admin-panel.md) are also implemented; no authentication or
admin-elevation bypass is added.

Phase 8 consolidates [automated acceptance evidence](validation.md),
[manual accessibility checks](accessibility.md) and [final setup/run instructions](setup.md).
