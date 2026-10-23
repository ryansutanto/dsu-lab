import { test, expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function contrastValues(locator: Locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const rgb = (color: string) => color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    const luminance = (color: number[]) => color.map((channel) => {
      const v = channel / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
    const ratio = (a: string, b: string) => {
      const values = [luminance(rgb(a)), luminance(rgb(b))].sort((a, b) => a - b);
      return (values[1] + 0.05) / (values[0] + 0.05);
    };
    return {
      text: ratio(style.color, style.backgroundColor),
      border: ratio(style.borderTopColor, style.backgroundColor),
    };
  });
}

const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|didn't match|does not match/i.test(message.text())) {
      errors.push(message.text());
    }
  });
  await page.goto("/design-system");
  await expect(page.getByRole("switch", { name: "Dark mode" })).toBeEnabled();
});
test.afterEach(async ({ page }) => {
  expect(runtimeErrors.get(page)).toEqual([]);
});

test("theme toggle works by keyboard, persists and hydrates without errors", async ({ page }) => {
  const toggle = page.getByRole("switch", { name: "Dark mode" });
  expect((await toggle.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect((await toggle.boundingBox())?.width).toBeGreaterThanOrEqual(44);
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await page.evaluate(() => localStorage.getItem("labpc-theme"))).toBe("dark");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.focus();
  const focus = await toggle.evaluate((node) => getComputedStyle(node).outlineStyle);
  expect(focus).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
});

test("PC cards expose state, time and native keyboard/disabled behavior", async ({ page }) => {
  const available = page.getByRole("button", { name: /^Example Lab PC-01, Available/ });
  const occupied = page.getByRole("button", { name: /^Example Lab PC-02, Occupied until 17:00 KST/ });
  const maintenance = page.getByRole("button", { name: /^Example Lab PC-03, Maintenance/ });
  await expect(page.getByRole("article")).toHaveCount(5);
  await expect(page.getByRole("article", { name: /Your Reservation until 17:00 KST/ })).toBeVisible();
  await expect(occupied).toBeEnabled();
  await expect(maintenance).toBeDisabled();
  await available.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("selection-feedback")).toHaveText("Example Lab PC-01 selected for preview.");
  await occupied.focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("selection-feedback")).toHaveText("Example Lab PC-02 selected for preview.");
  await maintenance.evaluate((node: HTMLButtonElement) => node.click());
  await expect(page.getByTestId("selection-feedback")).toHaveText("Example Lab PC-02 selected for preview.");
  expect(await available.locator("svg").getAttribute("aria-hidden")).toBe("true");
});

test("state updates preserve focus and respect reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const card = page.locator("button[data-slot='pc-status-card']").filter({ hasText: "PC-04" });
  await card.focus();
  await page.keyboard.press("Enter");
  await expect(card).toHaveAttribute("data-status", "occupied");
  await expect(card).toBeFocused();
  expect(await card.evaluate((node) => getComputedStyle(node).transitionDuration)).toContain("1s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.keyboard.press("Space");
  await expect(card).toHaveAttribute("data-status", "available");
  await expect(card).toBeFocused();
  expect(await card.evaluate((node) => getComputedStyle(node).transitionDuration)).toBe("0s");
  expect(await card.evaluate((node) => getComputedStyle(node).animationName)).toBe("none");
});

test("feed timestamp advances into stale state without live-region timer noise", async ({ page }) => {
  await page.clock.install();
  const indicator = page.locator("[data-slot='live-status-indicator']").first();
  await expect(indicator).toHaveText("Waiting for updates");
  await page.getByRole("button", { name: "Refresh example timestamp" }).click();
  await page.clock.runFor(1100);
  await expect(indicator).toHaveAttribute("data-feed-state", "live");
  await page.clock.fastForward(30_000);
  await expect(indicator).toHaveAttribute("data-feed-state", "stale");
  await expect(indicator).toContainText("Update delayed");
  await expect(indicator).toHaveAttribute("aria-live", "off");
  await expect(page.locator("p[aria-live='polite']")).toHaveCount(1);
  await expect(page.getByText("Connection lost", { exact: true })).toBeVisible();
  await expect(page.getByText("Updates paused", { exact: true })).toBeVisible();
});

for (const theme of ["light", "dark"]) {
  test(`${theme} theme meets tested text, control-border and automated accessibility checks`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (theme === "dark") await page.getByRole("switch", { name: "Dark mode" }).click();
    await expect(page.locator("html")).toHaveClass(new RegExp(theme));
    for (const card of await page.locator("[data-slot='pc-status-card']").all()) {
      const ratios = await contrastValues(card);
      expect(ratios.text).toBeGreaterThanOrEqual(4.5);
      expect(ratios.border).toBeGreaterThanOrEqual(3);
    }
    for (const name of ["Primary action", "Secondary action", "Outline action", "Destructive example"]) {
      const button = page.getByRole("button", { name, exact: true });
      expect(await button.evaluate((node) => getComputedStyle(node).fontSize)).toBe("14px");
      expect((await contrastValues(button)).text).toBeGreaterThanOrEqual(4.5);
      await button.hover();
      expect((await contrastValues(button)).text).toBeGreaterThanOrEqual(4.5);
    }
    await page.mouse.move(0, 0);
    const disabled = page.getByRole("button", { name: "Unavailable action" });
    await expect(disabled).toBeDisabled();
    expect((await contrastValues(disabled)).text).toBeGreaterThanOrEqual(4.5);
    expect((await contrastValues(disabled)).border).toBeGreaterThanOrEqual(3);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`gallery-${theme}.png`), fullPage: true });
  });
}

test("320px reflow, text resizing and mobile controls remain usable", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const button of await page.getByRole("button").all()) {
    const bounds = await button.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
    expect(bounds?.width).toBeGreaterThanOrEqual(44);
  }
  for (const card of await page.locator("button[data-slot='pc-status-card']").all()) {
    expect((await card.boundingBox())?.height).toBeGreaterThanOrEqual(48);
  }
  await page.screenshot({ path: testInfo.outputPath("gallery-reflow.png"), fullPage: true });
});
