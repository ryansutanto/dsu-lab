# Phase 8: validation

PostgreSQL tests exercise real constraints, RLS, RPCs and independent concurrent
transactions. Unit tests exercise application boundaries. Chromium tests exercise
the rendered public UI and fixture-backed authenticated flows. The production
smoke check exercises an unconfigured build. These layers are complementary;
the fixture does not validate Supabase's JWT service or email delivery.

## Reproduce the automated checks

Follow [setup](setup.md) for Node 24, Docker, Python, Bash and Chromium prerequisites.
Stop anything listening on ports 3000, 3100 and 54329, then run:

```bash
npm ci
npm run verify
```

The runner stops on the first failure and records each check as passed, failed or
not_run in `validation-results/summary.json`, with separate logs in that directory.
It records the base commit, Node version and timestamps; the report describes the
working tree that was tested, which may contain changes beyond that commit.
The directory is ignored by Git. A failed or interrupted run is not acceptance:
only `status: passed` with every check passed is a complete automated result.

The runner sets CI mode to refuse reusing an unknown server, clears both public
Supabase values and `APP_URL` for its child processes, and disables telemetry.
Authenticated Playwright configuration supplies only its loopback fixture settings.
The runner neither rewrites your environment files nor applies migrations to a
configured project. Its final build is unconfigured; rebuild normally before
running against your actual project. Do not run concurrent verification processes
in the same checkout: Next output directories and fixed fixture ports are shared.

| Command, in execution order | Evidence / scope |
| --- | --- |
| `npm run typecheck` | Next route type generation and strict TypeScript. |
| `npm run lint` | ESLint, Next rules and JSX accessibility lint; zero warnings. |
| `npm test` | Identity/role decisions, input/config validation, cookies, CSRF, safe errors, DTO privacy, cache isolation and mutation invalidation. |
| `npm run test:database` | Fresh disposable PostgreSQL 17; all migrations; seed twice; real permissions/RLS/rules/audit/races. |
| `npm run test:browser` | Public/gallery Chromium: polling, recovery, privacy, semantic states, themes, motion, contrast, reflow and axe. |
| `npm run test:auth-browser` | Separate test app and Auth/Data API fixture: signup/session flows, booking/cancellation, admin maintenance/ledger/audit, keyboard flow and axe. |
| `npm run build` | Production compilation with both public Supabase settings unset. |
| `npm run test:smoke` | Own ephemeral production server: public/auth routes, private headers, denied access, no GET writes, CSRF, CSS/fonts, gallery 404. |

Individual scripts remain available for focused development. The standalone public
browser command can reuse a server outside CI, so stop a configured server first.
Browser artifacts are split into `test-results/public` and `test-results/auth` so
the second suite does not erase the first suite's screenshots/failure traces.
The GitHub workflow at `.github/workflows/validation.yml` runs the same command
on pushes and pull requests, with read-only repository permission and no project
secrets. It uploads test/report artifacts for seven days even on failure. Adding
the workflow locally does not establish that a GitHub-hosted run has passed.

## Acceptance coverage

The numbers match the master build prompt's 24 MVP acceptance criteria. Database
case names below are in `supabase/tests/run.py`; browser paths are under `tests/`.

| # | Requirement | Reproducible evidence |
| --- | --- | --- |
| 1 | Same PC/time race has one winner | `test_concurrent_same_pc_only_one_booking_commits`; privileged insert exclusion race. |
| 2 | One student cannot overlap PCs | `test_concurrent_student_overlap_across_computers`; privileged user-overlap exclusion race. |
| 3 | Adjacent bookings cannot bypass two-hour limit | `test_continuous_usage_both_directions_and_bridged_chain`; concurrent adjacent-usage test. |
| 4 | Public status has no student identity | `test_seed_inventory_and_public_contract`, `test_public_active_status_matches_time_and_preserves_privacy`; public DTO/unit/browser rejection of identity-bearing data. |
| 5 | Students cannot read other bookings | `test_own_bookings_and_admin_ledger_rls`; owner-only private feed and stale-account API tests. |
| 6 | Students cannot elevate roles | `test_profile_provisioning_ignores_metadata_role`, `test_no_direct_writes_role_escalation_or_helper_bypass`; forged-role browser case. |
| 7 | Direct writes cannot bypass RPC | `test_client_privilege_matrix_keeps_all_writes_rpc_only`; denied actual INSERT/UPDATE/DELETE and private-helper calls. |
| 8 | Maintenance rejects new bookings | `test_inactive_and_maintenance_computers`; concurrent maintenance/booking tests in both orderings. |
| 9 | Past starts rejected | `test_invalid_times_and_durations`; disabled-past-slot browser case. |
| 10 | Booking date window enforced | `test_calendar_window_inclusive_seventh_date`; student-context KST/window tests. |
| 11 | Only one/two-hour durations | `test_invalid_times_and_durations`, `test_database_constraints_even_for_privileged_writes`; API input tests. |
| 12 | Starts on hourly boundaries | `test_invalid_times_and_durations`, `test_valid_one_and_two_hours_and_seoul_hour_boundary`. |
| 13 | Weekly hours enforced | `test_operating_hours_boundaries_closed_and_missing`, `test_midnight_closing_and_no_overnight_schedules`. |
| 14 | Admin operations reject other callers | `test_nonadmin_operations_reject_manual_calls`, admin-read/member-revocation/banned-session tests; admin API and browser tests. |
| 15 | Cancellation preserves audit/history | Student/admin audit, historical override and deleted-account tests; browser cancellation/history and ledger audit cases. |
| 16 | Staleness never permits invalid commit | Real database race tests plus fixture-backed stale-slot and maintenance-preflight browser conflicts; no optimistic success or automatic mutation retry. |
| 17 | Thirty-second background polling | `browser/public-homepage.spec.ts`, controlled clock verifies interval and meaningful change summary. |
| 18 | Both themes work | Gallery/public/auth/student/admin theme, contrast and axe cases. |
| 19 | Keyboard booking/cancellation | `auth-browser/bookings.spec.ts`, full date/duration/PC/slot/confirm/cancel/history key-driven flow, modal focus trap and focus return. |
| 20 | Concise live announcements | Public polling test asserts one polite region, no live grid, no repeated unchanged snapshot announcement; manual screen-reader check remains. |
| 21 | Reduced motion | `browser/design-system.spec.ts`, changed state preserves focus with zero transition/animation under reduced motion. |
| 22 | Product touch targets | Gallery/student/admin browser bounds: primary controls 44×44px, student PC buttons at least 48px high; radio labels supply the hit area. |
| 23 | Narrow/zoomed reflow | 320px viewport and 200% root text sizing in public/auth/student/admin cases; actual browser zoom/device checks remain manual. |
| 24 | Destructive admin confirmation | Admin browser cases verify named modal, safe initial focus, Escape, explicit confirmation and pending duplicate prevention. |

