import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/guards";
import { SignoutButton } from "@/components/auth/signout-button";
import Link from "next/link";

export const metadata: Metadata = { title: "Lab administration" };
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireAdmin();
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">Lab administration</h1>
      <Link href="/dashboard" className="inline-flex min-h-11 items-center underline">Your reservations</Link>
      <SignoutButton />
      <p className="leading-7 text-muted-foreground">Maintenance controls and the reservation ledger will appear here.</p>
    </section>
  );
}
