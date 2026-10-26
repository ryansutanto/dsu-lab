# Phase 1: database and security foundation

PostgreSQL owns booking integrity and authorization. Browsers receive only the
sanitized status RPC, their own RLS-filtered records, or admin-authorized reads.
All application writes go through the explicitly granted RPCs. `app_private` holds
policy configuration and trusted helpers; it must not be an exposed API schema.

For local development with working trial logins, use `npm run dev:setup` and the
[localhost trial guide](../docs/development-trial.md). The checked-in CLI config
starts a local stack; `dev:seed` separately provisions real Auth users and explicit
UUID-based roles. This optional process accepts only the fixed local API/database
ports. The baseline SQL seed and production migrations still contain no accounts
or passwords.

## Applying the database

Use a Supabase project, which supplies `auth.users`, `auth.uid()`, `anon`,
`authenticated`, and the database-owner migration role. This migration targets
PostgreSQL 17 and uses the `btree_gist` extension. Run migrations once, in filename
order, through your migration runner or using a database-owner connection:

```bash
# DATABASE_URL is a secure owner connection supplied outside source control.
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261023000100_database_security_foundation.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261024000100_signup_domain_configuration.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261025000100_student_booking_reads.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261025000200_admin_reads.sql
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261026000100_reject_deleted_accounts.sql
```

Run from the repository root. Never run `tests/bootstrap.sql` against Supabase:
it is only the isolated test database's minimal Auth fixture.

For a disposable development project only:

```bash
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/seed.sql
```

The seed creates Lab A-D, PC-01 through PC-04 in each lab, and 28 weekly schedule
rows. Its 09:00-18:00 daily hours and location notes are **unconfirmed development
placeholders**. Re-running the seed preserves existing inventory and schedules.
It supplies no accounts, passwords, approved domains, or privileged membership.
For production, provision approved inventory and hours separately.

## Required institution configuration

`app_private.reservation_settings` is the authoritative server-side configuration.
Only the database owner/trusted operational tooling may change it. An eventual
`ALLOWED_EMAIL_DOMAINS` environment variable must be synchronized into this table;
an environment variable alone cannot enforce database authorization.

The initial allowlist is empty and booking fails closed. Configure exact domains
confirmed by DSU; no wildcard, generic `.edu`, or inferred `ac.kr` eligibility is
used. The following is an example, **not a DSU-approved domain**:

```sql
UPDATE app_private.reservation_settings
SET allowed_email_domains = ARRAY['students.example.test'],
    max_future_bookings_per_user = NULL
WHERE singleton;
```

`NULL` means no additional quota is configured, not that DSU has approved unlimited
bookings. A positive quota counts a user's confirmed bookings whose start is still
in the future, excluding active, ended, and cancelled bookings. Confirm that policy
before production. Domain matching is exact and case-insensitive; subdomains need
separate entries. A role of `admin` does not bypass booking eligibility rules.

Confirmed allowlisted signups and email-confirmation changes provision student
profiles through a protected trigger. Auth metadata cannot assign a role. After
adding domains, backfill already-confirmed eligible accounts as the database owner:

```sql
INSERT INTO public.users (id, email)
SELECT id, lower(email) FROM auth.users
WHERE email_confirmed_at IS NOT NULL
  AND app_private.email_domain_allowed(email)
ON CONFLICT (id) DO NOTHING;
```

Booking rechecks the current verified Auth email against the allowlist. Email
changes synchronize existing profiles without changing roles. Unverified, banned, soft-deleted,
unprovisioned, or currently ineligible accounts cannot book. Users who subsequently
lose domain eligibility can still cancel their own unended reservations if their
account remains verified, unbanned and not deleted.

## Admin provisioning

There is no public elevation endpoint. After separately verifying a staff account,
the database owner may grant membership by its exact Auth UUID:

```sql
-- Replace the UUID with the verified staff account. No password is stored here.
INSERT INTO public.users (id, email, role)
SELECT id, lower(email), 'admin' FROM auth.users
WHERE id = '00000000-0000-0000-0000-000000000000'
  AND email_confirmed_at IS NOT NULL
ON CONFLICT (id) DO UPDATE SET role = 'admin';
```

Check that one row was affected. To revoke membership, update that profile's role
to `student` through the same trusted channel. Admin authorization queries the
database membership on each operation; it does not trust user metadata or an
admin claim supplied by the browser. Staff need not have a student email domain
to administer the service, but must meet student eligibility to make a booking.

## RPC contracts

Names below are in the `public` schema. Use Supabase's authenticated client so
PostgREST provides the verified JWT context. Never accept user/actor IDs from form
input or forward browser-supplied identity as trusted server context.

