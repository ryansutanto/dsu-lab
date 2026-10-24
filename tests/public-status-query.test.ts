import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPublicStatus, PublicStatusError, publicStatusOptions } from "@/lib/queries/public-status";
import { publicStatusFixture } from "./fixtures/public-status";

afterEach(() => vi.unstubAllGlobals());

describe("public status browser query", () => {
  it("uses a session-free no-store request and validates its result", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(publicStatusFixture()));
    vi.stubGlobal("fetch", fetch);
    expect(await fetchPublicStatus(new AbortController().signal)).toEqual(publicStatusFixture());
    expect(fetch).toHaveBeenCalledWith("/api/public/status", expect.objectContaining({ cache: "no-store", credentials: "omit" }));
  });
  it("polls every 30 seconds in background tabs", () => {
    const options = publicStatusOptions();
    expect(options.refetchInterval).toBe(30_000);
    expect(options.refetchIntervalInBackground).toBe(true);
    expect(options.staleTime).toBe(30_000);
  });
  it("keeps transport diagnostics and identity-bearing results out of the cache", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("private SQL fixture", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    await expect(fetchPublicStatus(new AbortController().signal)).rejects.toThrow("Live lab status could not be loaded.");
    fetch.mockResolvedValue(Response.json([{ ...publicStatusFixture()[0], user_id: "private-test-fixture" }]));
    await expect(fetchPublicStatus(new AbortController().signal)).rejects.toMatchObject({ retryable: false });
  });
  it("limits retries to one transient read failure", () => {
    const retry = publicStatusOptions().retry;
    expect(typeof retry).toBe("function");
    if (typeof retry !== "function") throw new Error("Expected a retry policy");
    expect(retry(0, new PublicStatusError(true))).toBe(true);
    expect(retry(1, new PublicStatusError(true))).toBe(false);
    expect(retry(0, new PublicStatusError(false))).toBe(false);
  });
});
