import "server-only";

import { createClient } from "@supabase/supabase-js";
import { requirePublicSupabaseConfig } from "@/lib/env/public";
import type { Database } from "@/types/database";

// This client never reads request cookies or accepts a browser's access token.
// Public status must be identical for guests, students and administrators.
export function createPublicSupabaseClient() {
  const config = requirePublicSupabaseConfig();
  return createClient<Database>(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}
