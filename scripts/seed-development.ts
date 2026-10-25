// CLI only: never import this file from application code or expose an HTTP route.
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEnv, promisify } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { readPublicSupabaseConfig } from "../lib/env/public.ts";

export const trialPassword = "LabPC-Dev-2026!";
export const trialMarker = "labpc-local-trial-v1";
export const trialAccounts = [
  { email: "student1@students.example.test", role: "student" },
  { email: "student2@students.example.test", role: "student" },
  { email: "admin@staff.example.test", role: "admin" },
] as const;
type Target = { apiUrl: string; databaseUrl: string; publicKey: string; adminKey: string };
type TrialAuth = Pick<SupabaseClient["auth"]["admin"], "listUsers" | "createUser" | "updateUserById">;
type TrialDatabase = { query: (sql: string, values?: unknown[]) => Promise<unknown> };
const root = fileURLToPath(new URL("../", import.meta.url));
const run = promisify(execFile);
class TrialSetupError extends Error {}

export function localTarget(status: Record<string, unknown>, nodeEnv?: string): Target {
  if (nodeEnv === "production") throw new TrialSetupError("Trial seeding is disabled in production mode.");
  // These values come ONLY from `supabase status`, not application env vars,
  // DATABASE_URL, a linked remote project, or a browser-supplied configuration.
  const apiUrl = String(status.API_URL ?? "");
  const databaseUrl = String(status.DB_URL ?? "");
  const publicKey = String(status.PUBLISHABLE_KEY || status.ANON_KEY || "");
  const adminKey = String(status.SECRET_KEY || status.SERVICE_ROLE_KEY || "");
  let api: URL, database: URL;
  try { api = new URL(apiUrl); database = new URL(databaseUrl); }
  catch { throw new TrialSetupError("Run npm run supabase:start before seeding local accounts."); }
  const loopback = (host: string) => ["127.0.0.1", "localhost", "[::1]"].includes(host);
  if (api.protocol !== "http:" || !loopback(api.hostname) || api.port !== "54321" ||
      api.username || api.password || api.pathname !== "/" || api.search || api.hash ||
      !["postgres:", "postgresql:"].includes(database.protocol) || !loopback(database.hostname) ||
      database.port !== "54322" || database.username !== "postgres" || database.pathname !== "/postgres" ||
      database.search || database.hash || !adminKey ||
      !readPublicSupabaseConfig({ url: apiUrl, publishableKey: publicKey }).configured) {
    throw new TrialSetupError("Trial seeding accepts only the local Supabase API on 54321 and database on 54322, with a public app key.");
  }
  return { apiUrl: api.origin, databaseUrl, publicKey, adminKey };
}

