import { afterEach, describe, expect, it } from "vitest";
import type { QueryClient } from "@tanstack/react-query";
import { makeQueryClient } from "@/lib/queries/client";
import { queryKeys } from "@/lib/queries/keys";
import { createAuthCacheHandler } from "@/lib/queries/auth-cache";

const clients: QueryClient[] = [];
function client() { const value = makeQueryClient(); clients.push(value); return value; }
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

describe("query cache account isolation", () => {
  it("creates independent caches for server requests", () => {
    const first = client();
    const second = client();
    first.setQueryData(queryKeys.private.profile("a"), { email: "private@students.example.test" });
    expect(second.getQueryData(queryKeys.private.profile("a"))).toBeUndefined();
    expect(first.getDefaultOptions().mutations?.retry).toBe(false);
  });
  it("clears private data on account changes and logout, retaining public data", () => {
    const cache = client();
    const onChange = createAuthCacheHandler(cache);
    cache.setQueryData(queryKeys.publicStatus, ["safe-public-status"]);
    cache.setQueryData(queryKeys.private.bookings("previous-mount"), ["stale"]);
    onChange("a");
    expect(cache.getQueryData(queryKeys.private.bookings("previous-mount"))).toBeUndefined();
    cache.setQueryData(queryKeys.private.bookings("a"), ["private-a"]);
    onChange("a"); // Token refresh within the same account should keep its data.
    expect(cache.getQueryData(queryKeys.private.bookings("a"))).toEqual(["private-a"]);
    onChange("b");
    expect(cache.getQueryData(queryKeys.private.bookings("a"))).toBeUndefined();
    cache.setQueryData(queryKeys.private.bookings("b"), ["private-b"]);
    onChange(null);
    expect(cache.getQueryData(queryKeys.private.bookings("b"))).toBeUndefined();
    expect(cache.getQueryData(queryKeys.publicStatus)).toEqual(["safe-public-status"]);
  });
  it("cannot restore a previous account's late in-flight response", async () => {
    const cache = client();
    const onChange = createAuthCacheHandler(cache);
    onChange("a");
    let resolve!: (value: string[]) => void;
    const fetch = cache.fetchQuery({ queryKey: queryKeys.private.bookings("a"),
      queryFn: () => new Promise<string[]>((done) => { resolve = done; }) });
    const cancelled = fetch.catch(() => undefined);
    onChange("b");
    resolve(["private-a"]);
    await cancelled;
    expect(cache.getQueryData(queryKeys.private.bookings("a"))).toBeUndefined();
  });
});
