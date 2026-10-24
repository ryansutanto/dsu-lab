import type { NextRequest } from "next/server";
import { studentRequest } from "@/lib/bookings/api";
export function POST(request: NextRequest) { return studentRequest("cancel", request); }
