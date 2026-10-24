"use client";
import { useEffect, useState } from "react";

// Anchor to the database clock, not the student's timezone or clock setting.
// This timer changes controls locally between polls; it is never a live region.
export function useServerClock(serverNow: string | undefined, receivedAt: number) {
  const [tick, setTick] = useState<number | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return serverNow ? Date.parse(serverNow) + (tick === null || !receivedAt ? 0 : Math.max(0, tick - receivedAt)) : null;
}
