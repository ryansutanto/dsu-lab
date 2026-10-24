import { test, expect, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { publicStatusFixture } from "../fixtures/public-status";

const endpoint = "**/api/public/status";
const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const messages: string[] = [];
  errors.set(page, messages);
  page.on("pageerror", (error) => messages.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|didn't match|does not match/i.test(message.text())) messages.push(message.text());
  });
});
test.afterEach(async ({ page }) => { expect(errors.get(page)).toEqual([]); });

const fulfill = (route: Route, json = publicStatusFixture()) => route.fulfill({ status: 200, json });

test("loads a sanitized 16-PC matrix and offers the campus login route", async ({ page }) => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  await page.context().addCookies([{ name: "test-session", value: "private-test-fixture", url: "http://127.0.0.1:3000" }]);
  await page.route(endpoint, async (route) => {
    expect(route.request().method()).toBe("GET");
    expect((await route.request().allHeaders()).authorization).toBeUndefined();
    expect((await route.request().allHeaders()).cookie).toBeUndefined();
    await ready;
    await fulfill(route);
  });
  await page.goto("/");
  await expect(page.getByText("Loading live lab status…", { exact: true })).toBeVisible();
  await expect(page.getByTestId("capacity-summary")).toHaveCount(0);
  release();
  await expect(page.getByTestId("capacity-summary")).toHaveText("4 of 16 PCs available");
  await expect(page.getByRole("article")).toHaveCount(16);
  await expect(page.getByText("1/4 Available", { exact: true })).toHaveCount(4);
  await expect(page.getByRole("meter")).toHaveAttribute("aria-valuenow", "4");
  await expect(page.getByRole("article", { name: "Lab A PC-02, Occupied until 17:00 KST" })).toBeVisible();
  await expect(page.getByText("Your Reservation", { exact: true })).toHaveCount(0);
  await expect(page.locator("p[aria-live='polite']")).toHaveCount(1);
  await expect(page.getByTestId("lab-grid")).not.toHaveAttribute("aria-live");
  await expect(page.getByRole("link", { name: "Login with Campus Email" })).toHaveAttribute("href", "/auth/login");
  await page.getByRole("link", { name: "Login with Campus Email" }).click();
  await expect(page).toHaveURL(/\/auth\/login$/);
});

test("polls after 30 seconds in background visibility and announces only meaningful changes", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(document, "visibilityState", { get: () => "hidden" }));
  const start = new Date("2026-10-24T07:00:00Z");
  await page.clock.install({ time: start });
  let calls = 0;
  let publishChange = false;
  const changed = publicStatusFixture();
  changed[0] = { ...changed[0], effective_status: "occupied", occupied_until: "2026-10-24T08:00:00Z" };
  await page.route(endpoint, async (route) => { calls++; await fulfill(route, publishChange ? changed : publicStatusFixture()); });
  await page.goto("/");
  const live = page.locator("p[aria-live='polite']");
  await expect(page.getByTestId("capacity-summary")).toHaveText("4 of 16 PCs available");
  await expect(live).toHaveText("Lab availability loaded. 4 of 16 PCs are available.");
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  // Development Strict Mode can abort the first mount's request and issue a
  // replacement. Count interval requests after the successful initial snapshot.
  const initialCalls = calls;
  publishChange = true;
  await page.clock.runFor(15_000);
  expect(calls).toBe(initialCalls);
  await page.clock.runFor(15_100);
  await page.clock.runFor(100);
  await expect(page.getByTestId("capacity-summary")).toHaveText("3 of 16 PCs available");
  expect(calls).toBe(initialCalls + 1);
  await expect(live).toHaveText("Lab A, PC-01 is now occupied until 17:00 KST.");
  await live.evaluate((element) => {
    const node = element as HTMLElement & { mutationCount: number };
    node.mutationCount = 0;
    new MutationObserver((records) => { node.mutationCount += records.length; })
      .observe(node, { childList: true, characterData: true, subtree: true });
  });
  await page.clock.runFor(30_100);
  await page.clock.runFor(100);
  await expect.poll(() => calls).toBe(initialCalls + 2);
  await expect(page.getByRole("button", { name: "Refresh status", exact: true })).toBeEnabled();
  expect(await live.evaluate((element) => (element as HTMLElement & { mutationCount: number }).mutationCount)).toBe(0);
});

