import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Lab administration" };
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireAdmin();
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">Lab administration</h1>
      <p className="leading-7 text-muted-foreground">Maintenance controls and the reservation ledger will appear here.</p>
    </section>
  );
}
