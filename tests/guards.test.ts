import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthContext, type AuthContext } from "@/lib/auth/session";
import { requireAccount, requireAdmin } from "@/lib/auth/guards";

vi.mock("@/lib/auth/session");
vi.mock("next/navigation", () => ({
  redirect: (path: string): never => { throw new Error(`REDIRECT:${path}`); },
}));

const authenticated = {
  status: "authenticated",
  profile: { id: "account-id", email: "test@students.example.test", full_name: null,
    role: "student", created_at: "", updated_at: "" },
  supabase: {},
} as unknown as Extract<AuthContext, { status: "authenticated" }>;

beforeEach(() => vi.mocked(getAuthContext).mockResolvedValue(authenticated));

describe("protected route guards", () => {
  it("allows verified student and admin accounts to reach their dashboard", async () => {
    expect(await requireAccount()).toBe(authenticated);
    const admin = { ...authenticated, profile: { ...authenticated.profile, role: "admin" as const } };
    vi.mocked(getAuthContext).mockResolvedValue(admin);
    expect(await requireAccount()).toBe(admin);
    expect(await requireAdmin()).toBe(admin);
  });
  it("rejects a student's direct admin route request", async () => {
    await expect(requireAdmin()).rejects.toThrow("REDIRECT:/auth/access-denied");
  });
  it("redirects guests with a safe internal return path", async () => {
    vi.mocked(getAuthContext).mockResolvedValue({ status: "unauthenticated" });
    await expect(requireAdmin()).rejects.toThrow("REDIRECT:/auth/login?next=%2Fadmin");
    await expect(requireAccount("//evil.test")).rejects.toThrow("REDIRECT:/auth/login?next=%2Fdashboard");
  });
  it.each(["configuration_required", "unavailable"] as const)("fails closed for %s", async (status) => {
    vi.mocked(getAuthContext).mockResolvedValue({ status });
    await expect(requireAccount()).rejects.toThrow("REDIRECT:/auth/unavailable");
  });
  it("rejects ineligible profiles", async () => {
    vi.mocked(getAuthContext).mockResolvedValue({ status: "ineligible" });
    await expect(requireAccount()).rejects.toThrow("REDIRECT:/auth/access-denied");
  });
});
