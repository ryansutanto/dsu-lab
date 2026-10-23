import "server-only";

import { redirect } from "next/navigation";
import { getAuthContext } from "./session";
import { safeReturnPath } from "./return-path";

// Call inside every protected page and future Server Action/Route Handler.
// Layout checks and proxy refresh alone are not authorization boundaries.
export async function requireAccount(returnTo = "/dashboard") {
  const context = await getAuthContext();
  switch (context.status) {
    case "authenticated": return context;
    case "unauthenticated":
      redirect(`/auth/login?next=${encodeURIComponent(safeReturnPath(returnTo))}`);
    case "ineligible": redirect("/auth/access-denied");
    case "configuration_required":
    case "unavailable": redirect("/auth/unavailable");
  }
}

export async function requireAdmin() {
  const context = await requireAccount("/admin");
  if (context.profile.role !== "admin") redirect("/auth/access-denied");
  return context;
}
