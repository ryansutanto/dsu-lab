import { z } from "zod";

function isPublicSupabaseKey(value: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true;
  // Legacy public anon JWTs are supported. This inspects the key's intended
  // privilege, not its signature; Supabase verifies it when receiving requests.
  // Reject service-role JWTs and modern sb_secret_ keys before client creation.
  try {
    const parts = value.split(".");
    if (parts.length !== 3) return false;
    const payload: unknown = JSON.parse(
      atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")),
    );
    return z.object({ role: z.literal("anon") }).safeParse(payload).success;
  } catch {
    return false;
  }
}

const publicSupabaseSchema = z.object({
  url: z.url().refine((value) => {
    try {
      const url = new URL(value);
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      return (
        (url.protocol === "https:" || (local && url.protocol === "http:")) &&
        url.username === "" && url.password === "" &&
        url.pathname === "/" && url.search === "" && url.hash === ""
      );
    } catch {
      return false;
    }
  }),
  publishableKey: z.string().min(20).refine(isPublicSupabaseKey),
});

export type PublicSupabaseConfig = z.infer<typeof publicSupabaseSchema>;
export type SupabaseConfigResult =
  | { configured: true; value: PublicSupabaseConfig }
  | { configured: false; reason: "missing" | "invalid" };

export function readPublicSupabaseConfig(
  input = {
    // Keep direct references so Next.js can inline public build-time variables.
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  },
): SupabaseConfigResult {
  if (!input.url || !input.publishableKey) {
    return { configured: false, reason: "missing" };
  }
  const result = publicSupabaseSchema.safeParse(input);
  return result.success
    ? { configured: true, value: result.data }
    : { configured: false, reason: "invalid" };
}

export class SupabaseConfigurationError extends Error {
  constructor() {
    // Never include input values or Zod's raw diagnostics in logs/UI.
    super("Supabase public settings are missing or invalid.");
    this.name = "SupabaseConfigurationError";
  }
}

export function requirePublicSupabaseConfig(): PublicSupabaseConfig {
  const result = readPublicSupabaseConfig();
  if (!result.configured) throw new SupabaseConfigurationError();
  return result.value;
}

export function assertPublicSupabaseBuildConfig(
  input = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  },
) {
  // The foundation can run with neither setting. Partial/invalid settings must
  // stop the build before a secret could be embedded in a public bundle.
  if (!input.url && !input.publishableKey) return;
  if (!readPublicSupabaseConfig(input).configured) throw new SupabaseConfigurationError();
}
