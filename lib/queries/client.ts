import { QueryClient } from "@tanstack/react-query";
import { PUBLIC_STATUS_POLL_INTERVAL_MS } from "@/lib/constants/reservations";

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: PUBLIC_STATUS_POLL_INTERVAL_MS,
        refetchOnWindowFocus: true,
        retry: 1,
      },
      // Automatically retrying a reservation can duplicate a committed request
      // whose response was lost. Mutations need explicit domain-aware handling.
      mutations: { retry: false },
    },
  });
}
