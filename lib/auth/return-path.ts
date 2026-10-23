// Limit post-login destinations to app-owned protected routes. Never redirect
// to an untrusted URL, including backslash/protocol-relative variants.
export function safeReturnPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") ||
      value.startsWith("//") || /[\\\u0000-\u0020]/.test(value)) return "/dashboard";
  try {
    const url = new URL(value, "https://labpc.invalid");
    if (url.origin !== "https://labpc.invalid" || !/^\/(dashboard|admin)(\/|$)/.test(url.pathname)) {
      return "/dashboard";
    }
    return url.pathname + url.search;
  } catch {
    return "/dashboard";
  }
}