| RPC | Access | Result |
| --- | --- | --- |
| `get_public_pc_status()` | Guest/student/admin | Rows containing only `computer_id`, `lab_id`, `lab_name`, `pc_number`, `effective_status`, `occupied_until` |
| `get_signup_email_domains()` | Guest/student/admin | Normalized exact signup-domain allowlist only; no account data or other private settings |
| `get_student_booking_context(p_date = null, p_duration_hours = 1)` | Verified profile | JSON outcome, caller account/eligibility, database clock/KST date window, current public workstation rows and anonymized hourly slot flags |
| `get_my_reservations(p_view = 'upcoming', p_page = 1)` | Verified profile | Caller-only upcoming/history rows, clock, total and ten-row pagination; also owner-only for admins |
| `get_admin_inventory()` | Verified admin | All lab/PC metadata and current operational/activation state, including inactive inventory |
| `get_admin_reservation_ledger(p_email = '', p_lab_id = null, p_computer_id = null, p_date_from = null, p_date_to = null, p_status = 'all', p_page = 1)` | Verified admin | Counted ten-row pages with recorded student email, workstation/time/status and cancellation audit metadata |
| `reserve_pc(p_computer_id, p_start_time, p_duration_hours)` | Authenticated eligible account | JSON `outcome`; success also includes `booking_id` |
| `cancel_booking(p_booking_id, p_reason = null)` | Verified owner | JSON `outcome`; success includes `booking_id` |
| `admin_cancel_booking(p_booking_id, p_reason = null)` | Verified admin | JSON `outcome`; success includes `booking_id` |
| `get_maintenance_conflicts(p_computer_id)` | Verified admin | Affected active/future booking IDs, email snapshots, start/end times; non-admins receive permission denied |
| `set_computer_maintenance(p_computer_id, p_maintenance)` | Verified admin | JSON `outcome`; maintenance conflicts also return `affected_reservations` count |

RPC failures contain safe domain outcomes, not internal SQL error text. Expected
booking outcomes are `success`, `unauthorized`, `invalid_time`,
`outside_booking_window`, `invalid_duration`, `outside_operating_hours`,
`no_operating_hours`, `unavailable`, `maintenance`, `booking_conflict`,
`user_overlap`, and `usage_limit`.

Cancellation can also return `not_found`, `already_cancelled`, `reservation_ended`
(student only), or `invalid_reason`. Maintenance can return `not_found`,
`invalid_state`, or `maintenance_conflict`. Reasons are limited to 1,000 characters.
Missing booking IDs and another student's booking IDs produce the same student
response. The browser should map `booking_conflict` to the specified friendly
message and immediately invalidate availability queries. A later HTTP wrapper may
map outcomes to HTTP status codes; direct Supabase RPC JSON outcomes must be
checked even when transport status is 200.

Phase 6 implements these booking/cancellation outcomes in the
[student dashboard](../docs/student-dashboard.md). Its new read RPCs expose no
other student's booking identity. They are advisory; only the unchanged write RPCs
can confirm/cancel bookings. `get_student_booking_context` may return
`unauthorized`, `invalid_duration` or `outside_booking_window`; the personal feed
may return `unauthorized` or `invalid_request`. Neither read mutates records.

Phase 7 implements [maintenance/conflict review and the admin ledger](../docs/admin-panel.md).
The new admin reads recheck `app_private.is_admin()` and do not broaden guest or
student access. Ledger email search is a literal case-insensitive substring;
date bounds match overlap with inclusive Seoul days. It preserves deleted-student
email snapshots and exposes nullable cancellation actor references accurately.
The pre-existing maintenance and force-cancellation write functions are unchanged.

## Enforced policy and transaction behavior

- Time is stored as `TIMESTAMPTZ`; all date and weekly-hour decisions use Seoul.
- Starts must be strictly future, on a Seoul hour boundary, with duration 1 or 2
  hours. The latest permitted start date is today's Seoul date plus seven days,
  inclusive, rather than a rolling 168-hour interval. End time must fit that day's
  schedule. A missing schedule fails closed; closed days reject booking. Overnight
  schedules are unsupported; `24:00` is supported as a closing boundary.
- Inactive labs/PCs are excluded from public status and cannot be booked.
- Immediate GiST exclusion constraints protect computer and student overlaps even
  for privileged inserts. Ranges are half-open, so touching intervals do not overlap.
- Same-student/same-PC touching chains may total at most two hours. Both neighbors
  and a chain bridged by the new interval are checked. Cancelled rows do not count.
