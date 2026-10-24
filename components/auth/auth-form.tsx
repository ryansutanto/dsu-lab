"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { loginSchema, signupSchema, emailDomainAllowed, authMessages, authResultSchema, type SignupInput } from "@/lib/auth/validation";
import { safeReturnPath } from "@/lib/auth/return-path";
import { queryKeys } from "@/lib/queries/keys";
import { broadcastAuthChange } from "@/lib/auth/broadcast";

export function AuthForm({ mode, enabled, next, domains = [] }: {
  mode: "login" | "signup"; enabled: boolean; next: string; domains?: readonly string[];
}) {
  const signup = mode === "signup";
  const router = useRouter();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const { register, handleSubmit, setError, resetField, reset, formState: { errors, isSubmitting } } = useForm<SignupInput>({
    resolver: zodResolver(signup ? signupSchema : loginSchema.extend({ confirmPassword: z.string() })),
    defaultValues: { email: "", password: "", confirmPassword: "" },
  });
  useEffect(() => { if (message) errorRef.current?.focus(); }, [message]);

  const submit = handleSubmit(async (values) => {
    setMessage("");
    if (signup && !emailDomainAllowed(values.email, domains)) {
      setError("email", { message: authMessages.domain_not_allowed }, { shouldFocus: true });
      return;
    }
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, next }), signal: AbortSignal.timeout(45_000),
      });
      const result = authResultSchema.parse(await response.json());
      if (response.ok && result.outcome === "success") {
        await queryClient.cancelQueries({ queryKey: queryKeys.private.all });
        queryClient.removeQueries({ queryKey: queryKeys.private.all });
        broadcastAuthChange();
        router.replace(safeReturnPath(result.redirectTo));
        router.refresh();
      } else if (response.ok && result.outcome === "check_email") { reset(); setSent(true); }
      else setMessage(authMessages[result.outcome]);
    } catch { setMessage(authMessages.unavailable); }
    finally { resetField("password"); resetField("confirmPassword"); }
  });

  if (sent) return <div className="space-y-4 rounded-xl border border-border bg-card p-6">
    <p role="status" className="leading-7">{authMessages.check_email}</p>
    <Link href={`/auth/login?next=${encodeURIComponent(next)}`} className="inline-flex min-h-11 items-center underline">Return to sign in</Link>
    <Button variant="outline" className="block" onClick={() => setSent(false)}>Use another email</Button>
  </div>;

  return <form onSubmit={submit} noValidate aria-label={signup ? "Create campus account" : "Campus sign in"}
    aria-busy={isSubmitting} className="space-y-5 rounded-xl border border-border bg-card p-4 sm:p-6">
    {!enabled && <p className="leading-7 text-muted-foreground">{signup ? authMessages.signup_unavailable : authMessages.unavailable} You can still view public lab availability.</p>}
    {message && <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-lg border border-destructive p-3 text-body leading-6 text-destructive">{message}</p>}
    <div className="space-y-2">
      <label htmlFor={`${mode}-email`} className="block text-body font-semibold">Campus email</label>
      <input {...register("email")} id={`${mode}-email`} type="email" autoComplete="email" inputMode="email"
        autoCapitalize="none" spellCheck={false} required maxLength={254} disabled={!enabled || isSubmitting}
        aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? `${mode}-email-error` : undefined} className="auth-input" />
      {errors.email && <p id={`${mode}-email-error`} className="text-body text-destructive">{errors.email.message}</p>}
    </div>
    <div className="space-y-2">
      <label htmlFor={`${mode}-password`} className="block text-body font-semibold">Password</label>
      <input {...register("password")} id={`${mode}-password`} type="password" autoComplete={signup ? "new-password" : "current-password"}
        required maxLength={128} disabled={!enabled || isSubmitting} aria-invalid={Boolean(errors.password)}
        aria-describedby={errors.password ? `${mode}-password-error` : signup ? "password-hint" : undefined} className="auth-input" />
      {signup && <p id="password-hint" className="text-body text-muted-foreground">Use 8–128 characters. Spaces are preserved.</p>}
      {errors.password && <p id={`${mode}-password-error`} className="text-body text-destructive">{errors.password.message}</p>}
    </div>
    {signup && <div className="space-y-2">
      <label htmlFor="confirm-password" className="block text-body font-semibold">Confirm password</label>
      <input {...register("confirmPassword")} id="confirm-password" type="password" autoComplete="new-password" required maxLength={128}
        disabled={!enabled || isSubmitting} aria-invalid={Boolean(errors.confirmPassword)}
        aria-describedby={errors.confirmPassword ? "confirm-password-error" : undefined} className="auth-input" />
      {errors.confirmPassword && <p id="confirm-password-error" className="text-body text-destructive">{errors.confirmPassword.message}</p>}
    </div>}
    <Button type="submit" disabled={!enabled || isSubmitting} className="w-full px-2 sm:px-4">
      {isSubmitting ? (signup ? "Creating account…" : "Signing in…") : signup ? "Create campus account" : "Sign in"}
    </Button>
  </form>;
}
