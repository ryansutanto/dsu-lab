# Accessibility verification

Target: WCAG 2.2 AA for the implemented public, authentication, student and admin
flows. The product additionally asks for 44×44px primary targets and mobile PC
controls at least 48px high. The 44px standard is a project rule, not the literal
WCAG 2.2 minimum. Automated axe checks cover only a subset of requirements.

## Automated evidence

Run `npm run verify`, or the individual browser commands in
[validation](validation.md). Both themes are checked on the gallery, public page,
signup form, student dashboard and admin panel, including confirmation dialogs.
The suites cover semantic names/states, measured text/control contrast in the
gallery, focus visibility, native disabled controls, theme persistence, reduced
motion, concise status changes and 320px reflow with 200% root text sizing.

The student flow now uses keyboard input for date, duration, PC, hourly slot,
confirmation, cancellation reason and history. It verifies modal Tab/Shift+Tab
containment, Escape focus return, safe initial focus and focused success messages.
Student/admin tests measure actual primary-control bounds before text resizing;
radio input hit areas include their associated labels. This is Chromium evidence,
not proof of every browser/device or assistive-technology combination.

## Manual release checklist

Use a configured disposable Supabase project with genuine student and staff
accounts, and a second student for conflicts. Test both themes with live data,
empty data, expired sessions, loading and connection failure. Record browser/OS,
screen reader/version, date, result and issue links for each check. Leave a box
unchecked until someone actually performs the check.

- [ ] **Keyboard order and visibility:** Start at the address bar. Tab to Skip to
  main content, activate it, then traverse theme, navigation and forms. Focus order
  follows content, focus is visible and unobscured, and no hover-only action is
  needed. Check sticky/browser UI does not cover the focused control.
- [ ] **Booking and cancellation:** Using only Tab, Shift+Tab, arrows, Space and
  Enter, sign in, choose the KST date/duration/PC/hour, confirm, then cancel from
  My Reservations and find the retained row in History. Disabled slots expose
  their reason and selected states are understandable without color.
- [ ] **Dialog behavior:** Review reservation, student cancellation, admin force
  cancellation and maintenance confirmation each have an announced title and
  meaningful details. Focus enters on Go back, stays inside with Tab/Shift+Tab,
  and returns to the invoker on Escape. Pending writes cannot be submitted twice;
  completed writes move focus to the result message.
- [ ] **Admin tasks:** Operate maintenance switches, conflict review, ledger
  filters/pages, audit disclosures and force cancellation entirely by keyboard.
  Confirm destructive actions name the affected student, PC and time; backing
  out changes no record. Search/filter validation points to the relevant problem.
- [ ] **Screen reader — Windows:** With NVDA and a supported Chromium/Firefox
  browser, navigate headings/landmarks, read PC names/status/end times, operate
  native radio/date controls and dialogs, and complete booking/cancellation.
  Record the browser and NVDA versions actually used.
- [ ] **Screen reader — Apple:** Repeat core tasks with VoiceOver and Safari on
  macOS and/or iOS. Native date fields, switch checked state, slot pressed state,
  audit disclosures and dialog focus must remain usable.
- [ ] **Live announcements:** While focused on a PC/hour control, wait through at
  least two unchanged 30-second polls: the full grid and second-by-second freshness
  timer are not repeatedly announced. Change a status in another session: hear
  one concise meaningful summary; focus stays in place. Verify failure/recovery
  and booking/cancellation/conflict messages are announced intelligibly.
- [ ] **Zoom and text:** Use actual browser zoom at 200% and a 320 CSS-pixel
  effective viewport (for example 1280px at 400% zoom). Complete main tasks without
  horizontal page scrolling, clipped labels or hidden actions. Test text spacing
  overrides (line 1.5×, paragraph 2×, letter 0.12em, word 0.16em) without loss.
- [ ] **Contrast and forced colors:** Check actual status/control/focus pairings
  in both themes, including hover, selected, disabled and error states. Use OS
  high-contrast/forced-colors mode; icons, text and boundaries still distinguish
  state without relying on background color.
- [ ] **Motion and physical touch:** Enable reduced motion in the OS before
  loading and while open. No scale/ping animation is forced. On a physical touch
  device, activate date, radio labels, PC/slot controls, dialog actions and admin
  switches without precision gestures or accidental neighboring actions.
- [ ] **Auth and error recovery:** Autofill/password managers work; errors have
  labels and actionable text; invalid/expired links and lost-response uncertainty
  do not trap focus or invent success. Re-authentication clears prior private data.

## Sign-off record

| Field | Record |
| --- | --- |
| Build/commit and configured environment | Pending |
| Tester and date (Asia/Seoul) | Pending |
| Browser, OS, assistive technology versions | Pending |
| Checks performed / failures / issue links | Pending |
| Retest result and release decision | Pending |

No manual screen-reader, physical-device or multi-engine sign-off was performed
in this cloud environment. The unchecked release items are intentionally retained.
