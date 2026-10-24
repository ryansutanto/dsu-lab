import type { NextRequest } from "next/server";
import { adminRequest } from "@/lib/admin/api";
export function GET(request: NextRequest) { return adminRequest("conflicts", request); }
