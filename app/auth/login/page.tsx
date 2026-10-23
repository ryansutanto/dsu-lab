import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Campus account access" };

export default function LoginPage() {
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">Campus account access</h1>
      <p className="leading-7 text-muted-foreground">Campus sign-in is being prepared. Please check back soon.</p>
      <Link href="/" className="inline-flex min-h-11 items-center underline">Return to campus labs</Link>
    </section>
  );
}
