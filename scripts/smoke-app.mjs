// Run after npm run build. This starts only its own server and makes HTTP
// requests; it never contacts or supplies credentials to a real Supabase project.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

const portProbe = createServer();
portProbe.listen(0, "127.0.0.1");
await once(portProbe, "listening");
const port = portProbe.address().port;
await new Promise((resolve, reject) => portProbe.close((error) => error ? reject(error) : resolve()));

const smokeEnv = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
// Empty values override .env.local as well as inherited shell settings. Deleting
// them would let Next reload a developer's real project credentials from disk.
smokeEnv.NEXT_PUBLIC_SUPABASE_URL = "";
smokeEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "";
smokeEnv.APP_URL = "";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start",
  "--hostname", "127.0.0.1", "--port", String(port)], { env: smokeEnv, stdio: ["ignore", "pipe", "pipe"] });
let output = "";
server.stdout.on("data", (data) => { output += data.toString(); });
server.stderr.on("data", (data) => { output += data.toString(); });
const origin = `http://127.0.0.1:${port}`;
const request = (path, init = {}) => fetch(origin + path, { ...init, redirect: "manual", signal: AbortSignal.timeout(5000) });

try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null) throw new Error(`Next.js exited early.\n${output}`);
    try { ready = (await request("/")).ok; } catch { /* Server is still starting. */ }
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, `Next.js did not become ready.\n${output}`);
  const home = await request("/");
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /LabPC Reserve/);
  assert.match(html, /Skip to main content/);
  assert.match(html, /main-content/);
  assert.match(html, /Login with Campus Email/);
  const status = await request("/api/public/status");
  assert.equal(status.status, 503, "An unconfigured build must not invent live availability");
  assert.deepEqual(await status.json(), { error: "status_unavailable" });
  assert.match(status.headers.get("cache-control"), /no-store/);

  for (const path of ["/auth/login", "/auth/signup", "/auth/error", "/auth/access-denied", "/auth/unavailable"]) {
    assert.equal((await request(path)).status, 200, path);
  }
  for (const kind of ["login", "signup", "signout"]) {
    const body = JSON.stringify({ email: "student@students.example.test", password: "Unused fixture password", confirmPassword: "Unused fixture password" });
    const response = await request(`/api/auth/${kind}`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body });
    assert.equal(response.status, 503, "Unconfigured auth must fail safely");
    assert.match(response.headers.get("cache-control"), /private.*no-store/);
    const crossOrigin = await request(`/api/auth/${kind}`, { method: "POST", headers: { Origin: "https://evil.test", "Content-Type": "application/json" }, body });
    assert.equal(crossOrigin.status, 403, "Auth must reject cross-origin mutations");
  }
  assert.equal((await request("/api/auth/signout")).status, 405);
  for (const path of ["/api/student/availability", "/api/student/reservations"]) {
    const response = await request(path);
    assert.equal(response.status, 503, "Unconfigured student reads must fail closed");
    assert.deepEqual(await response.json(), { outcome: "unavailable" });
    assert.match(response.headers.get("cache-control"), /private.*no-store/);
  }
  for (const path of ["/api/student/book", "/api/student/cancel"]) {
    assert.equal((await request(path)).status, 405, "Student mutations must not allow GET");
    const response = await request(path, { method: "POST", headers: { Origin: "https://evil.test", "Content-Type": "application/json" }, body: "{}" });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { outcome: "invalid_request" });
  }
  for (const path of ["/api/admin/inventory", "/api/admin/conflicts?computer_id=30000000-0000-4000-8000-000000000001"]) {
    const response = await request(path);
    assert.equal(response.status, 503, "Unconfigured admin reads must fail closed");
    assert.deepEqual(await response.json(), { outcome: "unavailable" });
    assert.match(response.headers.get("cache-control"), /private.*no-store/);
  }
  for (const path of ["/api/admin/ledger", "/api/admin/maintenance", "/api/admin/cancel"]) {
    assert.equal((await request(path)).status, 405, "Admin POST endpoints must not accept GET");
    const response = await request(path, { method: "POST", headers: { Origin: "https://evil.test", "Content-Type": "application/json" }, body: "{}" });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { outcome: "invalid_request" });
  }
  const ledger = await request("/api/admin/ledger", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ filters: { email: "", lab_id: null, computer_id: null, date_from: null, date_to: null, status: "all" }, page: 1 }) });
  assert.equal(ledger.status, 503);
  assert.deepEqual(await ledger.json(), { outcome: "unavailable" });
  const invalidConfirmation = await request("/auth/callback?code=unused-fixture");
  assert.equal(invalidConfirmation.status, 303);
  assert.equal(new URL(invalidConfirmation.headers.get("location"), origin).pathname, "/auth/error");
  for (const path of ["/dashboard", "/admin"]) {
    const response = await request(path);
    assert.equal(response.status, 307, path);
    assert.equal(new URL(response.headers.get("location"), origin).pathname, "/auth/unavailable");
    assert.match(response.headers.get("cache-control"), /private.*no-store/);
    const body = await response.text();
    assert.doesNotMatch(body, /<h1[^>]*>Your reservations|<h1[^>]*>Lab administration/);
  }
  assert.equal((await request("/missing-page-smoke-test")).status, 404);
  assert.equal((await request("/design-system")).status, 404, "Developer gallery must be absent in production");
  assert.doesNotMatch(html, /View component preview/);

  const cssPaths = [...new Set([...html.matchAll(/href="([^\"]+\.css(?:\?[^\"]*)?)"/g)].map((match) => match[1]))];
  assert.ok(cssPaths.length > 0, "Built stylesheet missing");
  let styles = "";
  for (const path of cssPaths) {
    const response = await request(path);
    assert.equal(response.status, 200);
    styles += await response.text();
  }
  assert.match(styles, /Plus Jakarta Sans Variable/);
  assert.match(styles, /Noto Sans KR Variable/);
  assert.doesNotMatch(styles, /https:\/\/fonts\.(googleapis|gstatic)\.com/);
  const font = styles.match(/url\((?:["'])?([^\s)"']+\.woff2)(?:["'])?\)/);
  assert.ok(font, "Self-hosted font missing");
  const fontPath = new URL(font[1], origin + cssPaths[0]);
  const response = await fetch(fontPath, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  assert.ok((await response.arrayBuffer()).byteLength > 1000);
  console.log("Production smoke checks passed: routes, protected redirects, CSS and self-hosted fonts.");
} finally {
  const exited = once(server, "exit");
  server.kill("SIGTERM");
  await Promise.race([exited, delay(5000).then(() => {
    if (server.exitCode === null) server.kill("SIGKILL");
  })]);
}
