import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "./keys";

export function createAuthCacheHandler(client: QueryClient) {
  let previousUserId: string | null | undefined;
  return (userId: string | null) => {
    if (previousUserId === userId) return;
    const queryKey = previousUserId
      ? queryKeys.private.account(previousUserId)
      : queryKeys.private.all;
    previousUserId = userId;
    // Remove immediately; a late response on the discarded Query object cannot
    // repopulate the cache. No Supabase calls/awaits inside its auth callback.
    void client.cancelQueries({ queryKey });
    client.removeQueries({ queryKey });
  };
}
