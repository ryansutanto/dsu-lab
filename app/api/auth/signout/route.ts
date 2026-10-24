import type { NextRequest } from "next/server";
import { handleAuthMutation } from "@/lib/auth/mutations";
export function POST(request: NextRequest) { return handleAuthMutation("signout", request); }
