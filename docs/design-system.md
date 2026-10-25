# Phase 3: design-system primitives

The canonical visual tokens live in `app/globals.css`. Component status labels,
icons and semantic class variants live in `lib/status/presentation.ts`. Changes
should be made at these layers and checked in both themes.

## Preview and development

Run `npm run dev`, then open `/design-system` on the same localhost port. The
homepage also links to the gallery in development. Its examples are illustrative:
they never query Supabase, identify an actual student, or create a booking.
The gallery and its homepage link are unavailable in production (the route returns
404), including its authenticated-ownership styling example.

The header now has a keyboard-operable Dark mode switch. Light is still the
default. next-themes persists the preference in `labpc-theme` and applies it before
hydration. The switch has a stable accessible name, checked state and footprint;
it waits for hydration before enabling interaction.

Next.js 16 gates its development WebSockets by origin. `allowedDevOrigins`
explicitly includes `localhost`, `127.0.0.1` and `[::1]`, allowing loopback access
when the development server binds `0.0.0.0`. No wildcard origins are enabled.

## Tokens and contrast corrections

Global tokens cover canvas, card, popover, primary/secondary actions, muted text,
destructive actions, borders, inputs, focus rings, radii, typography and all five
status presentations. Tailwind 4's inline theme exposes these as semantic utility
classes. `brand` is the crimson identity color; `accent` is the neutral hover
surface expected by shadcn/ui. Occupied styling never uses the brand/primary token.

The following adjustments resolve the specification review's contrast problems:

- Dark primary buttons retain `#FF4D55` with a dark `#0F172A` foreground, rather
  than white. Their darker `#E31B23` hover background uses white. The foreground
  and background switch together without a color tween that could introduce an
  intermediate low-contrast pairing.
- The original subtle structural border tokens remain available as `border` for
  decorative dividers. `input` is a stronger essential-control boundary:
  `#64748B` in light mode and `#94A3B8` in dark mode.
- Light status borders are strengthened to `#15803D`, `#BE123C`, `#B45309`,
  `#64748B`, and the specified crimson, respectively. Dark status borders use
  opaque semantic colors. These replace the pastel/translucent boundaries where
  they would not provide 3:1 non-text contrast against the actual fill.
- Dark status fills are opaque equivalents of the specified alpha colors blended
  over `#1E293B`. Text and border contrast no longer depend on an unknown parent
  surface. Complete dark overrides prevent accidental light-token inheritance.

Normal text pairings are tested at 4.5:1, and status-control borders against their
fills at 3:1. Brand, status and destructive semantics remain separate. Palette
corrections do not establish full WCAG conformance on their own.

The typography scale is lab title `24/32`, card title `18/24`, body `14/20` and
caption `12/16`, in rem units so it responds to text resizing. Tailwind Merge knows
these custom font-size names and retains them alongside semantic foreground
classes. Time displays use tabular numerals. Existing self-hosted Latin/Korean
fonts remain in use.

## Primitives

### Button

`components/ui/button.tsx` exports the native `Button` and shared `buttonVariants`.
Variants are primary, secondary, outline, destructive and ghost. Targets are at
least 44px in each dimension at default text size, with wrapping labels and visible
focus. Native disabled behavior is preserved without fading important text.
Use `buttonVariants` for navigation links instead of nesting interactive elements;
do not present a disabled anchor as a native disabled button. Destructive styling
is only a visual primitive: actual admin cancellation still needs an explicit
confirmation dialog in Phase 7.

### StatusBadge and PCStatusCard

`StatusBadge` supplies the semantic fill, border, icon and text for a display state.
`PCStatusCard` accepts a sanitized `PublicWorkstation` row. It displays lab name,
PC number, status and a Seoul/KST end time where relevant. An invalid/missing end
time is described as unavailable instead of throwing or inventing one.

Without `onSelect`, a card is a named, non-focusable article. With `onSelect`, it is
a native button with a complete accessible name and a minimum 48px height. It does
not contain nested interactive elements. Optional controlled `selected` state
exposes `aria-pressed`. A disabled action displays its reason; maintenance always
disables selection. Occupied/ending-soon cards remain selectable so a student can
inspect future slots in a later phase. Disabled and selected presentation never
change database authority.

Ownership uses the explicit `PCViewer` union. Guests receive only public status;
authenticated ownership overlays apply only to occupied/ending-soon states.
Maintenance takes priority, and available PCs cannot be shown as the user's
current reservation. The component does not discover identity or authorize an
action; later callers must obtain ownership from the student's protected query,
while public payloads stay sanitized.

### LiveStatusIndicator and StatusAnnouncement

The indicator receives `state` (`loading`, `ready`, `error`, `paused`) and an
optional successful `updatedAt` timestamp in milliseconds. It does not poll or
invent successful updates. Only a valid timestamp plus a mounted clock can show
Live. After one 30-second polling interval without an update, it shows Update
delayed. Errors and pauses have explicit labels and icons. During the stable
server/initial-client render, an absolute Seoul time avoids hydration mismatches.
The mounted timer updates age text and is cleaned up on unmount.

The timer container explicitly uses `aria-live="off"` so it does not announce
every elapsed second. `StatusAnnouncement` is a separate concise, atomic, polite
region. A dashboard should render exactly one and supply only meaningful batched
status changes. The whole PC grid must never be made live. Actual query polling
and status-diff announcements are implemented by the [Phase 4 homepage](public-homepage.md).

## Motion and reflow

Cards use a one-second fill/border transition when their state changes. The button
element is retained, preserving keyboard focus. There is no continuous pulse/ping
or scale animation. A reduced-motion media query removes animations, transitions
and smooth scrolling, while text/icons/borders still update immediately.

Cards allow labels and icons to wrap, rather than truncating an end time. The
gallery uses two columns at ordinary mobile text sizes and can stack examples
when enlarged text needs more room. At a 320px viewport with 200% root text sizing,
the gallery must not cause horizontal overflow. Future lab-grid implementations
must retain this reflow behavior as well as the specified normal mobile layout.

## Verification and remaining release checks

From the repository root:

```bash
npm run typecheck
npm run lint
npm test
npm run test:browser
npm run build
npm run test:smoke
```

The browser suite starts/reuses the development server on loopback port 3000 and
uses real Chromium. It uses `/usr/bin/chromium` when available; otherwise install
the Playwright browser with `npx playwright install chromium`, or set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an installed Chromium executable. No
Supabase credentials are required. Traces/screenshots are written to ignored
`test-results/`; Playwright stops only a server it started itself.

Browser checks exercise keyboard theme changes and persistence, status accessible
names, native disabled behavior, focus retention, reduced motion, feed freshness,
text/hover/border contrast, automated axe checks in both themes, mobile touch
targets, and 320px reflow with text resizing. Unit tests cover ownership priority,
clock boundaries, invalid timestamps and deterministic Seoul times. Production
smoke checks verify that the developer gallery is not exposed.

Automated axe checks and text-resize tests do not certify WCAG conformance or
replace manual assistive-technology testing. Screen-reader behavior, physical
touch devices, browser zoom across supported engines, and the actual booking/
cancellation/admin flows still need the later acceptance/release checks. Public live
availability is added by Phase 4, [auth forms](authentication.md) by Phase 5 and
[booking/cancellation](student-dashboard.md) by Phase 6. [Phase 7](admin-panel.md)
adds maintenance switches, admin ledger cards and explicit destructive confirmations.
Phase 8 provides the [accessibility release checklist](accessibility.md) and
[acceptance coverage](validation.md), including the implemented booking/admin
flows. Manual assistive-technology and physical-device sign-off remains pending.
