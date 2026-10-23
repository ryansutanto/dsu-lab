import type { NextConfig } from "next";
import { assertPublicSupabaseBuildConfig } from "./lib/env/public.ts";

// Validate BEFORE Next.js inlines NEXT_PUBLIC_* values into browser bundles.
// Runtime-only validation would be too late to prevent a misconfigured secret
// from being included in the generated JavaScript.
assertPublicSupabaseBuildConfig();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  // Next 16 also gates HMR/debug WebSockets. Permit explicit loopback aliases
  // when the cloud dev server binds 0.0.0.0; do not allow arbitrary origins.
  allowedDevOrigins: ["localhost", "127.0.0.1", "[::1]"],
};

export default nextConfig;
