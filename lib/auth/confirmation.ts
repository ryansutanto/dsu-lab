import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createAuthRouteClient } from "@/lib/supabase/route";
import { authRequestUrl, privateAuthResponse } from "./http";
import { readAuthContext } from "./session";
import { safeReturnPath } from "./return-path";

export async function handleConfirmation(request: NextRequest, kind: "code" | "token_hash") {
  let client: ReturnType<typeof createAuthRouteClient> | undefined;
  const redirect = (path: string) => {
    const response = NextResponse.redirect(new URL(path, authRequestUrl(request)), 303);
    return client ? client.applyCookies(response) : privateAuthResponse(response);
  };
  const params = request.nextUrl.searchParams;
  const token = params.get(kind);
  if (params.has("error") || !token || token.length > 2048 ||
      (kind === "token_hash" && params.get("type") !== "email")) return redirect("/auth/error");
  try {
    client = createAuthRouteClient(request);
    const flowId = params.get("sb_flow_id");
    const { data, error } = kind === "code"
      ? await client.supabase.auth.exchangeCodeForSession(token, flowId === null ? undefined : { flowId })
      : await client.supabase.auth.verifyOtp({ token_hash: token, type: "email" });
    if (error || !data.user || !data.session) return redirect("/auth/error");
    const context = await readAuthContext(client.supabase);
    if (context.status === "authenticated" && context.profile.id === data.user.id) {
      return redirect(safeReturnPath(params.get("next")));
    }
    await client.supabase.auth.signOut({ scope: "local" });
    return redirect(context.status === "unavailable" ? "/auth/unavailable" : "/auth/access-denied");
  } catch { return redirect("/auth/error"); }
}
