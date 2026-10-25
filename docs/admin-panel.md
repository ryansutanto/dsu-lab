# Phase 7: admin panel

The protected `/admin` page now provides all workstation maintenance controls,
active/future conflict review, a filtered master reservation ledger, force
cancellation and cancellation audit details. Controls are keyboard reachable and
work in both themes; neither actions nor audit records depend on hover.

## Setup and localhost

Keep the [authentication](authentication.md) and [student dashboard](student-dashboard.md)
configuration, and apply all migrations in filename order, including:

```text
supabase/migrations/20261025000200_admin_reads.sql
```

Provision a verified staff account and grant its exact UUID an admin profile using
the trusted database-owner procedure in [database setup](../supabase/README.md).
There is no public role-elevation endpoint, domain-based admin rule or service-role
client in the application. For a local trial, the separate
[CLI setup](development-trial.md) explicitly provisions one development admin.

Run `npm run dev`, open `http://localhost:3000/auth/login?next=/admin`, and sign in
with that account. The application still runs with no Supabase settings, but
protected pages then redirect to account-unavailable. A standalone PostgreSQL
installation does not replace Supabase Auth/PostgREST. The local trial supplies
these services; no production administrator is provisioned by that process.

## Authorization and private transport

The page calls `requireAdmin()` before rendering. Every admin API request separately
verifies identity with `getUser()`, reads the database-controlled profile role and
checks the stale-account fence. Request bodies, email domains and Auth metadata
never grant administration. Read RPCs repeat the current database membership check;
the existing mutation RPCs continue to authorize and lock their own transactions.

| Endpoint | Method | Database operation |
| --- | --- | --- |
| `/api/admin/inventory` | GET | New `get_admin_inventory()` |
| `/api/admin/ledger` | POST, read-only | New `get_admin_reservation_ledger(...)` |
| `/api/admin/conflicts?computer_id=UUID` | GET | Existing `get_maintenance_conflicts(UUID)` |
| `/api/admin/maintenance` | POST | Existing `set_computer_maintenance(UUID, BOOLEAN)` |
| `/api/admin/cancel` | POST | Existing `admin_cancel_booking(UUID, TEXT)` |

All responses preserve request-scoped cookie writes and private/no-store headers.
The account header is a stale-screen fence, not identity or authorization. POSTs
accept bounded same-origin JSON only; a role/actor override is rejected. Ledger
search uses a read-only POST so student-email search terms stay out of URLs and
access-log paths. No new mutation permits GET.

Strict server/browser schemas validate inventory, ledger filters/pages, actor
identity, conflict lists and mutation acknowledgements before caching/rendering.
Raw provider and SQL diagnostics are never shown. Admin query keys live under the
verified account's `admin` namespace. A lost role/session hides private admin UI,
purges that namespace and fully navigates through the server account checks.
Direct student calls and forged metadata cannot read the ledger or perform writes.

## Maintenance workflow

The inventory includes all 16 PCs, including inactive inventory/labs, and displays
the actual `active`/`maintenance` operational state with an accessible switch.
Operational does not mean currently unreserved or within opening hours. Turning
maintenance off does not activate an inactive lab/PC or bypass scheduling rules.

Switching an operational PC toward maintenance opens a review panel and fetches
all its current/future confirmed reservations. Existing conflicts show recorded
student email and KST start/end times. Each cancellation is explicit and uses the
same destructive confirmation as the ledger; there is no bulk or automatic
cancellation. After handling a conflict, the panel refetches before enabling its
maintenance action. Ended/cancelled rows cease to block when the read is refreshed.

Only an error-free, unpaused, completed check with no conflicts permits the
maintenance confirmation dialog. A pending operation disables duplicate submission
and Escape dismissal. Switch state changes only after a validated write and fresh
inventory read. Disabling existing maintenance uses an explicit switch click and
the same authorized state-setting RPC.

