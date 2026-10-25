# Phase 6: student booking dashboard

The protected `/dashboard` now provides date/duration selection, the 16-PC lab
matrix, hourly slots, booking confirmation, My Reservations and cancellation.
Current PC status and future slot availability have separate labels: a PC that
is occupied now may still be selected to inspect future slots. Only the signed-in
account's private feed supplies the “Your Reservation” overlay.

## Setup and local use

Keep the [Phase 5 authentication setup](authentication.md), including verified
accounts, approved domains and provider email configuration. Apply the migrations
in filename order, including:

```text
supabase/migrations/20261025000100_student_booking_reads.sql
```

Run `npm run dev`, open `http://localhost:3000/auth/login`, and sign in with a
verified account provisioned by the database trigger. `/dashboard` remains guarded
when opened directly. Missing configuration still redirects to account-unavailable;
there is no production/demo authentication bypass. A standalone PostgreSQL server
does not supply Supabase Auth or PostgREST.

Schedules and domains remain authoritative database configuration. The Phase 1
seed's operating hours are unconfirmed development defaults, and no new DSU domain,
quota or operational policy is invented by this phase.

## Data paths and privacy

| App endpoint | Method | Database operation |
| --- | --- | --- |
| `/api/student/availability?date=YYYY-MM-DD&duration=1` | GET | `get_student_booking_context(p_date, p_duration_hours)`; omitted date means database today |
| `/api/student/reservations?view=upcoming&page=1` | GET | `get_my_reservations(p_view, p_page)` |
| `/api/student/book` | POST | Existing `reserve_pc(p_computer_id, p_start_time, p_duration_hours)` |
| `/api/student/cancel` | POST | Existing `cancel_booking(p_booking_id, p_reason)` |

Each handler verifies the session with `getUser()` and reads its database profile.
It uses a request-scoped public-key/RLS client and preserves cookie writes and
private/no-store headers. POSTs use the same bounded, same-origin JSON guard as
authentication. No route accepts a caller-selected actor or a role override.

`X-LabPC-Account` must match the verified account, and returned private payloads
must match it too. This is a fence against submitting a form rendered for an old
account after another tab changes the cookies; it grants no authorization. Only
the verified JWT's `auth.uid()` supplies the RPC actor. A mismatch requests a
dashboard reload without performing a write.

The new read RPCs are granted only to `authenticated`, explicitly verify profile
membership, and use fully qualified objects with an empty search path. Future
occupancy is reduced to `reserved`/`user_overlap` flags. Responses contain no other
student's booking ID, email, name or account identifier. My Reservations explicitly
filters `user_id = auth.uid()` even for admins and returns only personal rows and
workstation labels. Inactive-inventory labels remain available for one's own history.
The guest status contract is unchanged.

Server and browser validate strict payload schemas, inventory uniqueness, slot
counts/times, account identity and RPC outcomes before caching/rendering success.
Unknown fields or malformed results are rejected, and raw Auth/SQL diagnostics
are never shown. Private query keys include account, date, duration, view and page;
signals cancel obsolete reads, and the existing auth boundary removes private data
on account transitions. New page instances are also keyed by the verified account.

## Time, selection and correctness

The database returns the KST calendar window and its clock. The date picker spans
today through today plus seven days, inclusive. Both duration choices show all 24
hour-boundary starts. Past, closed, missing-schedule, maintenance, reserved and
personal-overlap slots have explicit text and disabled controls. Two-hour slots
must fit entirely inside that day's hours, including a configured `24:00` close.
All displayed dates/times explicitly use KST regardless of the browser timezone.

The browser anchors elapsed time to each successful database snapshot and disables
starts/cancellations as they pass between 30-second polls. It keeps date/duration
controls mounted during a selection change while disabling submission against
placeholder slots. A failed/paused feed retains a marked snapshot but blocks booking;
an out-of-window selection offers a return-to-today action.

Availability is advisory. The unchanged `reserve_pc` transaction rechecks verified
eligibility, time, schedule, maintenance, both overlap constraints, adjacent-use
chains and any configured quota under the existing locks/constraints. The slot read
does not promise that a continuous-use/quota check or a concurrent write will succeed.
No direct client table inserts/updates are added.

Booking requires a native modal confirmation with date, PC and duration. Native
dialog focus containment, Escape/Go back and focus restoration support keyboard
use. Pending operations disable duplicate submissions and closing via Escape;
the UI claims confirmation only after a validated successful RPC response. A stale
dialog cannot confirm a newly unavailable or elapsed start.

`booking_conflict` displays “This PC was just reserved by another student” and
immediately refreshes availability. Other domain outcomes have actionable messages.
Mutation retries are disabled. A timeout, lost response or malformed success is
reported as an **unconfirmed result**, since the transaction may have committed;
the page refreshes My Reservations before suggesting another attempt. It never
converts that uncertainty into optimistic success or an automatic duplicate write.

## Personal reservations and cancellation

Upcoming & active shows confirmed rows whose end is still future. History contains
cancelled and ended rows. Both views use deterministic database pagination with
ten rows per page, a total count, stable ID tie-breaking and a shared snapshot.
The active/ended labels are derived, not new permanent booking statuses.

Cancellation is available only for an unended confirmed reservation, requires an
explicit confirmation, and accepts an optional reason up to 1,000 characters.
A changed/interrupted list disables stale dialog confirmation. Cancellation uses
only the owner-authorizing RPC, retains the row/audit fields, and refreshes private
feeds, slot availability and the public status query. Ended, already-cancelled and
unavailable/other-owner IDs receive safe domain messages. Losing domain eligibility
does not remove the existing right to cancel one's own unended reservations.

## Verification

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

The PostgreSQL suite applies all migrations in a disposable PostgreSQL 17 container.
New checks exercise context privacy/privileges, date windows, hours, duration,
maintenance, overlaps, revoked eligibility, owner-only personal feeds, inactive
labels and pagination. Existing real constraint and concurrency tests continue
to exercise the unchanged booking/cancellation transaction paths.

Unit tests check endpoint authentication, account fences, CSRF, strict payloads,
safe RPC-only mutations, uncertain results and cache invalidation. The isolated
Chromium suite uses the Phase 5 fixture services and exercises booking/cancellation,
no optimistic success/double submission, conflict refresh, a lost response after
commit, disabled choices, failure recovery, pagination, ownership, expiry, both
themes, native-dialog keyboard behavior, automated axe checks and 320px/200% reflow.
Fixtures remain under `tests/` and are not an alternative application backend.

The [local trial](development-trial.md) supplies seeded accounts and a real local stack. Hosted Auth/PostgREST
integration, real email delivery and deployed cookies/redirects remain unverified.
Automated accessibility checks do not replace manual assistive-technology testing.
[Phase 7 administration controls](admin-panel.md) are implemented. Phase 8 provides
the [automated acceptance matrix](validation.md), [manual accessibility checklist](accessibility.md)
and [complete setup guide](setup.md); hosted integration and manual sign-off remain pending.
