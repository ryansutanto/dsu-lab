import "server-only";

import { cache } from "react";
import { isAuthApiError, isAuthSessionMissingError } from "@supabase/supabase-js";
import { z } from "zod";
import { readPublicSupabaseConfig } from "@/lib/env/public";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { UserProfile } from "@/types/domain";

const profileSchema = z.object({
  id: z.uuid(), email: z.email(), full_name: z.string().nullable(),
  role: z.enum(["student", "admin"]), created_at: z.string(), updated_at: z.string(),
});

export type AuthContext =
  | { status: "authenticated"; profile: UserProfile;
      supabase: Awaited<ReturnType<typeof createServerSupabaseClient>> }
  | { status: "unauthenticated" | "configuration_required" | "unavailable" | "ineligible" };

// React cache is scoped to a Server Component render, not a persistent data
// cache. Never use unstable_cache or a module singleton for authenticated data.
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  if (!readPublicSupabaseConfig().configured) return { status: "configuration_required" };
  try {
    return await readAuthContext(await createServerSupabaseClient());
  } catch { return { status: "unavailable" }; }
});

// Also used immediately after a Route Handler changes session cookies. This
// uncached read verifies the new session, not a previous render's auth context.
export async function readAuthContext(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>): Promise<AuthContext> {
  try {
    // getSession() reads caller-controlled cookie data; it is NOT authorization.
    // getUser() verifies the access token with Supabase Auth on the server.
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error) {
      if (isAuthSessionMissingError(error) ||
          (isAuthApiError(error) && [400, 401, 403].includes(error.status))) {
        return { status: "unauthenticated" };
      }
      return { status: "unavailable" };
    }
    if (!user) return { status: "unauthenticated" };
    if (!user.email_confirmed_at) return { status: "ineligible" };

    const { data, error: profileError, status: profileStatus } = await supabase.from("users")
      .select("id,email,full_name,role,created_at,updated_at").eq("id", user.id).maybeSingle();
    if (profileError) {
      // Logout/expiry can happen after getUser() succeeds but before PostgREST
      // reads the profile. This is session loss, not an infrastructure outage.
      return { status: profileStatus === 401 ? "unauthenticated" : "unavailable" };
    }
    const profile = profileSchema.safeParse(data);
    if (!profile.success || profile.data.id !== user.id) return { status: "ineligible" };

    // Membership comes from the RLS-protected database row. Never infer admin
    // from email domain, user_metadata, app_metadata or a browser-supplied role.
    return { status: "authenticated", profile: profile.data, supabase };
  } catch {
    return { status: "unavailable" };
  }
}
