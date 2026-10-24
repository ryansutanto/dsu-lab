import "server-only";
import type { NextRequest } from "next/server";
import { createAuthRouteClient } from "@/lib/supabase/route";
import { authJson, readAuthBody, signupCallbackUrl } from "./http";
import { readAuthContext } from "./session";
import { safeReturnPath } from "./return-path";
import { getSignupDomains } from "./signup-domains";
import { emailDomainAllowed, loginSchema, signupSchema } from "./validation";

export async function handleAuthMutation(kind: "login" | "signup" | "signout", request: NextRequest) {
  let input: unknown;
  try { input = await readAuthBody(request); }
  catch { return authJson("invalid_request", 403); }

  let client: ReturnType<typeof createAuthRouteClient> | undefined;
  try {
    if (kind === "signout") {
      client = createAuthRouteClient(request);
      const { error } = await client.supabase.auth.signOut({ scope: "local" });
      return client.applyCookies(authJson(error ? "unavailable" : "success", error ? 503 : 200, error ? undefined : "/"));
    }
    const parsed = (kind === "signup" ? signupSchema : loginSchema).safeParse(input);
    if (!parsed.success) return authJson("invalid_input", 400);
    const next = typeof input === "object" && input !== null && "next" in input ? input.next : undefined;
    const destination = safeReturnPath(next);
    if (kind === "signup") {
      // Read at submission time, not from stale browser props or an independent
      // env allowlist. The database trigger rechecks eligibility at confirmation.
      const domains = await getSignupDomains();
      if (!domains?.length) return authJson("signup_unavailable", 503);
      if (!emailDomainAllowed(parsed.data.email, domains)) return authJson("domain_not_allowed", 403);
      const emailRedirectTo = signupCallbackUrl(destination);
      client = createAuthRouteClient(request);
      const { data, error } = await client.supabase.auth.signUp({
        email: parsed.data.email, password: parsed.data.password, options: { emailRedirectTo },
      });
      if (error) return client.applyCookies(authJson(error.status === 429 ? "rate_limited" : "signup_failed", error.status === 429 ? 429 : 400));
      if (data.session) {
        // Confirm email must be enabled in Supabase. Do not silently turn an
        // auto-confirmed signup into a verified student login.
        await client.supabase.auth.signOut({ scope: "local" });
        return client.applyCookies(authJson("signup_unavailable", 503));
      }
      // Same message for a new signup and Supabase's obscured existing account.
      return client.applyCookies(authJson("check_email"));
    }
    client = createAuthRouteClient(request);
    const { error } = await client.supabase.auth.signInWithPassword(parsed.data);
    if (error) {
      const outcome = error.status === 429 ? "rate_limited" : error.code === "email_not_confirmed"
        ? "email_unconfirmed" : error.status && error.status >= 500 ? "unavailable" : "invalid_credentials";
      return client.applyCookies(authJson(outcome, outcome === "rate_limited" ? 429 : outcome === "unavailable" ? 503 : 401));
    }
    const context = await readAuthContext(client.supabase);
    if (context.status !== "authenticated") {
      await client.supabase.auth.signOut({ scope: "local" });
      const unavailable = context.status === "unavailable";
      return client.applyCookies(authJson(unavailable ? "unavailable" : "access_denied", unavailable ? 503 : 403));
    }
    return client.applyCookies(authJson("success", 200, destination));
  } catch {
    const response = authJson("unavailable", 503);
    return client ? client.applyCookies(response) : response;
  }
}