Catalog tests also assert RLS is enabled on every application table, definer
functions use an empty fixed `search_path`, and private helpers have no default
PUBLIC execution grant. The new privilege matrix checks that both client SQL roles
lack INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER rights even when the verified
user is staff. Banned users lose private RLS reads and read-RPC access.

## Real Supabase acceptance

These hosted-release checks require a configured disposable project and genuine verified
accounts. Record them separately from automated fixture results. Do not use a
service-role client to test client permissions: it bypasses the boundary under test.
No real project credentials or email delivery were available during this phase.

| Case | Procedure and expected result | Status |
| --- | --- | --- |
| Schema and privileges | Apply migrations once through the owner; check only `public` is exposed; call private helpers/settings through the Data API as guest/student: denied. | Pending |
| Real signup/confirmation | Approved email signup → real message → same-browser PKCE confirmation → eligible student profile; unapproved email rejected; expired link grants no session. | Pending |
| JWT/session refresh | Reload protected page, allow/force genuine provider token refresh, verify refreshed cookies work; sign out and check another tab clears private content. | Pending |
| Public Data API privacy | Guest calls `get_public_pc_status`: exactly six allowed columns, no owner/email/booking ID; direct users/bookings SELECT denied. | Pending |
| Student isolation | Two verified accounts A/B. A books, B queries raw bookings and owner feed: A's record absent; direct INSERT/role UPDATE denied; B cannot cancel A's booking. | Pending |
| Real contention | A/B confirm the same future PC/hour concurrently: exactly one success and one safe conflict; inspect one confirmed row through owner tooling. | Pending |
| Server-controlled staff | Trusted owner provisions exact staff UUID; admin works; ordinary account with metadata `role=admin` denied; revoke staff membership and repeat using the existing session: denied. | Pending |
| Maintenance and audit | Show current/future conflicts, explicitly cancel with reason, enable maintenance, attempt student booking: rejected; retained booking has actor/time/reason. | Pending |
| Deployed origins | HTTPS `APP_URL`, Site URL and callback allowlist agree; confirmation removes tokens; cross-origin mutations denied; authenticated responses remain private/no-store through hosting/CDN. | Pending |

For direct HTTP checks, use the project's publishable key in `apikey` and the
verified account's access token in `Authorization: Bearer …`; omit the user bearer
for guest checks. Call `/rest/v1/rpc/<function>` with JSON parameters. Never choose
the actor using a request-body UUID. The app's `X-LabPC-Account` header is only a
stale-screen fence; authorization is always the verified session plus DB membership.

## Release record

Automated results are recorded below after running this phase's checks. Hosted
items above and unchecked items in [accessibility verification](accessibility.md)
remain explicit release work. Automated completion alone is not a claim of
hosted integration success or WCAG 2.2 AA certification.

Verified on 2026-10-25 (Asia/Seoul), using Node 24.19.0, system Chromium and the
checksum-pinned PostgreSQL 17 container. The full `npm run verify` completed with
all eight checks passed against the Phase 8 working tree based on `ea0c423`:

| Check | Result |
| --- | --- |
| Unit tests | 147 passed across 19 files |
| PostgreSQL integration | 51 passed, including independent transaction races |
| Public/gallery Chromium | 17 passed |
| Auth/student/admin Chromium | 30 passed |
| Typecheck, lint, production build and smoke | All passed |
| Local documentation links and workflow YAML parsing | Passed |
| GitHub-hosted workflow execution | Not run locally; awaits a push/PR |
| Real Supabase acceptance and manual accessibility sign-off | Pending |

The keyboard acceptance test exposed a dialog focus-boundary issue, corrected in
the shared confirmation component. Tab/Shift+Tab now wrap within its controls;
during submission the modal retains focus while buttons are disabled. Browser
cases verify booking/cancellation and admin dialog focus without optimistic writes.
Smoke-server environment isolation was also corrected to override `.env.local`
rather than letting Next reload real project settings during an unconfigured run.

The subsequent [localhost trial setup](development-trial.md#verification-record)
adds real local Supabase Auth accounts and records additional verification:
167 unit tests, the 30 authenticated browser regression cases, and real local
login/booking/privacy/admin/audit/reseed checks. This strengthens local integration
evidence while the hosted-project checklist above remains pending.
