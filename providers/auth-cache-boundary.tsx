"use client";

import { useEffect, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { readPublicSupabaseConfig } from "@/lib/env/public";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { createAuthCacheHandler } from "@/lib/queries/auth-cache";
import { useRouter } from "next/navigation";
import { AUTH_CHANNEL, broadcastAuthChange } from "@/lib/auth/broadcast";
import { queryKeys } from "@/lib/queries/keys";

export function AuthCacheBoundary({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(AUTH_CHANNEL);
    channel.onmessage = (event) => {
      if (event.data !== "changed") return;
      void queryClient.cancelQueries({ queryKey: queryKeys.private.all });
      queryClient.removeQueries({ queryKey: queryKeys.private.all });
      router.refresh();
    };
    return () => channel.close();
  }, [queryClient, router]);
  useEffect(() => {
    if (!readPublicSupabaseConfig().configured) return;
    const handleAccountChange = createAuthCacheHandler(queryClient);
    const { data: { subscription } } = createBrowserSupabaseClient().auth
      .onAuthStateChange((event, session) => {
        handleAccountChange(session?.user.id ?? null);
        if (event === "SIGNED_OUT") router.refresh();
        // A full-page email callback writes cookies on the server, outside the
        // browser SDK. Its first authenticated mount must invalidate other tabs.
        if (event === "INITIAL_SESSION" && session) broadcastAuthChange();
      });
    return () => subscription.unsubscribe();
  }, [queryClient, router]);
  return children;
}
