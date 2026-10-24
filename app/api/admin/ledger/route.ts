import type { NextRequest } from "next/server";
import { adminRequest } from "@/lib/admin/api";
// Read-only POST keeps student-email search terms out of URLs/access-log paths.
export function POST(request: NextRequest) { return adminRequest("ledger", request); }
