"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function ThemeToggle() {
  const mounted = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = mounted && resolvedTheme === "dark";
  const Icon = isDark ? Moon : Sun;
  return (
    <Button variant="outline" role="switch" aria-label="Dark mode" aria-checked={isDark}
      disabled={!mounted} onClick={() => setTheme(isDark ? "light" : "dark")}>
      <Icon aria-hidden="true" />
      <span>Dark mode</span>
    </Button>
  );
}
