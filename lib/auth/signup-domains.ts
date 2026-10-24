import "server-only";
import { createPublicSupabaseClient } from "@/lib/supabase/public";
import { signupDomainsSchema } from "./validation";

export async function getSignupDomains(): Promise<string[] | null> {
  try {
    const { data, error } = await createPublicSupabaseClient().rpc("get_signup_email_domains")
      .abortSignal(AbortSignal.timeout(8_000));
    const result = signupDomainsSchema.safeParse(data);
    return !error && result.success ? [...new Set(result.data)] : null;
  } catch { return null; }
}