test("retains the last successful snapshot on refresh failure and recovers", async ({ page }) => {
  let fail = false;
  await page.route(endpoint, (route) => fail
    ? route.fulfill({ status: 503, json: { error: "private upstream test details" } }) : fulfill(route));
  await page.goto("/");
  await expect(page.getByRole("article")).toHaveCount(16);
  const indicator = page.locator("[data-slot='live-status-indicator']");
  const timestamp = await indicator.locator("time").getAttribute("datetime");
  fail = true;
  await page.getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(page.getByText(/Showing the last received status; availability may have changed/)).toBeVisible();
  await expect(indicator).toHaveAttribute("data-feed-state", "error");
  await expect(page.getByRole("article")).toHaveCount(16);
  await expect(page.getByTestId("capacity-summary")).toHaveText("4 of 16 PCs available");
  await expect(indicator.locator("time")).toHaveAttribute("datetime", timestamp!);
  await expect(page.locator("body")).not.toContainText("private upstream test details");
  fail = false;
  await page.getByRole("button", { name: "Refresh status", exact: true }).click();
  await expect(page.getByText(/Showing the last received status;/)).toHaveCount(0);
  await expect(page.locator("p[aria-live='polite']")).toHaveText("Live updates restored. 4 of 16 PCs are available.");
});

test("handles initial failure, explicit retry and a valid empty result", async ({ page }) => {
  let fail = true;
  await page.route(endpoint, (route) => fail
    ? route.fulfill({ status: 503, json: { error: "unavailable fixture" } }) : fulfill(route, []));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Live status is unavailable" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
  await expect(page.getByTestId("capacity-summary")).toHaveCount(0);
  fail = false;
  await page.getByRole("button", { name: "Retry live status", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No labs are currently listed" })).toBeVisible();
  await expect(page.getByRole("meter")).toHaveCount(0);
});

test("rejects an identity-bearing response rather than rendering or caching it", async ({ page }) => {
  await page.route(endpoint, (route) => route.fulfill({ status: 200,
    json: [{ ...publicStatusFixture()[0], email: "private-student@example.test" }] }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Live status is unavailable" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("private-student@example.test");
});

for (const [width, columns] of [[320, 1], [768, 2], [1280, 4]]) {
  test(`${width}px uses ${columns} lab columns and supports reflow`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route(endpoint, (route) => fulfill(route));
    await page.goto("/");
    await expect(page.getByRole("article")).toHaveCount(16);
    const grid = page.getByTestId("lab-grid");
    expect(await grid.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(" ").length)).toBe(columns);
    const pcs = page.getByRole("list", { name: "Lab A workstations" });
    expect(await pcs.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(" ").length)).toBe(width < 1024 ? 2 : 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 320) {
      await page.addStyleTag({ content: "html { font-size: 200%; }" });
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      const cta = await page.getByRole("link", { name: "Login with Campus Email" }).boundingBox();
      expect(cta?.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: testInfo.outputPath(`homepage-${width}.png`), fullPage: true });
  });
}

for (const theme of ["light", "dark"]) {
  test(`homepage passes automated accessibility checks in ${theme} mode`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route(endpoint, (route) => fulfill(route));
    await page.goto("/");
    await expect(page.getByRole("article")).toHaveCount(16);
    const toggle = page.getByRole("switch", { name: "Dark mode" });
    await expect(toggle).toBeEnabled();
    if (theme === "dark") await toggle.click();
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`homepage-${theme}.png`), fullPage: true });
  });
}
