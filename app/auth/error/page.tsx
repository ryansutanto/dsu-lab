import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Email verification unsuccessful", referrer: "no-referrer" };
export default function AuthErrorPage() {
  return <section className="max-w-2xl space-y-4">
    <h1 className="text-3xl font-bold">This verification link could not be used.</h1>
    <p className="leading-7 text-muted-foreground">The link may have expired or already been used. If your address is verified, sign in. Otherwise, try signing up again to request a new email. For links that use a browser session, open the email in the browser where you signed up.</p>
    <Link href="/auth/login" className="inline-flex min-h-11 items-center underline">Return to sign in</Link>
  </section>;
}
