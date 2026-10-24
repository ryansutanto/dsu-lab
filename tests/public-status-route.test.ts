import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/public/status/route";
import { createPublicSupabaseClient } from "@/lib/supabase/public";
import { publicStatusFixture } from "./fixtures/public-status";

vi.mock("@/lib/supabase/public");
const abortSignal = vi.fn();
const rpc = vi.fn(() => ({ abortSignal }));
const from = vi.fn();
beforeEach(() => {
  vi.mocked(createPublicSupabaseClient).mockReturnValue(
    { rpc, from } as unknown as ReturnType<typeof createPublicSupabaseClient>,
  );
  abortSignal.mockResolvedValue({ data: publicStatusFixture(), error: null });
});

describe("public status GET endpoint", () => {
  it("calls only the sanitized RPC, with no forwarded request identity or shared caching", async () => {
    const request = new Request("https://reserve.example.test/api/public/status", {
      headers: { authorization: "Bearer untrusted-test-fixture", cookie: "student=private-test-fixture" },
    });
    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(publicStatusFixture());
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(createPublicSupabaseClient).toHaveBeenCalledWith();
    expect(rpc).toHaveBeenCalledWith("get_public_pc_status");
    expect(from).not.toHaveBeenCalled();
    expect(abortSignal.mock.calls[0][0]).toBeInstanceOf(AbortSignal);
  });
  it("returns an empty successful snapshot without inventing workstations", async () => {
    abortSignal.mockResolvedValue({ data: [], error: null });
    const response = await GET(new Request("https://reserve.example.test/api/public/status"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  });
  it("rejects an identity-bearing upstream payload without returning its contents", async () => {
    abortSignal.mockResolvedValue({ data: [{ ...publicStatusFixture()[0], email: "private@example.test" }], error: null });
    const response = await GET(new Request("https://reserve.example.test/api/public/status"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "status_unavailable" });
  });
  it("hides upstream SQL and transport errors", async () => {
    abortSignal.mockResolvedValue({ data: null, error: { message: "private SQL details" } });
    const first = await GET(new Request("https://reserve.example.test/api/public/status"));
    expect(await first.json()).toEqual({ error: "status_unavailable" });
    abortSignal.mockRejectedValue(new Error("private proxy details"));
    const second = await GET(new Request("https://reserve.example.test/api/public/status"));
    expect(second.status).toBe(503);
    expect(await second.json()).toEqual({ error: "status_unavailable" });
  });
  it("fails safely when the project has not been configured", async () => {
    vi.mocked(createPublicSupabaseClient).mockImplementation(() => { throw new Error("missing fixture configuration"); });
    const response = await GET(new Request("https://reserve.example.test/api/public/status"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "status_unavailable" });
  });
});
