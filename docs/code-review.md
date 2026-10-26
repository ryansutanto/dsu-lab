# Code review — 2026-10-26

Reviewed the application routes, authentication/session/cookie handling, private
and public API contracts, query cache lifecycle, booking/admin/status components,
database migrations/RLS/RPCs, development seeder, test fixtures and validation/CI
configuration. This record describes the working tree based on `afc50fc` plus
the fixes below. Third-party package source is outside this review; the installed
dependency tree was checked with `npm audit`.

## Confirmed findings and fixes

| Priority | Finding and effect | Resolution and evidence |
| --- | --- | --- |
| P1 | A Supabase soft-deleted admin could keep using its existing access JWT to call admin RPCs. The database guard checked verification and bans but ignored `auth.users.deleted_at`. | [New migration](../supabase/migrations/20261026000100_reject_deleted_accounts.sql) rejects deleted rows in the common guard used by RLS and private RPCs. Reproduced before the fix using real local Auth; after the fix the unchanged JWT cannot read admin inventory, ledger, personal feed or raw profiles. A new PostgreSQL case also covers booking/cancellation/maintenance denial and retained history. |
| P2 | A native ledger date input containing `10000-01-01` caused `Intl.DateTimeFormat` to throw during rendering. Nonexistent dates such as February 30 could also be silently normalized to another date. | [Date formatting](../lib/bookings/time.ts) checks validity and round-trip dates before formatting, with explicit fallback text. Unit cases cover invalid/extended dates and invalid reservation timestamps; Chromium verifies the ledger remains usable and filters can be reset. |
| P2 | A rejected explicit booking date could remove the date controls without offering recovery, unless the API returned one specific error code. | [Student dashboard](../components/bookings/student-dashboard.tsx) offers Return to today whenever an explicit-date query fails. A browser case verifies recovery without reloading. |
| P2 | Logout/expiry between `getUser()` and the profile read was classified as an outage. An authenticated cross-tab sign-out scenario exposed this race. A personal-feed RPC's `unauthorized` outcome was similarly returned as HTTP 503. | [Session handling](../lib/auth/session.ts) treats profile HTTP 401 as session loss while preserving outage handling for other errors. [Student API](../lib/bookings/api.ts) returns HTTP 403/access_denied for the rejected personal read. Unit cases cover both; the cross-tab scenario passed five consecutive repetitions and the full browser suite. |
| P3 | Ledger equality used `JSON.stringify`, rejecting otherwise identical filter objects with different property insertion orders. Inventory and ledger dispatch also shared a nested conditional RPC branch that was difficult to audit. | [Filter equality](../lib/admin/validation.ts) compares the six actual values. [Admin API](../lib/admin/api.ts) now has explicit inventory and ledger branches. A regression test passes reordered filters; existing authorization, privacy and ledger browser checks pass. |

## Maintainability assessment

The main boundaries are consistent: server-only identity checks, strict transport
schemas, account-scoped query keys, and database-authoritative writes. UI code does
not grant roles or directly write booking tables. No skipped/only tests, TypeScript
suppression directives, dynamic eval or unsafe HTML insertion were found in the
application/tooling scan.

The admin dispatcher contained the most avoidable control-flow tangling and was
simplified above. The student dashboard and reservation ledger still have dense
JSX alongside their screen-level state. Extracting slot rendering and ledger rows
into small presentation components would be a useful next maintenance step as
those screens grow. Their authorization/data access is already separate and the
current behavior is covered by browser tests.

## Validation

| Check | Result |
| --- | --- |
| Unit tests | 177 passed across 21 files |
| Disposable PostgreSQL 17 | 52 passed, including constraints, RLS, concurrent transactions and soft deletion |
| Public/gallery Chromium | 17 passed |
| Auth/student/admin Chromium | 32 passed, including new date regressions |
| Cross-tab logout race | 5 consecutive repetitions passed after the fix |
| Typecheck and lint | Passed |
| Unconfigured production build and smoke checks | Passed |
| Real local Supabase soft-delete/stale-JWT reproduction | Confirmed before fix, denied after fix; temporary test accounts removed |
| Dependency audit | 0 known vulnerabilities reported |

The ordinary trial users and their reservations were retained. No hosted database,
deployment or GitHub branch was changed by this review.

## Applying the authorization fix

The new migration has been applied to the running local development database.
Every other existing Supabase environment must also apply
`20261026000100_reject_deleted_accounts.sql` through its trusted migration runner.
For local development:

```bash
npm run db:migrate
```

The [setup guide](setup.md) and [database guide](../supabase/README.md) include the
updated migration sequence. Existing migrations were preserved.

Hosted-provider/deployment checks, DSU policy confirmation and manual accessibility
sign-off remain the explicit release items in [validation](validation.md) and
[accessibility](accessibility.md). This review and an audit with zero reported
advisories do not establish a general security or accessibility certification.
