import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader() {
  return (
    <header className="border-b border-border px-5 py-4 sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
        <Link href="/" className="flex min-h-11 items-center gap-3 font-bold" aria-label="LabPC Reserve home">
          <span className="shrink-0 whitespace-nowrap text-brand" aria-hidden="true">DSU</span>
          <span>LabPC Reserve</span>
        </Link>
        <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-4">
          <ThemeToggle />
          <Link href="/auth/login" className="inline-flex min-h-11 items-center underline">Account access</Link>
        </nav>
      </div>
    </header>
  );
}
