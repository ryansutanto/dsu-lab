import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { SignoutButton } from "@/components/auth/signout-button";
import { getAuthContext } from "@/lib/auth/session";
import { readPublicSupabaseConfig } from "@/lib/env/public";
import { safeReturnPath } from "@/lib/auth/return-path";

export const metadata: Metadata = { title: "Campus account access" };

export const dynamic = "force-dynamic";
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeReturnPath((await searchParams).next);
  const context = await getAuthContext();
  if (context.status === "authenticated") redirect(next);
  return (
    <section className="mx-auto max-w-md space-y-6">
      <div className="space-y-3">
        <p className="text-body font-semibold text-brand">Your campus account</p>
        <h1 className="text-2xl font-bold sm:text-3xl">Welcome back.</h1>
        <p className="leading-7 text-muted-foreground">Sign in with your verified campus email. Staff access requires an account authorized by the lab administrator.</p>
      </div>
      <AuthForm mode="login" enabled={readPublicSupabaseConfig().configured} next={next} />
      {context.status === "ineligible" && <div className="space-y-3"><p className="text-body text-muted-foreground">Your current account cannot enter protected pages. You can sign out or use another account.</p><SignoutButton /></div>}
      <p className="text-body">New here? <Link href={`/auth/signup?next=${encodeURIComponent(next)}`} className="inline-flex min-h-11 items-center underline">Create a campus account</Link></p>
      <Link href="/" className="inline-flex min-h-11 items-center underline">Return to campus labs</Link>
    </section>
  );
}