- Profile locks serialize a student's overlap, continuous-use, and quota checks.
  Computer locks serialize booking, cancellation, and maintenance. Lab/schedule
  share locks protect operating-state validation. Expected callers submit one RPC
  per transaction. Trusted tools composing operations must preserve lock order.
- Mutations require **READ COMMITTED** isolation (PostgREST's default), allowing
  fresh validation snapshots after lock waits. An overridden isolation level is
  rejected safely. Retry whole transactions after infrastructure-level deadlock or
  serialization errors; never turn a transport retry into optimistic UI success.
- Maintenance cannot be enabled with active/future confirmed bookings. The admin
  must explicitly cancel/handle them, then retry. The final check happens under
  the same computer lock as reservation creation; a stale warning cannot bypass it.
- A student may cancel an active reservation, but not an ended one. Admins may
  force-cancel any confirmed reservation, including an ended record, with audit
  metadata. No cancellation path deletes a booking.
- User deletion preserves booking rows and the email snapshot; owner/actor foreign
  keys become null. Computer deletion is restricted if booking history exists.
  Future bookings belonging to deleted accounts still block their PC until handled
  by staff. Retention/anonymization policy requires DSU confirmation.
- `occupied` means a current confirmed reservation, not measured physical use.
  Maintenance overrides occupancy; ending-soon means strictly less than 10 minutes
  remain. Public output has no ownership overlay or student identifier.

## Supabase security assumptions and boundaries

- Apply the migration as a trusted database owner with permission to create Auth
  triggers, extensions, policies, and definer functions. Definers are owned by that
  role and intentionally bypass RLS, using fully qualified objects and an empty
  `search_path`. Each callable mutation performs explicit authorization.
- Supabase validates JWTs and sets `auth.uid()` through PostgREST. Anonymous users
  get no mutation grants. Database passwords, owner access, and service-role keys
  must never reach browsers; those are privileged administrative capabilities.
- RLS is enabled on all application tables. Client roles have SELECT grants only;
  there are no direct write policies/grants. Admin reads are RLS-authorized; admin
  writes also use RPCs. The service/database owner remains a trusted bypass.
- Only `public` should be exposed through the application Data API; do not expose
  `app_private` or `auth`. Authenticated roles have private-schema usage solely to
  evaluate the explicitly granted boolean RLS helpers. They cannot read settings
  or invoke private cancellation/profile helpers.
- Email verification, banned-account status and `deleted_at` are checked against `auth.users`.
  Supabase soft deletion can leave the verified timestamp and a still-valid JWT
  intact. The `20261026000100` migration explicitly rejects these accounts in the
  shared guard used by RLS and all private RPCs, including admin mutations. Apply
  it to existing databases with `npm run db:migrate` locally or your owner migration runner.
  A non-campus signup can exist in Supabase Auth but receives no eligible student
  profile or booking access. [Phase 5](../docs/authentication.md) implements the
  signup/rejection UX and reads the allowlist through its narrow public RPC.
- Raw `users` and `bookings` are unavailable to guests. Safe lab/computer metadata
  is publicly readable through RLS; the occupancy query uses a sanitized definer
  RPC. Returned email snapshots are restricted to owners and administrators.

## Verification

From the repository root:

```bash
./scripts/test-database.sh
```

Requirements: Docker daemon access, Bash, Python 3, and access to Docker Hub for
the initial checksum-pinned official PostgreSQL 17 image. No Python/npm packages,
Supabase credentials, host database port, or persistent service are required. The
runner applies the migration to a fresh database, runs the seed twice, tests real
PostgreSQL permissions/RLS/constraints, and removes the container on exit. Test-only
trust authentication is confined to a container with networking disabled.

The suite uses independent database sessions for concurrent same-PC overlap,
same-user overlap, adjacent usage, per-user quota, maintenance in both orderings,
and privileged exclusion-constraint races. It also tests privacy, profile
provisioning, policy boundaries, cancellation history, and account deletion.

These tests emulate Supabase's JWT identity function and a minimal `auth.users`
schema. They **do not** verify hosted Auth email delivery, JWT verification,
PostgREST schema exposure, HTTP error mappings, frontend behavior, or accessibility.
Before production, apply to a disposable real Supabase project and repeat guest,
student, and admin calls through its Data API. Phase 8 provides the
[automated acceptance matrix and real-project checklist](../docs/validation.md),
[accessibility verification](../docs/accessibility.md) and
[complete setup/run guide](../docs/setup.md). Hosted integration and manual
assistive-technology checks remain pending rather than inferred from fixtures.
