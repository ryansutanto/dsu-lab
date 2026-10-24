import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { getAuthContext } from "@/lib/auth/session";
import { getSignupDomains } from "@/lib/auth/signup-domains";
import { safeReturnPath } from "@/lib/auth/return-path";
import { signupCallbackUrl } from "@/lib/auth/http";

export const metadata: Metadata = { title: "Create a campus account" };
export const dynamic = "force-dynamic";
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeReturnPath((await searchParams).next);
  const context = await getAuthContext();
  if (context.status === "authenticated") redirect(next);
  const domains = await getSignupDomains();
  let enabled = Boolean(domains?.length);
  try { signupCallbackUrl(next); } catch { enabled = false; }
  return <section className="mx-auto max-w-md space-y-6">
    <div className="space-y-3">
      <p className="text-body font-semibold text-brand">Start with your campus email</p>
      <h1 className="text-2xl font-bold sm:text-3xl">Create your account.</h1>
      <p className="leading-7 text-muted-foreground">Use a DSU-approved email address. Verify your address through the email we send before signing in.</p>
    </div>
    {Boolean(domains?.length) && <p className="text-body leading-6 text-muted-foreground break-words">Approved domains: {domains!.map((domain) => `@${domain}`).join(", ")}</p>}
    <AuthForm mode="signup" enabled={enabled} domains={domains ?? []} next={next} />
    <p className="text-body">Already registered? <Link href={`/auth/login?next=${encodeURIComponent(next)}`} className="inline-flex min-h-11 items-center underline">Sign in</Link></p>
    <Link href="/" className="inline-flex min-h-11 items-center underline">Return to campus labs</Link>
  </section>;
}
