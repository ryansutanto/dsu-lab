"use client";

import { createBrowserClient } from "@supabase/ssr";
import { requirePublicSupabaseConfig } from "@/lib/env/public";
import { authCookieOptions } from "./options";
import type { Database } from "@/types/database";

export function createBrowserSupabaseClient() {
  const config = requirePublicSupabaseConfig();
  // @supabase/ssr reuses the browser client. Never use a service-role client here.
  return createBrowserClient<Database>(config.url, config.publishableKey, {
    cookieOptions: authCookieOptions,
  });
}
