"use client";

import { useState } from "react";
import { publicStatusAnnouncement, type PublicStatusSnapshot } from "@/lib/status/public-status";

export function useStatusAnnouncements(data: PublicStatusSnapshot["data"], state: PublicStatusSnapshot["state"]) {
  const [snapshot, setSnapshot] = useState<PublicStatusSnapshot & { message: string; revision: number }>({
    data: undefined, state: "loading", message: "", revision: 0,
  });
  // Adjust only when query inputs change, not on freshness-clock ticks. React
  // retries this component before committing children; there is no effect loop
  // or imperative mutation of a live-region node managed by React.
  if (data !== snapshot.data || state !== snapshot.state) {
    const message = publicStatusAnnouncement(snapshot, { data, state });
    setSnapshot({ data, state, message: message ?? snapshot.message,
      revision: snapshot.revision + (message ? 1 : 0) });
  }
  return { message: snapshot.message, revision: snapshot.revision };
}
