import type { NextRequest } from "next/server";
import { adminRequest } from "@/lib/admin/api";
export function POST(request: NextRequest) { return adminRequest("maintenance", request); }
