import type { NextRequest } from "next/server";
import { studentRequest } from "@/lib/bookings/api";
export function GET(request: NextRequest) { return studentRequest("reservations", request); }
