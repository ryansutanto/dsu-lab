import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { handleConfirmation } from "@/lib/auth/confirmation";
import { createAuthRouteClient } from "@/lib/supabase/route";
import { readAuthContext } from "@/lib/auth/session";
import { privateAuthResponse } from "@/lib/auth/http";

vi.mock("@/lib/supabase/route");
vi.mock("@/lib/auth/session");
const exchangeCodeForSession = vi.fn();
const verifyOtp = vi.fn();
const signOut = vi.fn();
const applyCookies = vi.fn(privateAuthResponse);
const client = { supabase: { auth: { exchangeCodeForSession, verifyOtp, signOut } }, applyCookies };
const request = (query: string) => new NextRequest(`https://app.test/auth/callback?${query}`);
beforeEach(() => {
  vi.mocked(createAuthRouteClient).mockReturnValue(client as unknown as ReturnType<typeof createAuthRouteClient>);
  const success = { data: { user: { id: "student-id" }, session: {} }, error: null };
  exchangeCodeForSession.mockResolvedValue(success); verifyOtp.mockResolvedValue(success);
  signOut.mockResolvedValue({ error: null });
  vi.mocked(readAuthContext).mockResolvedValue({ status: "authenticated", profile: { id: "student-id" } } as Awaited<ReturnType<typeof readAuthContext>>);
});
describe("confirmation handlers", () => {
  it("exchanges PKCE codes, verifies the new session and preserves cookie writes", async () => {
    const response = await handleConfirmation(request("code=one-use-code&next=/dashboard"), "code");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("one-use-code", undefined);
    expect(readAuthContext).toHaveBeenCalledWith(client.supabase);
    expect(applyCookies).toHaveBeenCalledOnce();
    expect(response.headers.get("location")).toBe("https://app.test/dashboard");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });
  it("accepts only email OTP confirmation, not recovery/invite or arbitrary types", async () => {
    for (const type of ["recovery", "invite", "anything", ""]) {
      expect((await handleConfirmation(request(`token_hash=hash&type=${type}`), "token_hash")).headers.get("location"))
        .toBe("https://app.test/auth/error");
    }
    expect(verifyOtp).not.toHaveBeenCalled();
    await handleConfirmation(request("token_hash=hash&type=email&next=//evil.test"), "token_hash");
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "hash", type: "email" });
  });
  it("removes invalid/expired link tokens from the resulting URL and hides upstream details", async () => {
    exchangeCodeForSession.mockResolvedValue({ data: {}, error: { message: "private token details" } });
    const response = await handleConfirmation(request("code=expired&next=https://evil.test"), "code");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://app.test/auth/error");
  });
  it("clears new sessions without an eligible matching profile", async () => {
    vi.mocked(readAuthContext).mockResolvedValue({ status: "ineligible" });
    expect((await handleConfirmation(request("code=valid"), "code")).headers.get("location"))
      .toBe("https://app.test/auth/access-denied");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});
