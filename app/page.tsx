import Link from "next/link";
import { PublicStatusDashboard } from "@/components/status/public-status-dashboard";
import { buttonVariants } from "@/components/ui/button";

export default function HomePage() {
  return (
    <div className="space-y-10">
      <section className="flex flex-wrap items-end justify-between gap-6" aria-labelledby="page-title">
        <div className="max-w-2xl space-y-4">
          <p className="text-body font-semibold text-brand">Dongseo University · Campus labs</p>
          <h1 id="page-title" className="text-3xl font-bold leading-tight sm:text-4xl">Find your next study spot.</h1>
          <p className="text-base leading-7 text-muted-foreground">Check workstation availability across four campus labs, then sign in to reserve a PC.</p>
        </div>
        <Link href="/auth/login" className={buttonVariants()}>Login with Campus Email</Link>
      </section>
      <PublicStatusDashboard />
      {process.env.NODE_ENV === "development" && <p>
        <Link href="/design-system" className="inline-flex min-h-11 items-center underline">View component preview</Link>
      </p>}
    </div>
  );
}