export function localEnvironment(existing: string, target: Target) {
  const values = parseEnv(existing);
  if (values.NEXT_PUBLIC_SUPABASE_URL && values.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "") !== target.apiUrl) {
    throw new TrialSetupError(".env.local points to another project. Back it up and remove it before setting up the local trial.");
  }
  // Update only the three app settings. No owner connection or admin key is saved.
  const settings = {
    NEXT_PUBLIC_SUPABASE_URL: target.apiUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: target.publicKey,
    APP_URL: "http://localhost:3000",
  };
  let result = existing;
  for (const [key, value] of Object.entries(settings)) {
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^(?:export\\s+)?${key}\\s*=.*$`, "gm");
    if (pattern.test(result)) result = result.replace(pattern, () => line);
    else result += `${result.endsWith("\n") || !result ? "" : "\n"}${line}\n`;
  }
  return result;
}

export async function seedAccounts(auth: TrialAuth, database: TrialDatabase, password: string) {
  if (password.length < 8 || password.length > 128) throw new TrialSetupError("LABPC_DEV_PASSWORD must contain 8–128 characters.");
  const existing = new Map<string, { id: string; app_metadata: Record<string, unknown> }>();
  for (let page = 1; ; page++) {
    const { data, error } = await auth.listUsers({ page, perPage: 100 });
    if (error) throw new TrialSetupError("Cannot inspect local Auth users. Check the local stack and its admin API key.");
    for (const user of data.users) {
      const email = user.email?.toLowerCase();
      if (email && trialAccounts.some((account) => account.email === email)) {
        if (existing.has(email) || user.app_metadata?.labpc_development_seed !== trialMarker) {
          throw new TrialSetupError("A trial email already belongs to an unmarked account; no existing account will be taken over.");
        }
        existing.set(email, user);
      }
    }
    if (data.users.length < 100) break;
  }
  // The owner connection is local-only. Preserve any other local domains/quota.
  await database.query(`UPDATE app_private.reservation_settings
    SET allowed_email_domains = ARRAY(SELECT DISTINCT lower(d) FROM
      unnest(allowed_email_domains || ARRAY['students.example.test']) d ORDER BY lower(d))
    WHERE singleton`);
  const profiles = [];
  for (const account of trialAccounts) {
    const attributes = { email: account.email, password, email_confirm: true,
      app_metadata: { labpc_development_seed: trialMarker } };
    const previous = existing.get(account.email);
    const { data, error } = previous
      ? await auth.updateUserById(previous.id, attributes)
      : await auth.createUser(attributes);
    if (error || !data.user || data.user.email?.toLowerCase() !== account.email ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.user.id)) {
      throw new TrialSetupError("Local Auth account seeding did not complete. Restart the stack and rerun dev:seed to repair partial setup.");
    }
    profiles.push({ id: data.user.id, email: account.email, role: account.role });
  }
  // Grant the explicit admin UUID using trusted owner SQL, never Auth user metadata.
  await database.query(`INSERT INTO public.users (id, email, role)
    SELECT id, email, role FROM jsonb_to_recordset($1::jsonb) AS seed(id uuid, email text, role text)
    ON CONFLICT (id) DO UPDATE SET email=EXCLUDED.email, role=EXCLUDED.role`, [JSON.stringify(profiles)]);
  return profiles;
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new TrialSetupError("Trial seeding is disabled in production mode.");
  let status: Record<string, unknown>;
  try {
    const { stdout } = await run(fileURLToPath(new URL("../node_modules/.bin/supabase", import.meta.url)),
      ["status", "--output", "json"], { cwd: root, timeout: 30_000, maxBuffer: 1024 * 1024 });
    status = JSON.parse(stdout);
  } catch { throw new TrialSetupError("Cannot read the local Supabase stack. Start Docker and run npm run supabase:start."); }
  const target = localTarget(status, process.env.NODE_ENV);
  const envPath = new URL("../.env.local", import.meta.url);
  const existing = await readFile(envPath, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw new TrialSetupError("Cannot read .env.local.");
  });
  const environment = localEnvironment(existing, target); // Refuse a different project before mutating anything.
  const password = process.env.LABPC_DEV_PASSWORD ?? trialPassword;
  const fetchLocal: typeof fetch = (input, init) => fetch(input, { ...init, redirect: "error",
    signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) });
  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: fetchLocal } };
  const admin = createClient(target.apiUrl, target.adminKey, options);
  const database = new Client({ connectionString: target.databaseUrl, connectionTimeoutMillis: 10_000,
    statement_timeout: 10_000, application_name: "labpc-local-trial-seed" });
  try {
    await database.connect();
    // This also detects missing migrations without inventing an Auth schema.
    await database.query("SELECT public.get_admin_inventory(), count(*) FROM public.labs");
    await database.query(await readFile(new URL("../supabase/seed.sql", import.meta.url), "utf8"));
    const profiles = await seedAccounts(admin.auth.admin, database, password);
    for (const profile of profiles) {
      const student = createClient(target.apiUrl, target.publicKey, options);
      const { error } = await student.auth.signInWithPassword({ email: profile.email, password });
      if (error) throw new TrialSetupError("A seeded account could not sign in through local Supabase Auth. Rerun dev:seed after fixing the stack.");
      try {
        const { data, error: readError } = await student.from("users").select("id, role").eq("id", profile.id).single();
        if (readError || data?.role !== profile.role) throw new TrialSetupError("A seeded account could not read its expected profile through RLS.");
        const { data: inventory, error: accessError } = await student.rpc("get_admin_inventory");
        if (accessError || inventory?.outcome !== (profile.role === "admin" ? "success" : "unauthorized")) {
          throw new TrialSetupError("Trial staff/student authorization did not match the seeded profile roles.");
        }
      } finally { await student.auth.signOut({ scope: "local" }); }
    }
    await writeFile(envPath, environment, { mode: 0o600 });
  } finally { await database.end(); }
  console.log("Local trial accounts are ready; .env.local contains only the app's public project settings and origin.");
  for (const account of trialAccounts) console.log(`${account.role}: ${account.email}`);
  console.log(process.env.LABPC_DEV_PASSWORD ? "Password: the LABPC_DEV_PASSWORD value you supplied." : `Password for all trial accounts: ${trialPassword}`);
  console.log("Restart npm run dev, then open http://localhost:3000/auth/login. Accounts are pre-confirmed; ordinary signup still requires email confirmation.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    // Database/CLI errors can contain privileged connection details; do not dump them.
    console.error(error instanceof TrialSetupError ? error.message : "Local trial setup failed. Check Docker/local Supabase, migrations, and the dev:seed troubleshooting guide. No secret keys are printed.");
    process.exitCode = 1;
  });
}
