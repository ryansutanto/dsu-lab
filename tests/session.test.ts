import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthApiError, AuthSessionMissingError } from "@supabase/supabase-js";
import { readPublicSupabaseConfig } from "@/lib/env/public";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth/session";

vi.mock("@/lib/env/public");
vi.mock("@/lib/supabase/server");

const id = "20000000-0000-4000-8000-000000000001";
const profile = { id, email: "one@students.example.test", full_name: null,
  role: "student", created_at: "2026-10-23T00:00:00Z", updated_at: "2026-10-23T00:00:00Z" };

const getUser = vi.fn();
const getSession = vi.fn();
const maybeSingle = vi.fn();
const eq = vi.fn(() => ({ maybeSingle }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));
const client = { auth: { getUser, getSession }, from };

beforeEach(() => {
  vi.mocked(readPublicSupabaseConfig).mockReturnValue({ configured: true,
    value: { url: "https://example.supabase.co", publishableKey: "sb_publishable_test_fixture" } });
  vi.mocked(createServerSupabaseClient).mockResolvedValue(
    client as unknown as Awaited<ReturnType<typeof createServerSupabaseClient>>,
  );
  getUser.mockResolvedValue({ data: { user: { id, email_confirmed_at: "2026-10-23T00:00:00Z",
    user_metadata: { role: "admin" }, app_metadata: { role: "admin" } } }, error: null });
  maybeSingle.mockResolvedValue({ data: profile, error: null });
});

describe("server-verified auth context", () => {
  it("takes membership from the database and ignores forged metadata", async () => {
    const context = await getAuthContext();
    expect(context.status).toBe("authenticated");
    if (context.status === "authenticated") expect(context.profile.role).toBe("student");
    expect(getUser).toHaveBeenCalledOnce();
    expect(getSession).not.toHaveBeenCalled();
    expect(eq).toHaveBeenCalledWith("id", id);
  });
  it("accepts server-controlled admin membership", async () => {
    maybeSingle.mockResolvedValue({ data: { ...profile, role: "admin" }, error: null });
    const context = await getAuthContext();
    expect(context.status === "authenticated" && context.profile.role).toBe("admin");
  });
  it("does not contact Auth with missing configuration", async () => {
    vi.mocked(readPublicSupabaseConfig).mockReturnValue({ configured: false, reason: "missing" });
    expect(await getAuthContext()).toEqual({ status: "configuration_required" });
    expect(createServerSupabaseClient).not.toHaveBeenCalled();
  });
  it.each([new AuthSessionMissingError(), new AuthApiError("invalid fixture", 401, "bad_jwt")])(
    "rejects missing/invalid sessions %#", async (error) => {
      getUser.mockResolvedValue({ data: { user: null }, error });
      expect(await getAuthContext()).toEqual({ status: "unauthenticated" });
      expect(from).not.toHaveBeenCalled();
    },
  );
  it("distinguishes an Auth outage from logout", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new AuthApiError("unavailable fixture", 503, undefined) });
    expect(await getAuthContext()).toEqual({ status: "unavailable" });
    expect(from).not.toHaveBeenCalled();
  });
  it("rejects an unverified account before reading profiles", async () => {
    getUser.mockResolvedValue({ data: { user: { id, email_confirmed_at: null } }, error: null });
    expect(await getAuthContext()).toEqual({ status: "ineligible" });
    expect(from).not.toHaveBeenCalled();
  });
  it.each([null, { ...profile, role: "superadmin" },
    { ...profile, id: "20000000-0000-4000-8000-000000000002" }])(
    "rejects a missing, malformed, or mismatched profile %#", async (data) => {
      maybeSingle.mockResolvedValue({ data, error: null });
      expect(await getAuthContext()).toEqual({ status: "ineligible" });
    },
  );
  it("fails closed on database and network errors", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: "private database details" } });
    expect(await getAuthContext()).toEqual({ status: "unavailable" });
    getUser.mockRejectedValue(new Error("private upstream details"));
    expect(await getAuthContext()).toEqual({ status: "unavailable" });
  });
  it("treats a profile HTTP 401 after identity verification as session loss", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { code: "PGRST301", message: "expired fixture JWT" }, status: 401 });
    expect(await getAuthContext()).toEqual({ status: "unauthenticated" });
    maybeSingle.mockResolvedValue({ data: null, error: { message: "database unavailable" }, status: 503 });
    expect(await getAuthContext()).toEqual({ status: "unavailable" });
  });
});
