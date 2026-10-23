"use client";

import { isServer, QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { makeQueryClient } from "@/lib/queries/client";
import { AuthCacheBoundary } from "./auth-cache-boundary";

let browserQueryClient: QueryClient | undefined;
function getQueryClient() {
  // Each server render gets a fresh cache; only the browser reuses its cache.
  // Keeping the browser instance outside React also survives initial suspension.
  if (isServer) return makeQueryClient();
  return browserQueryClient ??= makeQueryClient();
}

export function QueryProvider({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <AuthCacheBoundary>{children}</AuthCacheBoundary>
    </QueryClientProvider>
  );
}
