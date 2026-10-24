"use client";

export const AUTH_CHANNEL = "labpc-auth-transition";
// Server auth writes cookies, so the browser SDK does not originate its normal
// cross-tab event. Broadcast only an invalidation signal, never tokens or identity.
export function broadcastAuthChange() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(AUTH_CHANNEL);
  channel.postMessage("changed");
  channel.close();
}
