import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Account access unavailable" };

export default function AuthUnavailablePage() {
  return (
    <section className="max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">Campus account access is unavailable.</h1>
      <p className="leading-7 text-muted-foreground">Please try again later. You can return to the campus labs page in the meantime.</p>
      <Link href="/" className="inline-flex min-h-11 items-center underline">Return to campus labs</Link>
    </section>
  );
}
