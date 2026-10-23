import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { CookieMethodsServer } from "@supabase/ssr";
import { readPublicSupabaseConfig } from "@/lib/env/public";
import { refreshSession } from "@/lib/supabase/proxy";

const { createServerClient } = vi.hoisted(() => ({ createServerClient: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("@/lib/env/public");

const getUser = vi.fn();
let cookieMethods: CookieMethodsServer;

beforeEach(() => {
  vi.mocked(readPublicSupabaseConfig).mockReturnValue({ configured: true,
    value: { url: "https://example.supabase.co", publishableKey: "sb_publishable_test_fixture" } });
  createServerClient.mockImplementation((_url, _key, options: { cookies: CookieMethodsServer }) => {
    cookieMethods = options.cookies;
    return { auth: { getUser } };
  });
  getUser.mockResolvedValue({ data: { user: null }, error: null });
});

describe("Supabase session refresh proxy", () => {
  it("forwards refreshed cookies to rendering and the browser with no-store headers", async () => {
    getUser.mockImplementation(async () => {
      await cookieMethods.setAll!([
        { name: "sb-test-auth-token", value: "refreshed-fixture", options: { path: "/", sameSite: "lax" } },
      ], { "Cache-Control": "private, no-cache, no-store", "Expires": "0", "Pragma": "no-cache" });
      return { data: { user: null }, error: null };
    });
    const request = new NextRequest("https://reserve.example.test/dashboard", {
      headers: { cookie: "sb-test-auth-token=old-fixture" },
    });
    const response = await refreshSession(request);
    expect(request.cookies.get("sb-test-auth-token")?.value).toBe("refreshed-fixture");
    expect(response.cookies.get("sb-test-auth-token")?.value).toBe("refreshed-fixture");
    expect(response.headers.get("x-middleware-request-cookie")).toContain("refreshed-fixture");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Expires")).toBe("0");
    expect(response.headers.get("Pragma")).toBe("no-cache");
    expect(getUser).toHaveBeenCalledOnce();
  });
  it("leaves access decisions to the server guards when Auth is down", async () => {
    getUser.mockRejectedValue(new Error("private upstream diagnostic"));
    const response = await refreshSession(new NextRequest("https://reserve.example.test/admin"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.has("location")).toBe(false);
  });
  it("keeps the unconfigured foundation runnable without inventing credentials", async () => {
    vi.mocked(readPublicSupabaseConfig).mockReturnValue({ configured: false, reason: "missing" });
    const response = await refreshSession(new NextRequest("https://reserve.example.test/dashboard"));
    expect(response.status).toBe(200);
    expect(createServerClient).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
  });
});
