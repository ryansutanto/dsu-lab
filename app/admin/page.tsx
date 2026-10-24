import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/guards";
import { SignoutButton } from "@/components/auth/signout-button";
import Link from "next/link";
import { AdminPanel } from "@/components/admin/admin-panel";

export const metadata: Metadata = { title: "Lab administration" };
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { profile } = await requireAdmin();
  return (
    <section className="space-y-8">
      <div className="space-y-4">
      <h1 className="text-3xl font-bold">Lab administration</h1>
      <Link href="/dashboard" className="inline-flex min-h-11 items-center underline">Your reservations</Link>
      <SignoutButton />
      <p className="text-body leading-7 text-muted-foreground">Manage workstation maintenance and review reservations. All dates and times are Korea Standard Time.</p>
      </div>
      <AdminPanel key={profile.id} accountId={profile.id} />
    </section>
  );
}
