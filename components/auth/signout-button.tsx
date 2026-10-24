"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { queryKeys } from "@/lib/queries/keys";
import { authResultSchema } from "@/lib/auth/validation";
import { broadcastAuthChange } from "@/lib/auth/broadcast";

export function SignoutButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const router = useRouter();
  const client = useQueryClient();
  return <div className="space-y-2">
    <Button variant="outline" disabled={pending} onClick={async () => {
      setPending(true); setError(false);
      try {
        const response = await fetch("/api/auth/signout", { method: "POST", credentials: "same-origin", cache: "no-store",
          headers: { "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(15_000) });
        const result = authResultSchema.parse(await response.json());
        if (!response.ok || result.outcome !== "success") throw new Error("Signout unavailable");
        await client.cancelQueries({ queryKey: queryKeys.private.all });
        client.removeQueries({ queryKey: queryKeys.private.all });
        broadcastAuthChange();
        // Full navigation also discards authenticated Server Component/router
        // caches and mounted private UI. Public server data remains sanitized.
        window.location.replace("/");
      } catch { setError(true); router.refresh(); }
      finally { setPending(false); }
    }}>{pending ? "Signing out…" : "Sign out"}</Button>
    {error && <p role="alert" className="text-body text-destructive">Sign-out could not be completed. Please try again.</p>}
  </div>;
}
