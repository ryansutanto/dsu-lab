import { describe, expect, it } from "vitest";
import { safeReturnPath } from "@/lib/auth/return-path";

describe("post-login destinations", () => {
  it.each(["/dashboard", "/dashboard/bookings?date=2026-10-24", "/admin", "/admin/ledger?status=confirmed"])(
    "keeps allowed internal path %s", (path) => expect(safeReturnPath(path)).toBe(path),
  );
  it.each([undefined, null, ["/admin"], "https://evil.test", "//evil.test", "/\\evil.test",
    "/dashboard/../../evil", "/dashboardish", "/auth/login", "/%2f%2fevil.test", "/admin\nLocation: https://evil.test"])(
    "rejects untrusted destination %#", (path) => expect(safeReturnPath(path)).toBe("/dashboard"),
  );
  it("removes fragments", () => expect(safeReturnPath("/admin#section")).toBe("/admin"));
});
