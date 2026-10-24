// Isolated transport fixture. It is never imported by the application and does
// not provide actual Supabase security, JWT validation, email delivery, or RLS.
import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { handleBookingFixture } from "./booking-service.mjs";
import { fixtureAdminRole, handleAdminFixture, revokeFixtureAdmin } from "./admin-service.mjs";

const pending = new Map();
const mail = new Map();
const revoked = new Set();
const domains = ["students.example.test"];
const stamp = "2026-10-24T00:00:00Z";
function user(email, confirmed = true) {
  const hash = createHash("sha256").update(email).digest("hex");
  const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  return { id, email, aud: "authenticated", role: "authenticated", created_at: stamp, updated_at: stamp,
    email_confirmed_at: confirmed ? stamp : null, confirmed_at: confirmed ? stamp : null,
    app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { role: "admin" }, identities: [] };
}
function session(email) {
  const account = user(email);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const access_token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: account.id, email, role: "authenticated",
    aud: "authenticated", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, jti: randomUUID() })}.fixture-signature`;
  return { access_token, refresh_token: `fixture:${email}:${randomUUID()}`, token_type: "bearer", expires_in: 3600, user: account };
}
function accountFor(request) {
  const token = request.headers.authorization?.replace(/^Bearer /, "");
  if (!token || revoked.has(token)) return null;
  try { return user(JSON.parse(Buffer.from(token.split(".")[1], "base64url")).email); } catch { return null; }
}
function profile(account) {
  return { id: account.id, email: account.email, full_name: null,
    role: fixtureAdminRole(account) ? "admin" : "student", created_at: stamp, updated_at: stamp };
}
createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:54329");
  response.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:3100");
  response.setHeader("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info, x-supabase-api-version");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  const send = (status, data) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(data)); };
  const error = (code, status = 400) => send(status, { code, msg: "Private fixture diagnostic", error_code: code });
  if (request.method === "OPTIONS") { response.writeHead(204); response.end(); return; }
  let body;
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
  } catch { return error("invalid_json"); }
  if (url.pathname === "/health") return send(200, { ready: true });
  if (url.pathname === "/__test/email") return send(200, { link: mail.get(url.searchParams.get("email")) });
  if (url.pathname === "/__test/revoke-admin") { revokeFixtureAdmin(body.email); return send(200, { revoked: true }); }
  if (url.pathname.startsWith("/rest/v1/rpc/") && handleAdminFixture(url.pathname.split("/").at(-1), body, accountFor(request), send)) return;
  if (url.pathname.startsWith("/rest/v1/rpc/") && handleBookingFixture(url.pathname.split("/").at(-1), body, accountFor(request), send)) return;
  if (url.pathname === "/rest/v1/rpc/get_signup_email_domains") return send(200, domains);
  if (url.pathname === "/rest/v1/rpc/get_public_pc_status") return send(200, []);
  if (url.pathname === "/auth/v1/signup") {
    if (!domains.includes(body.email?.split("@")[1]) || Object.keys(body.data ?? {}).length) return error("not_allowed");
    const code = randomUUID();
    pending.set(code, { email: body.email, challenge: body.code_challenge });
    const link = new URL(url.searchParams.get("redirect_to"));
    link.searchParams.set("code", code);
    mail.set(body.email, link.href);
    return send(200, user(body.email, false));
  }
  if (url.pathname === "/auth/v1/token") {
    if (url.searchParams.get("grant_type") === "pkce") {
      const flow = pending.get(body.auth_code);
      const challenge = createHash("sha256").update(body.code_verifier ?? "").digest("base64url");
      if (!flow || challenge !== flow.challenge) return error("bad_code_verifier");
      pending.delete(body.auth_code);
      return send(200, session(flow.email));
    }
    if (url.searchParams.get("grant_type") === "refresh_token") return send(200, session(body.refresh_token?.split(":")[1]));
    if (body.email === "limited@students.example.test") return error("over_request_rate_limit", 429);
    if (body.email === "unverified@students.example.test") return error("email_not_confirmed");
    if (body.password !== "Fixture password 123!") return error("invalid_credentials");
    return send(200, session(body.email));
  }
  if (url.pathname === "/auth/v1/verify") {
    if (body.token_hash !== "valid-student-hash" || body.type !== "email") return error("otp_expired", 403);
    return send(200, session("confirmed@students.example.test"));
  }
  if (url.pathname === "/auth/v1/user") {
    const account = accountFor(request);
    return account ? send(200, account) : error("bad_jwt", 401);
  }
  if (url.pathname === "/auth/v1/logout") {
    revoked.add(request.headers.authorization?.replace(/^Bearer /, ""));
    response.writeHead(204); response.end(); return;
  }
  if (url.pathname === "/rest/v1/users") {
    const account = accountFor(request);
    if (!account) return error("permission_denied", 401);
    return send(200, account.email === "denied@students.example.test" ? null : profile(account));
  }
  return error("not_found", 404);
}).listen(54329, "127.0.0.1");
