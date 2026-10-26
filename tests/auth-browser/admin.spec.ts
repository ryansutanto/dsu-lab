import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { AdminInventory } from "@/lib/admin/validation";

const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => { const found: string[] = []; errors.set(page, found); page.on("pageerror", (error) => found.push(error.message)); });
test.afterEach(({ page }) => { expect(errors.get(page)).toEqual([]); });
async function loginAdmin(page: Page, name: string) {
  await page.goto("/auth/login?next=%2Fadmin");
  await page.getByLabel("Campus email", { exact: true }).fill(`${name}@staff.example.test`);
  await page.getByLabel("Password", { exact: true }).fill("Fixture password 123!");
  const inventory = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/admin/inventory" && response.ok());
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Lab administration", exact: true })).toBeVisible();
  const data = await (await inventory).json() as AdminInventory;
  await expect(page.getByRole("switch", { name: /^Lab [A-D] PC-/ })).toHaveCount(16);
  return data;
}
const ledger = (page: Page) => page.getByRole("list", { name: "Master reservation ledger", exact: true });
test("invalid native date input shows validation without crashing the ledger", async ({ page }) => {
  await loginAdmin(page, "admin-date-input");
  await expect(ledger(page).getByRole("article")).toHaveCount(10);
  await page.getByLabel("From date (KST)").fill("10000-01-01");
  await expect(page.getByText("Date unavailable", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Apply filters", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Invalid ISO date" })).toBeFocused();
  await page.getByRole("button", { name: "Reset filters", exact: true }).click();
  await expect(page.getByLabel("From date (KST)")).toHaveValue("");
  await expect(ledger(page).getByRole("article")).toHaveCount(10);
});
async function filterEmail(page: Page, value: string) {
  await page.getByLabel("Student email", { exact: true }).fill(value);
  await page.getByRole("button", { name: "Apply filters", exact: true }).click();
}
test("maintenance requires handling conflicts and explicit confirmation without optimistic switch changes", async ({ page }) => {
  await loginAdmin(page, "admin-maint");
  const toggle = page.getByRole("switch", { name: "Lab A PC-01 maintenance", exact: true });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  const conflicts = page.getByRole("list", { name: "Maintenance reservation conflicts", exact: true });
  await expect(conflicts.getByRole("button", { name: "Force cancel reservation", exact: true })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Enable maintenance", exact: true })).toBeDisabled();
  for (const [index, email] of ["alpha@students.example.test", "beta@students.example.test"].entries()) {
    await conflicts.getByRole("button", { name: "Force cancel reservation", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Force cancel this reservation?", exact: true });
    await expect(dialog).toContainText(email);
    await expect(dialog.getByRole("button", { name: "Go back", exact: true })).toBeFocused();
    if (index === 0) {
      await page.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await expect(conflicts.getByRole("button", { name: "Force cancel reservation", exact: true })).toHaveCount(2);
      await conflicts.getByRole("button", { name: "Force cancel reservation", exact: true }).first().click();
    }
    await dialog.getByLabel("Cancellation reason (optional)").fill("Workstation repair");
    await dialog.getByRole("button", { name: "Confirm force cancellation", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    if (index === 0) await expect(conflicts.getByRole("button", { name: "Force cancel reservation", exact: true })).toHaveCount(1);
  }
  await expect(page.getByText(/No active or future reservations were found/)).toBeVisible();
  await page.getByRole("button", { name: "Enable maintenance", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Enable maintenance?", exact: true });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let calls = 0;
  await page.route("**/api/admin/maintenance", async (route) => { calls++; await gate; await route.continue(); });
  await dialog.getByRole("button", { name: "Confirm maintenance", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Submitting…" })).toBeDisabled();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  expect(calls).toBe(1);
  release();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  expect(calls).toBe(1);
  await page.unroute("**/api/admin/maintenance");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("Page 1 of 2 · 12 records", { exact: true })).toBeVisible();
});
test("a reservation arriving after preflight blocks maintenance without automatic cancellation", async ({ page }) => {
  await loginAdmin(page, "admin-race");
  let cancellations = 0;
  page.on("request", (request) => { if (new URL(request.url()).pathname === "/api/admin/cancel") cancellations++; });
  const toggle = page.getByRole("switch", { name: "Lab A PC-03 maintenance", exact: true });
  await toggle.click();
  await expect(page.getByText(/No active or future reservations were found/)).toBeVisible();
  await page.getByRole("button", { name: "Enable maintenance", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm maintenance", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This PC has active or future reservations" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Maintenance reservation conflicts", exact: true })).toContainText("late@students.example.test");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("button", { name: "Enable maintenance", exact: true })).toBeDisabled();
  expect(cancellations).toBe(0);
});
test("ledger filters combine email, lab, PC, KST dates and status, with literal search and pagination", async ({ page }) => {
  const inventory = await loginAdmin(page, "admin-filters");
  await expect(ledger(page).getByRole("article")).toHaveCount(10);
  await page.getByRole("button", { name: "Next ledger page", exact: true }).click();
  await expect(ledger(page).getByRole("article")).toHaveCount(2);
  await page.getByRole("button", { name: "Previous ledger page", exact: true }).click();
  await expect(ledger(page).getByRole("article")).toHaveCount(10);
  const tomorrow = new Date(Date.parse(inventory.server_now) + 9 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  let searches = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/admin/ledger") { searches++; expect(request.method()).toBe("POST"); expect(new URL(request.url()).search).toBe(""); }
  });
  await page.getByLabel("Student email", { exact: true }).fill(" BETA@STUDENTS.EXAMPLE.TEST ");
  await page.getByLabel("Lab", { exact: true }).selectOption(inventory.labs[0].id);
  await page.getByLabel("PC", { exact: true }).selectOption(inventory.computers[0].id);
  await page.getByLabel("From date (KST)").fill(tomorrow);
  await page.getByLabel("Through date (KST)").fill(tomorrow);
  await page.getByLabel("Reservation status").selectOption("confirmed");
  await page.getByRole("button", { name: "Apply filters", exact: true }).click();
  await expect(ledger(page).getByRole("article")).toHaveCount(1);
  await expect(ledger(page)).toContainText("beta@students.example.test");
  const before = searches;
  await page.getByLabel("Through date (KST)").fill("2020-01-01");
  await page.getByRole("button", { name: "Apply filters", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose a through date on or after the from date." })).toBeFocused();
  expect(searches).toBe(before);
  await page.getByRole("button", { name: "Reset filters", exact: true }).click();
  await filterEmail(page, "%");
  await expect(page.getByText("No reservations match these filters.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reset filters", exact: true }).click();
  await expect(ledger(page).getByRole("article")).toHaveCount(10);
});
test("force cancellation includes ended records and exposes retained actor/reason audit fields", async ({ page }) => {
  const inventory = await loginAdmin(page, "admin-audit");
  await filterEmail(page, "gamma");
  await expect(ledger(page).getByText("Confirmed · Ended", { exact: true })).toBeVisible();
  await ledger(page).getByRole("button", { name: "Force cancel reservation", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Force cancel this reservation?", exact: true });
  await dialog.getByLabel("Cancellation reason (optional)").fill("Audit correction");
  await dialog.getByRole("button", { name: "Confirm force cancellation", exact: true }).click();
  await expect(ledger(page).getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(ledger(page).getByText("Audit correction", { exact: true })).toBeVisible();
  await expect(ledger(page).getByText("admin-audit@staff.example.test", { exact: true })).toBeVisible();
  await ledger(page).getByText("Audit record", { exact: true }).click();
  await expect(ledger(page).getByText(inventory.account_id, { exact: true })).toBeVisible();
  await expect(ledger(page).getByRole("button", { name: "Force cancel reservation", exact: true })).toHaveCount(0);
  await filterEmail(page, "delta");
  await expect(ledger(page).getByText("Student account deleted; recorded email retained.", { exact: true })).toBeVisible();
  await expect(ledger(page).getByText("Actor record unavailable", { exact: true })).toBeVisible();
});
test("admin APIs deny unauthenticated/student access, stale actors, role overrides and unsafe methods", async ({ page, request }) => {
  await page.goto("/auth/login");
  await page.getByLabel("Campus email", { exact: true }).fill("forged@students.example.test");
  await page.getByLabel("Password", { exact: true }).fill("Fixture password 123!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const origin = "http://127.0.0.1:3100";
  const fake = "20000000-0000-4000-8000-000000000099";
  const headers = { Origin: origin, "X-LabPC-Account": fake };
  for (const path of ["inventory", "conflicts"]) expect((await page.request.get(`/api/admin/${path}`, { headers })).status()).toBe(403);
  for (const path of ["ledger", "maintenance", "cancel"]) {
    const response = await page.request.post(`/api/admin/${path}`, { headers, data: { role: "admin" } });
    expect(response.status()).toBe(403); expect(await response.json()).toEqual({ outcome: "access_denied" });
  }
  expect((await request.get("/api/admin/inventory", { headers })).status()).toBe(401);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(origin + "/");
  const inventory = await loginAdmin(page, "admin-security");
  const adminHeaders = { Origin: origin, "X-LabPC-Account": inventory.account_id };
  expect((await page.request.post("/api/admin/maintenance", { headers: { ...adminHeaders, Origin: "https://evil.test" }, data: {} })).status()).toBe(403);
  expect((await page.request.post("/api/admin/maintenance", { headers: adminHeaders, data: { computer_id: inventory.computers[0].id, maintenance: true, actor_id: fake } })).status()).toBe(400);
  expect((await page.request.get("/api/admin/inventory", { headers: { ...adminHeaders, "X-LabPC-Account": fake } })).status()).toBe(409);
  for (const path of ["ledger", "maintenance", "cancel"]) expect((await page.request.get(`/api/admin/${path}`, { headers: adminHeaders })).status()).toBe(405);
});
test("revoking database admin membership removes the private panel despite unchanged JWT metadata", async ({ page, request }) => {
  await loginAdmin(page, "admin-revoked");
  await expect(ledger(page)).toBeVisible();
  await request.post("http://127.0.0.1:54329/__test/revoke-admin", { data: { email: "admin-revoked@staff.example.test" } });
  await page.getByRole("button", { name: "Refresh ledger", exact: true }).click();
  await expect(page).toHaveURL(/\/auth\/access-denied$/);
  await expect(page.getByRole("list", { name: "Master reservation ledger", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "This page is not available to your account.", exact: true })).toBeVisible();
});
test("failed conflict and inventory refreshes retain marked snapshots and block maintenance until recovery", async ({ page }) => {
  await loginAdmin(page, "admin-recovery");
  await page.getByRole("switch", { name: "Lab A PC-03 maintenance", exact: true }).click();
  await expect(page.getByRole("button", { name: "Enable maintenance", exact: true })).toBeEnabled();
  await page.route("**/api/admin/conflicts*", (route) => route.fulfill({ status: 503, json: { outcome: "unavailable", private: "private diagnostic fixture" } }));
  await page.getByRole("button", { name: "Refresh conflicts", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Conflict checks are unavailable" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enable maintenance", exact: true })).toBeDisabled();
  await page.unroute("**/api/admin/conflicts*");
  await page.getByRole("button", { name: "Refresh conflicts", exact: true }).click();
  await expect(page.getByRole("button", { name: "Enable maintenance", exact: true })).toBeEnabled();
  await page.route("**/api/admin/inventory", (route) => route.fulfill({ status: 503, json: { outcome: "unavailable", private: "private diagnostic fixture" } }));
  await page.getByRole("button", { name: "Refresh inventory", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Showing the last received inventory" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Lab A PC-03 maintenance", exact: true })).toBeDisabled();
  await expect(page.locator("body")).not.toContainText("private diagnostic fixture");
  await page.unroute("**/api/admin/inventory");
  await page.getByRole("button", { name: "Refresh inventory", exact: true }).click();
  await expect(page.getByRole("switch", { name: "Lab A PC-03 maintenance", exact: true })).toBeEnabled();
});
test("a force cancellation with a lost response is not automatically retried or optimistically acknowledged", async ({ page }) => {
  await loginAdmin(page, "admin-lost");
  await filterEmail(page, "gamma");
  let calls = 0;
  await page.route("**/api/admin/cancel", async (route) => { calls++; await route.fetch(); await route.abort("failed"); });
  await ledger(page).getByRole("button", { name: "Force cancel reservation", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm force cancellation", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "the request may have completed" })).toBeVisible();
  await expect(ledger(page).getByText("Cancelled", { exact: true })).toBeVisible();
  expect(calls).toBe(1);
  await expect(page.getByRole("status").filter({ hasText: "The cancellation audit record has been saved" })).toHaveCount(0);
});
for (const theme of ["light", "dark"]) {
  test(`admin controls, ledger and confirmation pass accessibility and mobile reflow in ${theme}`, async ({ page }, testInfo) => {
    await loginAdmin(page, `admin-accessible-${theme}`);
    if (theme === "dark") await page.getByRole("switch", { name: "Dark mode", exact: true }).click();
    await expect(ledger(page)).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`admin-${theme}.png`), fullPage: true });
    await filterEmail(page, "gamma");
    const invoke = ledger(page).getByRole("button", { name: "Force cancel reservation", exact: true });
    await invoke.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Force cancel this reservation?", exact: true });
    await expect(dialog.getByRole("button", { name: "Go back", exact: true })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByLabel("Cancellation reason (optional)")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByRole("button", { name: "Confirm force cancellation", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByLabel("Cancellation reason (optional)")).toBeFocused();
    const modal = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(modal.violations).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(invoke).toBeFocused();
    await page.setViewportSize({ width: 320, height: 900 });
    for (const control of await page.locator("button:visible, input:visible, select:visible, summary:visible").all()) {
      const bounds = await control.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      expect(bounds?.width).toBeGreaterThanOrEqual(44);
    }
    await page.addStyleTag({ content: "html { font-size: 200%; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.screenshot({ path: testInfo.outputPath(`admin-${theme}-reflow.png`), fullPage: true });
  });
}
