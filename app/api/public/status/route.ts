import { createPublicSupabaseClient } from "@/lib/supabase/public";
import { publicStatusSchema } from "@/lib/validation/public-status";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request) {
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
    const { data, error } = await createPublicSupabaseClient()
      .rpc("get_public_pc_status").abortSignal(signal);
    const result = publicStatusSchema.safeParse(data);
    if (!error && result.success) return Response.json(result.data, { headers });
  } catch {
    // Includes missing settings, connection failures and timeouts. Never return
    // raw SQL/Auth errors, Zod input diagnostics, or upstream response bodies.
  }
  return Response.json({ error: "status_unavailable" }, { status: 503, headers });
}