Preflight is advisory: `set_computer_maintenance` still locks the computer and
checks for reservations at write time. If a reservation arrives after the review,
the write returns `maintenance_conflict`; the UI leaves maintenance off, shows
the warning and refreshes the conflict list. It never deletes or silently cancels
the newly conflicting booking. The Phase 1 write functions are unchanged.

## Ledger and audit

Filters combine case-insensitive **literal substring** email search, lab, PC,
inclusive KST date range and permanent status (`confirmed`/`cancelled`/all).
Percent and underscore are ordinary search characters, not SQL wildcards.
Date filtering matches reservations overlapping the selected calendar days using
half-open time ranges; it filters reservation time, not cancellation time. Reversed
ranges are rejected on both client and server. Changing lab clears the draft PC
selection; Apply filters resets pagination to page one.

Results use ten-row counted pagination, sorted by start descending with a stable
booking-ID tie-breaker in the same database snapshot. The ledger uses responsive
cards rather than forcing a wide table on a phone. Confirmed active/ended/upcoming
labels derive from the clock; they are not additional stored booking states.

Every record offers a keyboard-operable Audit record disclosure with booking ID,
creation and update times, and cancellation actor UUID when present. Cancelled
rows also show cancellation time, reason and an optional current profile email for
the actor. That directory email is not an immutable historical email snapshot;
the UUID is the stored actor reference. Deleted actor/profile references are shown
as unavailable rather than inventing an identity. Deleted student records retain
the existing booking email snapshot, cancellation reason and historical booking.

Force cancellation works for another student's confirmed booking, including an
ended booking. Its destructive dialog names the student, PC and time, explains the
effect and accepts an optional reason of up to 1,000 characters. Only the existing
`admin_cancel_booking` RPC updates the row and records `cancelled_at`, `cancelled_by`
from the authenticated actor, and the reason. It never deletes the booking.
Already-cancelled records cannot be cancelled again or have their original audit
silently overwritten by this UI.

After writes, the app invalidates the current account's admin/student reads and
public status. Other users refresh through their normal polling; database checks
remain authoritative throughout. Mutation retries are disabled. A lost/malformed
response is reported as an unconfirmed result and triggers fresh reads, since a
write may have committed. The UI never guesses success or automatically repeats it.

## Failure handling and verification

Inventory, ledger and conflict reads poll every 30 seconds, including background
visibility where browser scheduling permits. Loading, empty, unavailable and
paused states are explicit. Failed refreshes retain clearly marked snapshots and
disable actions relying on those snapshots. Retry/refresh controls remain visible.
Success and actionable error messages have concise live announcements; timers and
the full ledger are not live regions. Native dialogs provide focus containment,
Go back/Escape and focus restoration. Layout supports 320px and 200% text resizing.

```bash
npm run typecheck
npm run lint
npm test
npm run test:database
npm run test:auth-browser
npm run test:browser
npm run build
npm run test:smoke
```

Real PostgreSQL tests check admin-only reads, membership revocation, inactive
inventory, literal email/combined filtering, KST overlap boundaries, pagination,
ended force cancellation and retained deleted-account audit. Existing maintenance/
booking races and cancellation authorization tests still exercise the unchanged
write paths. Unit tests verify HTTP authorization, account fences, CSRF, strict
payloads, RPC-only writes, uncertain outcomes and private cache invalidation.

Chromium's isolated fixture suite exercises explicit conflict handling, a new
booking after preflight, pending switch behavior, all filters/pagination, ended
cancellation/audit, role revocation with unchanged JWT metadata, rejected student
calls, recovery, lost responses without retries, keyboard dialogs, both themes,
automated axe and mobile reflow. The fixture's admin profiles are explicit test
records, not production elevation rules. It is never imported by the application.

Hosted Supabase configuration, real Auth/PostgREST behavior and production staff
provisioning still require a development project. Tests do not verify hosted email
delivery or certify WCAG conformance. Phase 8 adds the [acceptance matrix](validation.md)
and [manual accessibility checklist](accessibility.md); hosted integration and
assistive-technology/device sign-off remain pending. No production data was changed.
