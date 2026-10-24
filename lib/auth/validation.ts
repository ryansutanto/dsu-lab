import { z } from "zod";

const email = z.string().trim().toLowerCase().pipe(z.email({ error: "Enter a valid email address." }).max(254));
export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(128, "Use at most 128 characters."),
});
export const signupSchema = loginSchema.extend({
  password: z.string().min(8, "Use at least 8 characters.").max(128, "Use at most 128 characters."),
  confirmPassword: z.string(),
}).refine((value) => value.password === value.confirmPassword, {
  path: ["confirmPassword"], message: "Passwords must match.",
});
export type LoginInput = z.input<typeof loginSchema>;
export type SignupInput = z.input<typeof signupSchema>;

export const signupDomainsSchema = z.array(z.string().toLowerCase().regex(
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
));
export function emailDomainAllowed(email: string, domains: readonly string[]) {
  const parsed = loginSchema.shape.email.safeParse(email);
  return parsed.success && domains.includes(parsed.data.split("@")[1]);
}

export type AuthOutcome = "success" | "check_email" | "invalid_input" | "invalid_credentials"
  | "email_unconfirmed" | "domain_not_allowed" | "signup_unavailable" | "signup_failed"
  | "access_denied" | "unavailable" | "rate_limited" | "invalid_request";
export const authMessages: Record<AuthOutcome, string> = {
  success: "Signed in.",
  check_email: "Check your campus inbox. If signup can proceed, you’ll receive an email to verify your address. Then return here to sign in.",
  invalid_input: "Check your email and password and try again.",
  invalid_credentials: "The email or password is incorrect.",
  email_unconfirmed: "Verify your campus email before signing in. Check the confirmation email sent when you signed up.",
  domain_not_allowed: "Use an email address from an approved campus domain. Subdomains must be approved separately.",
  signup_unavailable: "Campus signup is unavailable. Please check again later or contact the lab administrator.",
  signup_failed: "Signup could not be completed. Try again later, or sign in if you already have an account.",
  access_denied: "This account does not have an eligible profile. Contact the lab administrator if your campus email is verified.",
  unavailable: "Account access is unavailable. Please try again later.",
  rate_limited: "Too many attempts. Please wait a few minutes before trying again.",
  invalid_request: "This request could not be accepted. Reload the page and try again.",
};
export const authResultSchema = z.object({
  outcome: z.enum(Object.keys(authMessages) as [AuthOutcome, ...AuthOutcome[]]),
  redirectTo: z.string().optional(),
});
export type AuthResult = z.infer<typeof authResultSchema>;
