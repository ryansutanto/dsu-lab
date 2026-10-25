import "server-only";
import { NextResponse } from "next/server";
import type { AuthOutcome } from "./validation";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const localServerHosts = new Set([...loopback, "0.0.0.0", "[::]"]);
export function authRequestUrl(request: Request) {
  const url = new URL(request.url);
  // NextURL normalizes loopback aliases to localhost. Preserve the actual
  // loopback Host (also when Next binds all interfaces) for origin checks so cookies
  // remain on the browser's host. Never adopt a non-loopback Host override.
  const host = request.headers.get("host");
  if (localServerHosts.has(url.hostname) && host) {
    try {
      const actual = new URL(`${url.protocol}//${host}`);
      if (loopback.has(actual.hostname) && actual.port === url.port && actual.pathname === "/" &&
          !actual.username && !actual.password && !actual.search && !actual.hash) url.host = actual.host;
    } catch { /* Keep the server URL for invalid headers. */ }
  }
  return url;
}

export function privateAuthResponse(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}
export function authJson(outcome: AuthOutcome, status = 200, redirectTo?: string) {
  return privateAuthResponse(NextResponse.json({ outcome, ...(redirectTo ? { redirectTo } : {}) }, { status }));
}
// Cookie-authenticated mutations accept only same-origin JSON POSTs. Checking
// Origin also prevents login CSRF, where the victim is signed into an attacker's account.
export async function readAuthBody(request: Request): Promise<unknown> {
  if (request.headers.get("origin") !== authRequestUrl(request).origin ||
      request.headers.get("sec-fetch-site") === "cross-site" ||
      request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new Error("Invalid auth request");
  }
  // Bound actual bytes, not only the caller's Content-Length header.
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing auth body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); throw new Error("Auth body too large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(body));
}

// Never construct email links from a caller-supplied Host or Origin header.
export function signupCallbackUrl(next: string) {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL required for signup");
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && local && url.protocol === "http:")) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error("Invalid APP_URL");
  return `${url.origin}/auth/callback?next=${encodeURIComponent(next)}`;
}
