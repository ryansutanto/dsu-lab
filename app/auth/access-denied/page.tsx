import type { Metadata } from "next";
import Link from "next/link";
import { SignoutButton } from "@/components/auth/signout-button";

export const metadata: Metadata = { title: "Access unavailable" };

export default function AccessDeniedPage() {
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">This page is not available to your account.</h1>
      <p className="leading-7 text-muted-foreground">Check that your campus email is verified. Staff access requires authorization from the lab administrator.</p>
      <SignoutButton />
      <Link href="/auth/login" className="inline-flex min-h-11 items-center underline">Sign in with another account</Link>
      <Link href="/" className="inline-flex min-h-11 items-center underline">Return to campus labs</Link>
    </section>
  );
}
