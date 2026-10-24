import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const password = "Fixture password 123!";
async function login(page: Page, email = "one@students.example.test", next = "/dashboard") {
  await page.goto(`/auth/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Campus email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
test("signup validates fields/domains, confirms PKCE in a new tab, then signs out", async ({ page, context, request }) => {
  await page.goto("/auth/signup");
  await page.getByLabel("Campus email", { exact: true }).fill("student@else.edu");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill("mismatch");
  await page.getByRole("button", { name: "Create campus account", exact: true }).click();
  await expect(page.getByText("Passwords must match.", { exact: true })).toBeVisible();
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create campus account", exact: true }).click();
  await expect(page.getByText(/Use an email address from an approved campus domain/)).toBeVisible();
  const email = "signup-flow@students.example.test";
  await page.getByLabel("Campus email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Create campus account", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Check your campus inbox");
  const { link } = await (await request.get(`http://127.0.0.1:54329/__test/email?email=${encodeURIComponent(email)}`)).json();
  expect(link).toContain("/auth/callback");
  expect((await context.cookies()).some((cookie) => cookie.name.includes("code-verifier"))).toBe(true);
  const secondTab = await context.newPage();
  await secondTab.goto(link);
  await expect(secondTab).toHaveURL(/\/dashboard$/);
  await expect(secondTab.getByText(`Signed in as ${email}`, { exact: true })).toBeVisible();
  await secondTab.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(secondTab).toHaveURL("http://127.0.0.1:3100/");
  await secondTab.goto("/dashboard");
  await expect(secondTab).toHaveURL(/\/auth\/login\?next=/);
});
test("valid student sessions survive reload, deny administration and log out across tabs", async ({ page, context }) => {
  await login(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your reservations" })).toBeVisible();
  const other = await context.newPage();
  await other.goto("/dashboard");
  await expect(other.getByRole("heading", { name: "Your reservations" })).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/auth\/access-denied$/);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
  await expect(other).toHaveURL(/\/auth\/login\?next=/);
});
test("authorized staff can enter admin without a student domain; forged metadata grants no role", async ({ page }) => {
  await login(page, "staff@staff.example.test", "/admin");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Lab administration" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
  await login(page, "two@students.example.test", "/admin");
  await expect(page).toHaveURL(/\/auth\/access-denied$/);
});
test("safe login failures, unverified and unprovisioned accounts do not enter protected routes", async ({ page }) => {
  await page.goto("/auth/login");
  await page.getByLabel("Campus email", { exact: true }).fill("one@students.example.test");
  await page.getByLabel("Password", { exact: true }).fill("wrong password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("form").getByRole("alert")).toHaveText("The email or password is incorrect.");
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  for (const [email, message] of [
    ["unverified@students.example.test", /Verify your campus email/],
    ["denied@students.example.test", /does not have an eligible profile/],
    ["limited@students.example.test", /Too many attempts/],
  ] as const) {
    await login(page, email);
    await expect(page.getByRole("form").getByRole("alert")).toContainText(message);
    await expect(page.locator("body")).not.toContainText("Private fixture diagnostic");
  }
});
test("confirmation removes token parameters and rejects expired or unsupported links", async ({ page }) => {
  await page.goto("/auth/confirm?token_hash=expired&type=email&next=https://evil.test");
  await expect(page).toHaveURL(/\/auth\/error$/);
  await expect(page.getByRole("heading", { name: "This verification link could not be used." })).toBeVisible();
  await page.goto("/auth/confirm?token_hash=valid-student-hash&type=recovery");
  await expect(page).toHaveURL(/\/auth\/error$/);
  await page.goto("/auth/confirm?token_hash=valid-student-hash&type=email&next=//evil.test");
  await expect(page).toHaveURL(/\/dashboard$/);
});
test("confirmation of another account refreshes an existing protected tab", async ({ page, context }) => {
  await login(page, "previous@students.example.test");
  await expect(page.getByText("Signed in as previous@students.example.test", { exact: true })).toBeVisible();
  const confirmation = await context.newPage();
  await confirmation.goto("/auth/confirm?token_hash=valid-student-hash&type=email");
  await expect(confirmation).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("Signed in as confirmed@students.example.test", { exact: true })).toBeVisible();
  await expect(page.getByText("Signed in as previous@students.example.test", { exact: true })).toHaveCount(0);
});
test("server enforces domains, origin checks, methods and safe return destinations", async ({ page, request }) => {
  const data = { email: "outside@else.edu", password, confirmPassword: password, role: "admin" };
  const rejected = await request.post("/api/auth/signup", { data, headers: { Origin: "http://127.0.0.1:3100" } });
  expect(rejected.status()).toBe(403);
  expect(await rejected.json()).toEqual({ outcome: "domain_not_allowed" });
  expect((await request.post("/api/auth/login", { data, headers: { Origin: "https://evil.test" } })).status()).toBe(403);
  expect((await request.get("/api/auth/signout")).status()).toBe(405);
  await login(page, "redirect@students.example.test", "https://evil.test");
  await expect(page).toHaveURL(/\/dashboard$/);
});
for (const theme of ["light", "dark"]) {
  test(`auth forms support keyboard, 320px reflow and automated accessibility in ${theme} mode`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto("/auth/signup");
    const toggle = page.getByRole("switch", { name: "Dark mode" });
    await expect(toggle).toBeEnabled();
    if (theme === "dark") await toggle.click();
    await page.getByLabel("Campus email", { exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Confirm password", { exact: true })).toBeFocused();
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`signup-${theme}-normal.png`), fullPage: true });
    await page.addStyleTag({ content: "html { font-size: 200%; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.screenshot({ path: testInfo.outputPath(`signup-${theme}.png`), fullPage: true });
  });
}
