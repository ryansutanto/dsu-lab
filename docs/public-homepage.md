# Phase 4: public live status

Run `npm run dev` and open `http://localhost:3000`. The homepage shows campus
capacity, per-lab available counts and the workstation matrix. The crimson
“Login with Campus Email” link leads to the [Phase 5 sign-in flow](authentication.md).

## Data and privacy

The browser uses TanStack Query to fetch `GET /api/public/status`. That dynamic,
uncached Route Handler calls only `get_public_pc_status()` using a server-only
anonymous Supabase client with the public publishable/anon key. The client never
reads request cookies, forwards browser authorization, or queries profile,
reservation or computer tables directly. Browser requests omit credentials too.
There is no service-role key and no authenticated ownership overlay on this page.

The server and browser validate the same strict six-column RPC contract: computer
ID, lab ID/name, PC number, effective status and occupied-until time. Unexpected
columns (including identity fields), duplicate PCs/slots, inconsistent status/end
times and inventory beyond four labs with four PCs each are rejected. Errors
return only a generic unavailable response, never SQL/Auth diagnostics or invalid
payloads. The endpoint uses a ten-second upstream timeout; browser requests have
a fifteen-second timeout and consume query cancellation signals.

Apply the Phase 1 migration/seed to a development Supabase project and configure
both settings in `.env.local` as described in [the environment contract](app-foundation.md).
Restart development after changes, or rebuild for production. With both settings
absent, the app still runs locally and the endpoint returns HTTP 503. Production
does not substitute test fixtures or simulated availability.

## Refresh and presentation

The query refreshes every 30 seconds, including when the document is hidden,
and refetches stale data on focus/reconnection. Browser background timer throttling
and offline conditions can delay requests; the indicator shows delayed, paused or
unavailable states instead of claiming fresh data. A transient failure gets at
most one automatic retry; malformed data is not retried automatically. Refresh
and retry buttons provide an explicit recovery path.

Initial loading shows neutral placeholders without fabricated counts. A valid
empty result shows a no-labs message. Failed background refreshes retain the last
successful snapshot and timestamp, with a visible warning. Only successful reads
advance the timestamp. Partial active inventory is shown as returned by the RPC;
unlisted PCs are never invented to fill the nominal 16-PC layout.

Ending-soon PCs count as occupied; maintenance PCs count toward total capacity
and have their own summary count. Counts use returned active inventory. Times
are explicitly KST. Availability reflects reservations rather than physical
presence, and the page explains that booking hours still apply.

Labs use one column on mobile, two on tablet and four on desktop. Each ordinary
mobile/tablet lab has a 2×2 PC grid. Desktop labs stack PCs within each column;
narrow containers at enlarged text sizes also stack cards to preserve readable
content. Public cards are static articles. Status
semantics use text, icon and border as well as color, in both themes.

One atomic polite region announces initial availability, feed interruptions,
recovery and meaningful changes. One or two changes get concise PC descriptions;
larger batches get a count and capacity summary. Unchanged polls and freshness
timer ticks do not rewrite the announcement. The full grid is not a live region.

## Verification

```bash
npm run typecheck
npm run lint
npm test
npm run test:browser
npm run build
npm run test:smoke
```

Unit tests cover strict payload/privacy validation, aggregation and diff messages,
query settings/error handling, and the Route Handler's sanitized RPC-only behavior.
Real Chromium tests use isolated API fixtures for the full 16-PC view, loading,
failure/empty/recovery, a 30-second hidden-document poll, silent unchanged polls,
cookie omission, the login link, responsive layouts and automated axe checks in
both themes. The production smoke test checks the real unconfigured endpoint's
safe 503 response and cache headers. Fixtures live only under `tests/`.

No hosted Supabase settings are present in this checkout, so actual hosted RPC
connectivity remains unverified. Tests with mocked transport do not establish
hosted availability or replace manual screen-reader/physical-device checks.
The Phase 1 status contract and policies are unchanged. Phase 5 adds authentication
and [Phase 6](student-dashboard.md) adds booking/cancellation. [Phase 7](admin-panel.md)
adds admin controls without changing the guest status/identity boundary.
