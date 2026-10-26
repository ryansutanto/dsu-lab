import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { PUBLIC_STATUS_POLL_INTERVAL_MS } from "@/lib/constants/reservations";
import { AdminError, adminMessages, type AdminErrorCode } from "@/lib/admin/messages";
import { adminCancelResultSchema, conflictsSchema, inventorySchema, ledgerSchema, maintenanceResultSchema, sameLedgerFilters, type LedgerFilters } from "@/lib/admin/validation";
import { queryKeys } from "./keys";

async function adminFetch(path: string, accountId: string, signal: AbortSignal, body?: unknown, mutation = false): Promise<unknown> {
  try {
    const response = await fetch(`/api/admin/${path}`, {
      method: body === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store",
      headers: { "X-LabPC-Account": accountId, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]), ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const raw: unknown = await response.json();
    if (!response.ok) {
      const result = z.object({ outcome: z.string() }).safeParse(raw);
      const code = result.success && Object.hasOwn(adminMessages, result.data.outcome) ? result.data.outcome as AdminErrorCode : mutation ? "mutation_uncertain" : "unavailable";
      throw new AdminError(code);
    }
    return raw;
  } catch (error) {
    if (signal.aborted || error instanceof AdminError) throw error;
    throw new AdminError(mutation ? "mutation_uncertain" : "unavailable");
  }
}
const polling = { staleTime: PUBLIC_STATUS_POLL_INTERVAL_MS, refetchInterval: PUBLIC_STATUS_POLL_INTERVAL_MS, refetchIntervalInBackground: true, retry: false as const };
export function adminInventoryOptions(accountId: string) {
  return queryOptions({ ...polling, queryKey: [...queryKeys.private.admin(accountId), "inventory"], queryFn: async ({ signal }) => {
    const result = inventorySchema.safeParse(await adminFetch("inventory", accountId, signal));
    if (!result.success) throw new AdminError("unavailable");
    if (result.data.account_id !== accountId) throw new AdminError("session_changed");
    return result.data;
  } });
}
export function ledgerOptions(accountId: string, filters: LedgerFilters, page: number) {
  return queryOptions({ ...polling, queryKey: [...queryKeys.private.admin(accountId), "ledger", filters, page], queryFn: async ({ signal }) => {
    const result = ledgerSchema.safeParse(await adminFetch("ledger", accountId, signal, { filters, page }));
    if (!result.success || result.data.page !== page || !sameLedgerFilters(result.data.filters, filters)) throw new AdminError("unavailable");
    if (result.data.account_id !== accountId) throw new AdminError("session_changed");
    return result.data;
  } });
}
export function maintenanceConflictsOptions(accountId: string, computerId: string | null) {
  return queryOptions({ ...polling, enabled: Boolean(computerId), queryKey: [...queryKeys.private.admin(accountId), "conflicts", computerId], queryFn: async ({ signal }) => {
    const result = conflictsSchema.safeParse(await adminFetch(`conflicts?computer_id=${encodeURIComponent(computerId ?? "")}`, accountId, signal));
    if (!result.success || result.data.computer_id !== computerId) throw new AdminError("unavailable");
    if (result.data.account_id !== accountId) throw new AdminError("session_changed");
    return result.data;
  } });
}
export async function setMaintenance(accountId: string, computerId: string, maintenance: boolean) {
  const result = maintenanceResultSchema.safeParse(await adminFetch("maintenance", accountId, new AbortController().signal, { computer_id: computerId, maintenance }, true));
  if (!result.success) throw new AdminError("mutation_uncertain");
  if (result.data.outcome !== "success") throw new AdminError(result.data.outcome);
  return result.data;
}
export async function forceCancelBooking(accountId: string, bookingId: string, reason: string) {
  const result = adminCancelResultSchema.safeParse(await adminFetch("cancel", accountId, new AbortController().signal, { booking_id: bookingId, reason }, true));
  if (!result.success || (result.data.outcome === "success" && result.data.booking_id !== bookingId)) throw new AdminError("mutation_uncertain");
  if (result.data.outcome !== "success") throw new AdminError(result.data.outcome);
  return result.data;
}
export async function refreshAdminQueries(client: QueryClient, accountId: string) {
  await Promise.all([client.invalidateQueries({ queryKey: queryKeys.private.account(accountId) }), client.invalidateQueries({ queryKey: queryKeys.publicStatus })]);
}
