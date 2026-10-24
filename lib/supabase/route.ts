import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { requirePublicSupabaseConfig } from "@/lib/env/public";
import { privateAuthResponse } from "@/lib/auth/http";
import { authCookieOptions } from "./options";
import type { Database } from "@/types/database";

export function createAuthRouteClient(request: NextRequest) {
  const config = requirePublicSupabaseConfig();
  const pending = new Map<string, { name: string; value: string; options: CookieOptions }>();
  const cacheHeaders = new Headers();
  const supabase = createServerClient<Database>(config.url, config.publishableKey, {
    cookieOptions: authCookieOptions,
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store",
      signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) }) },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const cookie of values) {
          request.cookies.set(cookie.name, cookie.value);
          pending.set(cookie.name, cookie);
        }
        Object.entries(headers).forEach(([key, value]) => cacheHeaders.set(key, value));
      },
    },
  });
  return {
    supabase,
    applyCookies(response: NextResponse) {
      pending.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      cacheHeaders.forEach((value, name) => response.headers.set(name, value));
      return privateAuthResponse(response);
    },
  };
}
