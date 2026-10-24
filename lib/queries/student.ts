import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { PUBLIC_STATUS_POLL_INTERVAL_MS } from "@/lib/constants/reservations";
import { bookingMessages, StudentError, type StudentErrorCode } from "@/lib/bookings/messages";
import { bookingResultSchema, cancellationResultSchema, contextSchema, reservationsSchema, type BookingContext, type ReserveInput, type CancelInput } from "@/lib/bookings/validation";
import { queryKeys } from "./keys";

async function studentFetch(path: string, accountId: string, signal: AbortSignal, body?: unknown): Promise<unknown> {
  const mutation = body !== undefined;
  try {
    const response = await fetch(`/api/student/${path}`, {
      method: mutation ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
      headers: { "X-LabPC-Account": accountId, ...(mutation ? { "Content-Type": "application/json" } : {}) },
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]), ...(mutation ? { body: JSON.stringify(body) } : {}),
    });
    const data: unknown = await response.json();
    if (!response.ok) {
      const result = z.object({ outcome: z.string() }).safeParse(data);
      const code = result.success && Object.hasOwn(bookingMessages, result.data.outcome) ? result.data.outcome as StudentErrorCode : mutation ? "mutation_uncertain" : "unavailable";
      throw new StudentError(code);
    }
    return data;
  } catch (error) {
    if (signal.aborted || error instanceof StudentError) throw error;
    throw new StudentError(mutation ? "mutation_uncertain" : "unavailable");
  }
}
const polling = { staleTime: PUBLIC_STATUS_POLL_INTERVAL_MS, refetchInterval: PUBLIC_STATUS_POLL_INTERVAL_MS,
  refetchIntervalInBackground: true, retry: false as const };
export function bookingContextOptions(accountId: string, date: string | null, duration: 1 | 2) {
  return queryOptions<BookingContext>({ ...polling, queryKey: queryKeys.private.bookingContext(accountId, date, duration),
    placeholderData: (previous: BookingContext | undefined) => previous?.account_id === accountId ? previous : undefined,
    queryFn: async ({ signal }) => {
      const raw = await studentFetch(`availability?duration=${duration}${date ? `&date=${encodeURIComponent(date)}` : ""}`, accountId, signal);
      const data = contextSchema.safeParse(raw);
      if (!data.success) throw new StudentError("unavailable");
      if (data.data.account_id !== accountId) throw new StudentError("session_changed");
      if (data.data.duration_hours !== duration || (date && data.data.date !== date)) throw new StudentError("unavailable");
      return data.data;
    },
  });
}
export function reservationsOptions(accountId: string, view: "upcoming" | "history" = "upcoming", page = 1) {
  return queryOptions({ ...polling, queryKey: [...queryKeys.private.bookings(accountId), view, page],
    queryFn: async ({ signal }) => {
      const raw = await studentFetch(`reservations?view=${view}&page=${page}`, accountId, signal);
      const data = reservationsSchema.safeParse(raw);
      if (!data.success) throw new StudentError("unavailable");
      if (data.data.account_id !== accountId) throw new StudentError("session_changed");
      if (data.data.view !== view || data.data.page !== page) throw new StudentError("unavailable");
      return data.data;
    },
  });
}
export async function reservePC(accountId: string, input: ReserveInput) {
  const data = bookingResultSchema.safeParse(await studentFetch("book", accountId, new AbortController().signal, input));
  if (!data.success) throw new StudentError("mutation_uncertain");
  if (data.data.outcome !== "success") throw new StudentError(data.data.outcome);
  return data.data;
}
export async function cancelReservation(accountId: string, input: CancelInput) {
  const data = cancellationResultSchema.safeParse(await studentFetch("cancel", accountId, new AbortController().signal, input));
  if (!data.success || (data.data.outcome === "success" && data.data.booking_id !== input.booking_id)) throw new StudentError("mutation_uncertain");
  if (data.data.outcome !== "success") throw new StudentError(data.data.outcome);
  return data.data;
}
export async function refreshBookingQueries(client: QueryClient, accountId: string) {
  await Promise.all([
    client.invalidateQueries({ queryKey: queryKeys.private.account(accountId) }),
    client.invalidateQueries({ queryKey: queryKeys.publicStatus }),
  ]);
}
