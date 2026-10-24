import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { handleAuthMutation } from "@/lib/auth/mutations";
import { createAuthRouteClient } from "@/lib/supabase/route";
import { getSignupDomains } from "@/lib/auth/signup-domains";
import { readAuthContext } from "@/lib/auth/session";
import { privateAuthResponse } from "@/lib/auth/http";

vi.mock("@/lib/supabase/route");
vi.mock("@/lib/auth/signup-domains");
vi.mock("@/lib/auth/session");
const signInWithPassword = vi.fn();
const signUp = vi.fn();
const signOut = vi.fn();
const applyCookies = vi.fn(privateAuthResponse);
const client = { supabase: { auth: { signInWithPassword, signUp, signOut } }, applyCookies };
const input = { email: "one@students.example.test", password: "password-fixture", confirmPassword: "password-fixture" };
const request = (data: unknown = input, origin = "https://app.test") => new NextRequest("https://app.test/api/auth/login", {
  method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(data),
});
beforeEach(() => {
  vi.mocked(createAuthRouteClient).mockReturnValue(client as unknown as ReturnType<typeof createAuthRouteClient>);
  vi.mocked(getSignupDomains).mockResolvedValue(["students.example.test"]);
  vi.mocked(readAuthContext).mockResolvedValue({ status: "authenticated", profile: { role: "student" } } as Awaited<ReturnType<typeof readAuthContext>>);
  signInWithPassword.mockResolvedValue({ error: null });
  signUp.mockResolvedValue({ data: { user: {}, session: null }, error: null });
  signOut.mockResolvedValue({ error: null });
  vi.stubEnv("APP_URL", "https://app.test");
});

describe("auth mutation security and outcomes", () => {
  it("rejects login/logout CSRF before contacting Auth", async () => {
    for (const kind of ["login", "signup", "signout"] as const) {
      expect((await handleAuthMutation(kind, request(input, "https://evil.test"))).status).toBe(403);
    }
    expect(createAuthRouteClient).not.toHaveBeenCalled();
  });
  it("revalidates server input and strips caller-supplied role fields", async () => {
    expect((await handleAuthMutation("signup", request({ ...input, confirmPassword: "mismatch" }))).status).toBe(400);
    await handleAuthMutation("signup", request({ ...input, role: "admin", user_id: "forged" }));
    expect(signUp).toHaveBeenCalledWith({ email: input.email, password: input.password,
      options: { emailRedirectTo: "https://app.test/auth/callback?next=%2Fdashboard" } });
  });
  it("reads current database domains at submission and denies empty, failed and unapproved configuration", async () => {
    for (const domains of [null, [], ["else.example.test"]]) {
      vi.mocked(getSignupDomains).mockResolvedValue(domains);
      expect((await handleAuthMutation("signup", request())).status).toBe(domains?.length ? 403 : 503);
    }
    expect(signUp).not.toHaveBeenCalled();
  });
  it("uses generic check-email text for new and existing-account signup responses", async () => {
    expect(await (await handleAuthMutation("signup", request())).json()).toEqual({ outcome: "check_email" });
    expect(applyCookies).toHaveBeenCalled();
    signUp.mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null });
    expect(await (await handleAuthMutation("signup", request())).json()).toEqual({ outcome: "check_email" });
  });
  it("does not claim email verification when Auth auto-confirms signup", async () => {
    signUp.mockResolvedValue({ data: { user: {}, session: {} }, error: null });
    expect(await (await handleAuthMutation("signup", request())).json()).toEqual({ outcome: "signup_unavailable" });
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("verifies the new session/profile and prevents external redirects", async () => {
    const response = await handleAuthMutation("login", request({ ...input, next: "https://evil.test" }));
    expect(await response.json()).toEqual({ outcome: "success", redirectTo: "/dashboard" });
    expect(readAuthContext).toHaveBeenCalledWith(client.supabase);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("rejects an unprovisioned session and clears its cookies", async () => {
    vi.mocked(readAuthContext).mockResolvedValue({ status: "ineligible" });
    expect((await handleAuthMutation("login", request())).status).toBe(403);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it.each([
    [{ status: 400, code: "invalid_credentials", message: "private fixture" }, "invalid_credentials", 401],
    [{ status: 400, code: "email_not_confirmed" }, "email_unconfirmed", 401],
    [{ status: 429 }, "rate_limited", 429], [{ status: 503 }, "unavailable", 503],
  ])("sanitizes Auth error %#", async (error, outcome, status) => {
    signInWithPassword.mockResolvedValue({ error });
    const response = await handleAuthMutation("login", request());
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ outcome });
  });
  it("fails safely on configuration/network errors and sign-out failures", async () => {
    signInWithPassword.mockRejectedValue(new Error("private network fixture"));
    expect(await (await handleAuthMutation("login", request())).json()).toEqual({ outcome: "unavailable" });
    signOut.mockResolvedValue({ error: { message: "private error" } });
    expect((await handleAuthMutation("signout", request({}))).status).toBe(503);
    signOut.mockResolvedValue({ error: null });
    expect(await (await handleAuthMutation("signout", request({}))).json()).toEqual({ outcome: "success", redirectTo: "/" });
  });
});
