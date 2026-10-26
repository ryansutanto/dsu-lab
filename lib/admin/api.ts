import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAuthRouteClient } from "@/lib/supabase/route";
import { readAuthContext } from "@/lib/auth/session";
import { privateAuthResponse, readAuthBody } from "@/lib/auth/http";
import { adminCancelInputSchema, adminCancelResultSchema, conflictRowsSchema, inventorySchema, ledgerInputSchema, ledgerSchema, maintenanceInputSchema, maintenanceResultSchema, sameLedgerFilters } from "./validation";
import type { AdminErrorCode } from "./messages";

export async function adminRequest(kind: "inventory" | "ledger" | "conflicts" | "maintenance" | "cancel", request: NextRequest) {
  let client: ReturnType<typeof createAuthRouteClient> | undefined;
  const respond = (value: unknown, status = 200) => {
    const response = privateAuthResponse(NextResponse.json(value, { status }));
    return client ? client.applyCookies(response) : response;
  };
  const fail = (outcome: AdminErrorCode, status: number) => respond({ outcome }, status);
  const mutation = kind === "maintenance" || kind === "cancel";
  let input: unknown;
  if (mutation || kind === "ledger") {
    try { input = await readAuthBody(request); } catch { return fail("invalid_request", 403); }
  }
  try {
    client = createAuthRouteClient(request);
    const context = await readAuthContext(client.supabase);
    if (context.status !== "authenticated") {
      if (context.status === "unauthenticated") return fail("session_expired", 401);
      if (context.status === "ineligible") return fail("access_denied", 403);
      return fail("unavailable", 503);
    }
    // Never infer admin from an email, request body, metadata or the account fence.
    if (context.profile.role !== "admin") return fail("access_denied", 403);
    const expected = z.uuid().safeParse(request.headers.get("X-LabPC-Account"));
    if (!expected.success || expected.data !== context.profile.id) return fail("session_changed", 409);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
    if (kind === "inventory") {
      const { data, error } = await client.supabase.rpc("get_admin_inventory").abortSignal(signal);
      if (error) return fail(error.code === "42501" ? "access_denied" : "unavailable", error.code === "42501" ? 403 : 503);
      if (z.object({ outcome: z.literal("unauthorized") }).safeParse(data).success) return fail("access_denied", 403);
      const parsed = inventorySchema.safeParse(data);
      if (!parsed.success || parsed.data.account_id !== context.profile.id) return fail("unavailable", 503);
      return respond(parsed.data);
    }
    if (kind === "ledger") {
      const params = ledgerInputSchema.safeParse(input);
      if (!params.success) return fail("invalid_request", 400);
      const { filters, page } = params.data;
      const { data, error } = await client.supabase.rpc("get_admin_reservation_ledger", {
        p_email: filters.email, p_lab_id: filters.lab_id, p_computer_id: filters.computer_id,
        p_date_from: filters.date_from, p_date_to: filters.date_to, p_status: filters.status, p_page: page,
      }).abortSignal(signal);
      if (error) return fail(error.code === "42501" ? "access_denied" : "unavailable", error.code === "42501" ? 403 : 503);
      if (z.object({ outcome: z.literal("unauthorized") }).safeParse(data).success) return fail("access_denied", 403);
      const parsed = ledgerSchema.safeParse(data);
      if (!parsed.success || parsed.data.account_id !== context.profile.id || parsed.data.page !== page ||
          !sameLedgerFilters(parsed.data.filters, filters)) return fail("unavailable", 503);
      return respond(parsed.data);
    }
    if (kind === "conflicts") {
      const params = z.strictObject({ computer_id: z.uuid() }).safeParse(Object.fromEntries(request.nextUrl.searchParams));
      if (!params.success) return fail("invalid_request", 400);
      const { data, error } = await client.supabase.rpc("get_maintenance_conflicts", { p_computer_id: params.data.computer_id }).abortSignal(signal);
      if (error) return fail(error.code === "42501" ? "access_denied" : "unavailable", error.code === "42501" ? 403 : 503);
      const parsed = conflictRowsSchema.safeParse(data);
      if (!parsed.success) return fail("unavailable", 503);
      return respond({ outcome: "success", account_id: context.profile.id, computer_id: params.data.computer_id, server_now: new Date().toISOString(), conflicts: parsed.data });
    }
    if (kind === "maintenance") {
      const params = maintenanceInputSchema.safeParse(input);
      if (!params.success) return fail("invalid_request", 400);
      const { data, error } = await client.supabase.rpc("set_computer_maintenance", { p_computer_id: params.data.computer_id, p_maintenance: params.data.maintenance }).abortSignal(signal);
      const parsed = maintenanceResultSchema.safeParse(data);
      if (error || !parsed.success) return fail("mutation_uncertain", 503);
      return respond(parsed.data, parsed.data.outcome === "success" ? 200 : parsed.data.outcome === "unauthorized" ? 403 : 409);
    }
    const params = adminCancelInputSchema.safeParse(input);
    if (!params.success) return fail("invalid_request", 400);
    const { data, error } = await client.supabase.rpc("admin_cancel_booking", { p_booking_id: params.data.booking_id, p_reason: params.data.reason ?? null }).abortSignal(signal);
    const parsed = adminCancelResultSchema.safeParse(data);
    if (error || !parsed.success || (parsed.data.outcome === "success" && parsed.data.booking_id !== params.data.booking_id)) return fail("mutation_uncertain", 503);
    return respond(parsed.data, parsed.data.outcome === "success" ? 200 : parsed.data.outcome === "unauthorized" ? 403 : 409);
  } catch { return fail(mutation ? "mutation_uncertain" : "unavailable", 503); }
}
