import { describe, expect, it, vi } from "vitest";
import { emailDomainAllowed, loginSchema, signupDomainsSchema, signupSchema } from "@/lib/auth/validation";
import { authRequestUrl, readAuthBody, signupCallbackUrl } from "@/lib/auth/http";

describe("campus auth input and origin validation", () => {
  it("normalizes email while preserving the exact password", () => {
    expect(loginSchema.parse({ email: " Student@Campus.Example.Test ", password: "  password  " }))
      .toEqual({ email: "student@campus.example.test", password: "  password  " });
  });
  it("validates signup length and confirmation without imposing signup policy on existing passwords", () => {
    expect(loginSchema.safeParse({ email: "a@example.test", password: "short" }).success).toBe(true);
    for (const value of [{ password: "short", confirmPassword: "short" },
      { password: "password1", confirmPassword: "password2" }]) {
      expect(signupSchema.safeParse({ email: "a@example.test", ...value }).success).toBe(false);
    }
  });
  it("matches exact configured domains and fails closed with an empty or malformed list", () => {
    const domains = signupDomainsSchema.parse(["Students.Example.Test"]);
    expect(emailDomainAllowed("A@STUDENTS.EXAMPLE.TEST", domains)).toBe(true);
    for (const email of ["a@sub.students.example.test", "a@students.example.test.evil.test", "a@else.edu", "invalid"]) {
      expect(emailDomainAllowed(email, domains)).toBe(false);
    }
    expect(emailDomainAllowed("a@students.example.test", [])).toBe(false);
    for (const domain of ["*.edu", "@example.test", " example.test", "example.test/path"]) {
      expect(signupDomainsSchema.safeParse([domain]).success).toBe(false);
    }
  });
  it("rejects cross-origin, missing-origin, non-JSON and oversized bodies", async () => {
    for (const [origin, contentType, body] of [
      ["https://evil.test", "application/json", "{}"], ["", "application/json", "{}"],
      ["https://app.test", "text/plain", "{}"], ["https://app.test", "application/json", "x".repeat(4097)],
    ]) {
      const request = new Request("https://app.test/api/auth/login", {
        method: "POST", headers: { origin, "content-type": contentType }, body,
      });
      await expect(readAuthBody(request)).rejects.toThrow();
    }
  });
  it("builds email redirects only from a trusted configured origin", () => {
    vi.stubEnv("APP_URL", "https://reserve.example.test");
    expect(signupCallbackUrl("/dashboard")).toBe("https://reserve.example.test/auth/callback?next=%2Fdashboard");
    for (const origin of ["", "https://user:pass@example.test", "https://example.test/path", "http://example.test"]) {
      vi.stubEnv("APP_URL", origin);
      expect(() => signupCallbackUrl("/dashboard")).toThrow();
    }
  });
  it("preserves loopback aliases without accepting arbitrary Host overrides", () => {
    expect(authRequestUrl(new Request("http://localhost:3000/auth/confirm", { headers: { host: "127.0.0.1:3000" } })).origin)
      .toBe("http://127.0.0.1:3000");
    for (const host of ["evil.test:3000", "127.0.0.1:5000"]) {
      expect(authRequestUrl(new Request("http://localhost:3000/auth/confirm", { headers: { host } })).origin)
        .toBe("http://localhost:3000");
    }
  });
  it.each(["0.0.0.0", "[::]"])("accepts the actual loopback origin when Next binds %s", async (server) => {
    const request = new Request(`http://${server}:3000/api/auth/login`, { method: "POST",
      headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json" }, body: "{}" });
    expect(authRequestUrl(request).origin).toBe("http://localhost:3000");
    await expect(readAuthBody(request)).resolves.toEqual({});
    for (const host of ["evil.test:3000", "localhost:5000", "user@localhost:3000", "localhost:3000/path"]) {
      const forged = new Request(`http://${server}:3000/api/auth/login`, { method: "POST",
        headers: { host, origin: "http://evil.test:3000", "content-type": "application/json" }, body: "{}" });
      await expect(readAuthBody(forged)).rejects.toThrow();
    }
  });
});
