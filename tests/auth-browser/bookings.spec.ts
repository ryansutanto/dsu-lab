import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function login(page: Page, name: string) {
  await page.goto("/auth/login");
  await page.getByLabel("Campus email", { exact: true }).fill(`${name}@students.example.test`);
  await page.getByLabel("Password", { exact: true }).fill("Fixture password 123!");
  const response = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/student/availability" && response.ok());
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your reservations", exact: true })).toBeVisible();
  const data = await (await response).json();
  await expect(page.getByLabel("Booking date (KST)")).toHaveValue(data.date);
  return { accountId: data.account_id as string, tomorrow: new Date(Date.parse(data.window_start) + 86_400_000).toISOString().slice(0, 10) };
}
async function selectSlot(page: Page, day: string, hour = "09:00", duration: 1 | 2 = 1) {
  await page.getByLabel("Booking date (KST)").fill(day);
  if (duration === 2) await page.getByRole("radio", { name: "2 hours", exact: true }).check();
  await page.getByRole("button", { name: /^Lab A PC-01,/ }).click();
  const end = `${String(Number(hour.slice(0, 2)) + duration).padStart(2, "0")}:00`;
  const slot = page.getByRole("group", { name: "Hourly start times" }).getByRole("button", { name: `${hour}–${end} KST, Available`, exact: true });
  await expect(slot).toBeEnabled();
  await slot.click();
  await page.getByRole("button", { name: "Review reservation", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Confirm your reservation" })).toBeVisible();
}
test("an invalid date request can recover to today without reloading the dashboard", async ({ page }) => {
  const { tomorrow } = await login(page, "date-recovery");
  const today = new Date(Date.parse(tomorrow) - 86_400_000).toISOString().slice(0, 10);
  await page.route("**/api/student/availability*", (route) => new URL(route.request().url()).searchParams.has("date")
    ? route.fulfill({ status: 400, json: { outcome: "invalid_request" } }) : route.continue());
  await page.getByLabel("Booking date (KST)").fill(tomorrow);
  await expect(page.getByRole("button", { name: "Return to today", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Return to today", exact: true }).click();
  await expect(page.getByLabel("Booking date (KST)")).toHaveValue(today);
  await expect(page.getByRole("button", { name: /^Lab A PC-01,/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Return to today", exact: true })).toHaveCount(0);
});
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let step = 0; step < 100; step++) {
    if (await target.evaluate((node) => node === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Control could not be reached by Tab: ${await target.getAttribute("aria-label")}`);
}
test("keyboard-only booking and cancellation preserve dialog focus, selection and history", async ({ page }) => {
  // Login is a precondition; every booking/cancellation interaction uses keys.
  const { tomorrow } = await login(page, "keyboard-student");
  const date = page.getByLabel("Booking date (KST)");
  await date.focus();
  // Chromium's en-US date editor advances after each complete month/day segment.
  for (let step = 0; step < 3; step++) await page.keyboard.press("ArrowLeft");
  const [year, month, day] = tomorrow.split("-");
  await page.keyboard.type(month);
  await page.keyboard.type(day);
  await page.keyboard.type(year);
  await page.keyboard.press("Tab");
  await expect(date).toHaveValue(tomorrow);
  const twoHours = page.getByRole("radio", { name: "2 hours", exact: true });
  await tabTo(page, page.getByRole("radio", { name: "1 hour", exact: true }));
  await page.keyboard.press("ArrowRight");
  await expect(twoHours).toBeChecked();
  const pc = page.getByRole("button", { name: /^Lab A PC-01,/ });
  await tabTo(page, pc);
  await page.keyboard.press("Enter");
  await expect(pc).toHaveAttribute("aria-pressed", "true");
  const slot = page.getByRole("button", { name: "09:00–11:00 KST, Available", exact: true });
  await tabTo(page, slot);
  await page.keyboard.press("Space");
  await expect(slot).toHaveAttribute("aria-pressed", "true");
  const review = page.getByRole("button", { name: "Review reservation", exact: true });
  await tabTo(page, review);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Confirm your reservation" });
  await expect(dialog.getByRole("button", { name: "Go back" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Confirm reservation", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Go back" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(review).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "Go back" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Reservation confirmed:/)).toBeFocused();
  const cancel = page.getByRole("list", { name: "Your reservations", exact: true }).getByRole("button", { name: "Cancel reservation", exact: true });
  await tabTo(page, cancel);
  await page.keyboard.press("Enter");
  const cancellation = page.getByRole("dialog", { name: "Cancel this reservation?" });
  await expect(cancellation.getByRole("button", { name: "Go back" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await expect(cancellation.getByLabel("Reason (optional)")).toBeFocused();
  await page.keyboard.type("Keyboard cancellation");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(cancellation.getByRole("button", { name: "Confirm cancellation", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Reservation cancelled\./)).toBeFocused();
  await tabTo(page, page.getByRole("button", { name: "History", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("list", { name: "Your reservations", exact: true }).getByText("Cancellation reason: Keyboard cancellation", { exact: true })).toBeVisible();
});
test("two-hour booking confirms only after the response, prevents duplicate submission, and cancels with history", async ({ page }) => {
  const { tomorrow } = await login(page, "book-success");
  await expect(page.getByText("You have no upcoming or active reservations.", { exact: true })).toBeVisible();
  await selectSlot(page, tomorrow, "09:00", 2);
  const dialog = page.getByRole("dialog", { name: "Confirm your reservation" });
  await expect(dialog.getByRole("button", { name: "Go back" })).toBeFocused();
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/student/book", async (route) => { calls++; await gate; await route.continue(); });
  await dialog.getByRole("button", { name: "Confirm reservation", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Submitting…" })).toBeDisabled();
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(page.getByText(/^Reservation confirmed:/)).toHaveCount(0);
  expect(calls).toBe(1);
  release();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText(/^Reservation confirmed:/)).toContainText("09:00–11:00 KST");
  const list = page.getByRole("list", { name: "Your reservations", exact: true });
  await expect(list.getByRole("article")).toHaveCount(1);
  expect(calls).toBe(1);
  await list.getByRole("button", { name: "Cancel reservation", exact: true }).click();
  const cancel = page.getByRole("dialog", { name: "Cancel this reservation?" });
  await page.keyboard.press("Escape");
  await expect(cancel).not.toBeVisible();
  await list.getByRole("button", { name: "Cancel reservation", exact: true }).click();
  await cancel.getByLabel("Reason (optional)").fill("Schedule changed.");
  await cancel.getByRole("button", { name: "Confirm cancellation", exact: true }).click();
  await expect(page.getByText(/^Reservation cancelled\./)).toBeVisible();
  await expect(page.getByText("You have no upcoming or active reservations.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(list.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(list.getByText("Cancellation reason: Schedule changed.", { exact: true })).toBeVisible();
  await expect(list.getByRole("button", { name: "Cancel reservation", exact: true })).toHaveCount(0);
});
test("a database race shows a friendly conflict and immediately refreshes the slot", async ({ page }) => {
  const { tomorrow } = await login(page, "race-student");
  await selectSlot(page, tomorrow, "10:00");
  await page.getByRole("dialog").getByRole("button", { name: "Confirm reservation", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This PC was just reserved by another student" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Hourly start times" }).getByRole("button", { name: "10:00–11:00 KST, Reserved", exact: true })).toBeDisabled();
  await expect(page.getByText(/^Reservation confirmed:/)).toHaveCount(0);
});
test("a committed booking with a lost response is not retried or falsely declared failed", async ({ page }) => {
  const { tomorrow } = await login(page, "lost-response");
  let calls = 0;
  await page.route("**/api/student/book", async (route) => { calls++; await route.fetch(); await route.abort("failed"); });
  await selectSlot(page, tomorrow);
  await page.getByRole("dialog").getByRole("button", { name: "Confirm reservation", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "the request may have completed" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Your reservations", exact: true }).getByRole("article")).toHaveCount(1);
  expect(calls).toBe(1);
  await expect(page.getByText(/^Reservation confirmed:/)).toHaveCount(0);
});
test("past, closed, reserved, missing-hours and maintenance choices are disabled", async ({ page }) => {
  const { tomorrow } = await login(page, "disabled-slots");
  await page.getByRole("button", { name: /^Lab A PC-01,/ }).click();
  await expect(page.getByRole("button", { name: "00:00–01:00 KST, Past", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: /^Lab A PC-04, Maintenance/ })).toBeDisabled();
  await page.getByLabel("Booking date (KST)").fill(tomorrow);
  await page.getByRole("radio", { name: "2 hours", exact: true }).check();
  await expect(page.getByRole("button", { name: "17:00–19:00 KST, Closed", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: /^Lab A PC-02,/ }).click();
  await expect(page.getByRole("button", { name: "09:00–11:00 KST, Reserved", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: /^Lab D PC-01,/ }).click();
  await expect(page.getByRole("button", { name: "10:00–12:00 KST, Hours unavailable", exact: true })).toBeDisabled();
});
test("cached availability remains visible on failure but cannot be booked until recovery", async ({ page }) => {
  const { tomorrow } = await login(page, "refresh-recovery");
  await selectSlot(page, tomorrow);
  await page.keyboard.press("Escape");
  await page.route("**/api/student/availability*", (route) => route.fulfill({ status: 503, json: { outcome: "unavailable", private: "private fixture diagnostic" } }));
  await page.getByRole("button", { name: "Refresh availability", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Displayed availability may be out of date" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review reservation", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: /^Lab A PC-01,/ })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("private fixture diagnostic");
  await page.unroute("**/api/student/availability*");
  await page.getByRole("button", { name: "Refresh availability", exact: true }).click();
  await expect(page.getByRole("button", { name: "Review reservation", exact: true })).toBeEnabled();
});
test("personal history paginates and current ownership uses only the private feed", async ({ page }) => {
  await login(page, "pages-student");
  const list = page.getByRole("list", { name: "Your reservations", exact: true });
  await expect(list.getByRole("article")).toHaveCount(10);
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(list.getByRole("article")).toHaveCount(2);
  await page.getByRole("button", { name: "Previous page", exact: true }).click();
  await expect(list.getByRole("article")).toHaveCount(10);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
  await login(page, "owner-student");
  await expect(page.getByRole("button", { name: /^Lab A PC-01, Your Reservation/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Your reservations", exact: true }).getByText("Active · Your Reservation", { exact: true })).toBeVisible();
});
test("student APIs reject stale account actors, raw identity parameters, unauthenticated reads and cross-origin writes", async ({ page, request }) => {
  const { accountId } = await login(page, "api-security");
  const headers = { "X-LabPC-Account": accountId, Origin: "http://127.0.0.1:3100" };
  expect((await request.get("/api/student/reservations", { headers })).status()).toBe(401);
  expect((await page.request.get("/api/student/reservations?user_id=someone-else", { headers })).status()).toBe(400);
  const stale = await page.request.post("/api/student/cancel", { headers: { ...headers, "X-LabPC-Account": "20000000-0000-4000-8000-000000000099" }, data: { booking_id: "40000000-0000-4000-8000-000000000099" } });
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toEqual({ outcome: "session_changed" });
  expect((await page.request.post("/api/student/cancel", { headers: { ...headers, Origin: "https://evil.test" }, data: {} })).status()).toBe(403);
  const missing = await page.request.post("/api/student/cancel", { headers, data: { booking_id: "40000000-0000-4000-8000-000000000099" } });
  expect(await missing.json()).toEqual({ outcome: "not_found" });
  expect((await page.request.get("/api/student/book", { headers })).status()).toBe(405);
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Refresh availability", exact: true }).click();
  await expect(page).toHaveURL(/\/auth\/login\?next=/);
});
test("empty inventory and revoked eligibility have explicit safe states", async ({ page }) => {
  await login(page, "empty-student");
  await expect(page.getByText("No active workstations are currently listed. Please check again later.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
  const { tomorrow } = await login(page, "revoked-student");
  await expect(page.getByRole("alert").filter({ hasText: "Your account is not currently eligible to book" })).toBeVisible();
  await page.getByLabel("Booking date (KST)").fill(tomorrow);
  await page.getByRole("button", { name: /^Lab A PC-01,/ }).click();
  await expect(page.getByRole("button", { name: "09:00–10:00 KST, Available", exact: true })).toBeDisabled();
});
for (const theme of ["light", "dark"]) {
  test(`dashboard and confirmation pass automated accessibility and mobile reflow in ${theme}`, async ({ page }, testInfo) => {
    const { tomorrow } = await login(page, `accessible-${theme}`);
    if (theme === "dark") await page.getByRole("switch", { name: "Dark mode" }).click();
    await selectSlot(page, tomorrow);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations).toEqual([]);
    await page.keyboard.press("Escape");
    const dashboard = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(dashboard.violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`dashboard-${theme}.png`), fullPage: true });
    await page.setViewportSize({ width: 320, height: 900 });
    for (const control of await page.locator("button:visible, input[type=date]:visible, label:has(input[type=radio])").all()) {
      const bounds = await control.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      expect(bounds?.width).toBeGreaterThanOrEqual(44);
    }
    for (const card of await page.locator("button[data-slot=pc-status-card]").all()) {
      expect((await card.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }
    await page.addStyleTag({ content: "html { font-size: 200%; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.screenshot({ path: testInfo.outputPath(`dashboard-${theme}-reflow.png`), fullPage: true });
  });
}
