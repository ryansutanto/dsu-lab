import type { Metadata } from "next";
import { requireAccount } from "@/lib/auth/guards";
import { SignoutButton } from "@/components/auth/signout-button";
import Link from "next/link";

export const metadata: Metadata = { title: "Your reservations" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { profile } = await requireAccount("/dashboard");
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">Your reservations</h1>
      <p className="text-body break-words text-muted-foreground">Signed in as {profile.email}</p>
      {profile.role === "admin" && <Link href="/admin" className="inline-flex min-h-11 items-center underline">Lab administration</Link>}
      <SignoutButton />
      <p className="leading-7 text-muted-foreground">Booking tools and your upcoming reservations will appear here.</p>
    </section>
  );
}
