"use client";

import { useEffect, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { readPublicSupabaseConfig } from "@/lib/env/public";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { createAuthCacheHandler } from "@/lib/queries/auth-cache";

export function AuthCacheBoundary({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!readPublicSupabaseConfig().configured) return;
    const handleAccountChange = createAuthCacheHandler(queryClient);
    const { data: { subscription } } = createBrowserSupabaseClient().auth
      .onAuthStateChange((_event, session) => handleAccountChange(session?.user.id ?? null));
    return () => subscription.unsubscribe();
  }, [queryClient]);
  return children;
}
