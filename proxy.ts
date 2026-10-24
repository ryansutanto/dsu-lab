import type { NextRequest } from "next/server";
import { refreshSession } from "@/lib/supabase/proxy";

export function proxy(request: NextRequest) {
  return refreshSession(request);
}

export const config = {
  // Auth mutation/confirmation handlers manage their own cookies. Refreshing
  // before a PKCE exchange can race the handler or overwrite its new session.
  matcher: ["/dashboard/:path*", "/admin/:path*", "/auth/login", "/auth/signup", "/auth/error", "/auth/access-denied", "/auth/unavailable"],
};
