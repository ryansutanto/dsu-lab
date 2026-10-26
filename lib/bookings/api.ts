import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAuthRouteClient } from "@/lib/supabase/route";
import { readAuthContext } from "@/lib/auth/session";
import { privateAuthResponse, readAuthBody } from "@/lib/auth/http";
import { bookingResultSchema, cancelInputSchema, cancellationResultSchema, contextSchema, reservationsSchema, reserveInputSchema } from "./validation";
import type { StudentErrorCode } from "./messages";

const contextParams = z.strictObject({ date: z.iso.date().optional(), duration: z.coerce.number().pipe(z.union([z.literal(1), z.literal(2)])) });
const feedParams = z.strictObject({ view: z.enum(["upcoming", "history"]), page: z.coerce.number().int().min(1).max(10000) });
export async function studentRequest(kind: "availability" | "reservations" | "book" | "cancel", request: NextRequest) {
  let client: ReturnType<typeof createAuthRouteClient> | undefined;
  const respond = (value: unknown, status = 200) => {
    const response = privateAuthResponse(NextResponse.json(value, { status }));
    return client ? client.applyCookies(response) : response;
  };
  const fail = (outcome: StudentErrorCode, status: number) => respond({ outcome }, status);
  const mutation = kind === "book" || kind === "cancel";
  let input: unknown;
  if (mutation) {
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
    // This header is a stale-screen fence, never authentication/authorization.
    // All reads and writes derive their actor from the verified session/RLS.
    const expected = z.uuid().safeParse(request.headers.get("X-LabPC-Account"));
    if (!expected.success || expected.data !== context.profile.id) return fail("session_changed", 409);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
    if (kind === "availability") {
      const values = Object.fromEntries(request.nextUrl.searchParams);
      const params = contextParams.safeParse({ duration: "1", ...values });
      if (!params.success) return fail("invalid_request", 400);
      const { data, error } = await client.supabase.rpc("get_student_booking_context", {
        p_date: params.data.date ?? null, p_duration_hours: params.data.duration,
      }).abortSignal(signal);
      if (error) return fail("unavailable", 503);
      const outcome = z.object({ outcome: z.string() }).safeParse(data);
      if (outcome.success && outcome.data.outcome === "outside_booking_window") return fail("outside_booking_window", 400);
      if (outcome.success && outcome.data.outcome === "unauthorized") return fail("access_denied", 403);
      const parsed = contextSchema.safeParse(data);
      if (!parsed.success || parsed.data.account_id !== context.profile.id || parsed.data.duration_hours !== params.data.duration ||
          (params.data.date && parsed.data.date !== params.data.date)) return fail("unavailable", 503);
      return respond(parsed.data);
    }
    if (kind === "reservations") {
      const params = feedParams.safeParse({ view: "upcoming", page: "1", ...Object.fromEntries(request.nextUrl.searchParams) });
      if (!params.success) return fail("invalid_request", 400);
      const { data, error } = await client.supabase.rpc("get_my_reservations", {
        p_view: params.data.view, p_page: params.data.page,
      }).abortSignal(signal);
      if (error) return fail("unavailable", 503);
      if (z.object({ outcome: z.literal("unauthorized") }).safeParse(data).success) return fail("access_denied", 403);
      const parsed = reservationsSchema.safeParse(data);
      if (!parsed.success || parsed.data.account_id !== context.profile.id || parsed.data.view !== params.data.view || parsed.data.page !== params.data.page)
        return fail("unavailable", 503);
      return respond(parsed.data);
    }
    if (kind === "book") {
      const params = reserveInputSchema.safeParse(input);
      if (!params.success) return fail("invalid_request", 400);
      const { data, error } = await client.supabase.rpc("reserve_pc", {
        p_computer_id: params.data.computer_id, p_start_time: params.data.start_time, p_duration_hours: params.data.duration_hours,
      }).abortSignal(signal);
      const parsed = bookingResultSchema.safeParse(data);
      if (error || !parsed.success) return fail("mutation_uncertain", 503);
      return respond(parsed.data, parsed.data.outcome === "success" ? 200 : parsed.data.outcome === "unauthorized" ? 403 : 409);
    }
    const params = cancelInputSchema.safeParse(input);
    if (!params.success) return fail("invalid_request", 400);
    const { data, error } = await client.supabase.rpc("cancel_booking", {
      p_booking_id: params.data.booking_id, p_reason: params.data.reason ?? null,
    }).abortSignal(signal);
    const parsed = cancellationResultSchema.safeParse(data);
    if (error || !parsed.success || (parsed.data.outcome === "success" && parsed.data.booking_id !== params.data.booking_id))
      return fail("mutation_uncertain", 503);
    return respond(parsed.data, parsed.data.outcome === "success" ? 200 : parsed.data.outcome === "unauthorized" ? 403 : 409);
  } catch { return fail(mutation ? "mutation_uncertain" : "unavailable", 503); }
}
