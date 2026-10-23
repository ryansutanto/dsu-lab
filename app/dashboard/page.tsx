import type { Metadata } from "next";
import { requireAccount } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Your reservations" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireAccount("/dashboard");
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">Your reservations</h1>
      <p className="leading-7 text-muted-foreground">Booking tools and your upcoming reservations will appear here.</p>
    </section>
  );
}
