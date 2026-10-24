import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { readPublicSupabaseConfig } from "@/lib/env/public";
import { authCookieOptions } from "./options";
import type { Database } from "@/types/database";

export async function refreshSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  response.headers.set("Cache-Control", "private, no-store");
  const config = readPublicSupabaseConfig();
  if (!config.configured) return response;

  const supabase = createServerClient<Database>(config.value.url, config.value.publishableKey, {
    cookieOptions: authCookieOptions,
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store",
      signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) }) },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        const previousCookies = response.cookies.getAll();
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        previousCookies.forEach((cookie) => response.cookies.set(cookie));
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        // Newer @supabase/ssr passes required cache headers with cookie writes.
        // Preserve them to prevent a CDN from sharing refreshed session cookies.
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        response.headers.set("Cache-Control", "private, no-store");
      },
    },
  });

  try {
    await supabase.auth.getUser();
  } catch {
    // No access is granted here. The server-only DAL re-verifies identity and
    // denies access if Auth is unavailable. Do not expose upstream error details.
  }
  return response;
}
