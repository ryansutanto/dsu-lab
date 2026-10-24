import { queryOptions } from "@tanstack/react-query";
import { PUBLIC_STATUS_POLL_INTERVAL_MS } from "@/lib/constants/reservations";
import { publicStatusSchema } from "@/lib/validation/public-status";
import { queryKeys } from "./keys";

export class PublicStatusError extends Error {
  constructor(public readonly retryable: boolean) {
    super("Live lab status could not be loaded.");
    this.name = "PublicStatusError";
  }
}

export async function fetchPublicStatus(signal: AbortSignal) {
  try {
    const response = await fetch("/api/public/status", {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      credentials: "omit", cache: "no-store",
    });
    if (!response.ok) throw new PublicStatusError(response.status >= 500 || response.status === 429);
    const result = publicStatusSchema.safeParse(await response.json());
    if (!result.success) throw new PublicStatusError(false);
    return result.data;
  } catch (error) {
    if (signal.aborted || error instanceof PublicStatusError) throw error;
    throw new PublicStatusError(true);
  }
}

export function publicStatusOptions() {
  return queryOptions({
    queryKey: queryKeys.publicStatus,
    queryFn: ({ signal }) => fetchPublicStatus(signal),
    staleTime: PUBLIC_STATUS_POLL_INTERVAL_MS,
    refetchInterval: PUBLIC_STATUS_POLL_INTERVAL_MS,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    retry: (failureCount, error) => error instanceof PublicStatusError && error.retryable && failureCount < 1,
  });
}
