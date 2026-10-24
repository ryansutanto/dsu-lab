import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import type { CookieMethodsServer } from "@supabase/ssr";
import { createAuthRouteClient } from "@/lib/supabase/route";
const { createServerClient } = vi.hoisted(() => ({ createServerClient: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("@/lib/env/public", () => ({ requirePublicSupabaseConfig: () => ({
  url: "https://example.supabase.co", publishableKey: "sb_publishable_test_fixture",
}) }));
beforeEach(() => createServerClient.mockReturnValue({}));
describe("auth Route Handler cookie isolation", () => {
  it("preserves PKCE, login, and deletion writes with private headers across responses", async () => {
    const first = createAuthRouteClient(new NextRequest("https://app.test/api/auth/login"));
    const second = createAuthRouteClient(new NextRequest("https://app.test/api/auth/login"));
    const cookies = createServerClient.mock.calls[0][2].cookies as CookieMethodsServer;
    await cookies.setAll!([{ name: "verifier", value: "pkce-fixture", options: { path: "/" } }], {});
    await cookies.setAll!([{ name: "session", value: "login-fixture", options: { path: "/", sameSite: "lax" } }],
      { "Expires": "0", "Pragma": "no-cache" });
    const response = first.applyCookies(NextResponse.redirect("https://app.test/dashboard"));
    expect(response.cookies.get("verifier")?.value).toBe("pkce-fixture");
    expect(response.cookies.get("session")?.value).toBe("login-fixture");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(second.applyCookies(NextResponse.json({})).cookies.getAll()).toEqual([]);
    await cookies.setAll!([{ name: "session", value: "", options: { path: "/", maxAge: 0 } }], {});
    expect(first.applyCookies(NextResponse.json({})).cookies.get("session")?.maxAge).toBe(0);
  });
});
