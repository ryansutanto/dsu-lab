import type { Metadata } from "next";
import { requireAccount } from "@/lib/auth/guards";
import { SignoutButton } from "@/components/auth/signout-button";
import Link from "next/link";
import { StudentDashboard } from "@/components/bookings/student-dashboard";

export const metadata: Metadata = { title: "Your reservations" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { profile } = await requireAccount("/dashboard");
  return (
    <section className="space-y-8">
      <div className="space-y-4">
      <h1 className="text-3xl font-bold">Your reservations</h1>
      <p className="text-body break-words text-muted-foreground">Signed in as {profile.email}</p>
      {profile.role === "admin" && <Link href="/admin" className="inline-flex min-h-11 items-center underline">Lab administration</Link>}
      <SignoutButton />
      </div>
      <StudentDashboard key={profile.id} accountId={profile.id} />
    </section>
  );
}
