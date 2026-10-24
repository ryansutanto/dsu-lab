import type { NextRequest } from "next/server";
import { handleConfirmation } from "@/lib/auth/confirmation";
export function GET(request: NextRequest) { return handleConfirmation(request, "token_hash"); }
