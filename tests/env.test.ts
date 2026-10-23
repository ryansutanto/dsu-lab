import { describe, expect, it, vi } from "vitest";
import { assertPublicSupabaseBuildConfig, readPublicSupabaseConfig, requirePublicSupabaseConfig } from "@/lib/env/public";

const key = "sb_publishable_local_test_fixture_only";
const url = "https://example.supabase.co";
const jwt = (role: string) =>
  `${btoa('{"alg":"HS256"}')}.${btoa(JSON.stringify({ role }))}.unsigned-test-fixture`;

describe("public Supabase configuration", () => {
  it("accepts publishable and legacy anon keys", () => {
    expect(readPublicSupabaseConfig({ url, publishableKey: key }).configured).toBe(true);
    expect(readPublicSupabaseConfig({ url, publishableKey: jwt("anon") }).configured).toBe(true);
  });

  it.each(["http://localhost:54321", "http://127.0.0.1:54321", "http://[::1]:54321"])(
    "allows loopback development URL %s", (url) => {
      expect(readPublicSupabaseConfig({ url, publishableKey: key }).configured).toBe(true);
    },
  );

  it.each(["http://remote.example.test", "https://user:password@example.test",
    "https://example.test/path", "https://example.test/?token=private", "https://example.test/#fragment",
    "file:///tmp/project", "not a URL"])("rejects unsafe URL %s", (url) => {
    expect(readPublicSupabaseConfig({ url, publishableKey: key })).toEqual({ configured: false, reason: "invalid" });
  });

  it.each(["sb_secret_do_not_expose_test_fixture", jwt("service_role"), jwt("authenticated"),
    "plain-invalid-key-value", "eyJ.invalid.payload"])("rejects privileged/malformed key %#", (publishableKey) => {
    expect(readPublicSupabaseConfig({ url, publishableKey }).configured).toBe(false);
  });

  it("does not expose invalid configuration values in errors", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_never_echo_this_fixture");
    expect(() => requirePublicSupabaseConfig()).toThrow("Supabase public settings are missing or invalid.");
    expect(() => requirePublicSupabaseConfig()).not.toThrow("never_echo_this_fixture");
  });

  it("reports missing settings without trying to create a client", () => {
    expect(readPublicSupabaseConfig({ url: undefined, publishableKey: undefined })).toEqual({ configured: false, reason: "missing" });
  });

  it("stops unsafe/partial builds before public settings are bundled", () => {
    expect(() => assertPublicSupabaseBuildConfig({ url: undefined, publishableKey: undefined })).not.toThrow();
    expect(() => assertPublicSupabaseBuildConfig({ url, publishableKey: key })).not.toThrow();
    expect(() => assertPublicSupabaseBuildConfig({ url, publishableKey: undefined })).toThrow();
    expect(() => assertPublicSupabaseBuildConfig({ url, publishableKey: jwt("service_role") })).toThrow();
  });
});
