import { beforeEach, describe, expect, it, vi } from "vitest";
import { cookies } from "next/headers";
import type { CookieMethodsServer } from "@supabase/ssr";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const { createServerClient } = vi.hoisted(() => ({ createServerClient: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("next/headers");
vi.mock("@/lib/env/public", () => ({ requirePublicSupabaseConfig: () => ({
  url: "https://example.supabase.co", publishableKey: "sb_publishable_test_fixture",
}) }));

beforeEach(() => createServerClient.mockReturnValue({}));

describe("request-scoped Supabase server client", () => {
  it("never shares cookies between requests", async () => {
    const firstStore = { getAll: () => [{ name: "session", value: "account-a" }], set: vi.fn() };
    const secondStore = { getAll: () => [{ name: "session", value: "account-b" }], set: vi.fn() };
    type Store = Awaited<ReturnType<typeof cookies>>;
    vi.mocked(cookies).mockResolvedValueOnce(firstStore as unknown as Store)
      .mockResolvedValueOnce(secondStore as unknown as Store);
    await createServerSupabaseClient();
    await createServerSupabaseClient();
    const first = createServerClient.mock.calls[0][2].cookies as CookieMethodsServer;
    const second = createServerClient.mock.calls[1][2].cookies as CookieMethodsServer;
    expect(await first.getAll()).toEqual([{ name: "session", value: "account-a" }]);
    expect(await second.getAll()).toEqual([{ name: "session", value: "account-b" }]);
    await first.setAll!([{ name: "session", value: "renewed-a", options: { path: "/" } }], {});
    expect(firstStore.set).toHaveBeenCalledWith("session", "renewed-a", { path: "/" });
    expect(secondStore.set).not.toHaveBeenCalled();
  });
});
