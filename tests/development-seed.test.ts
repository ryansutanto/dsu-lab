import { describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import { localEnvironment, localTarget, seedAccounts, trialAccounts, trialMarker, trialPassword } from "../scripts/seed-development.ts";

const status = { API_URL: "http://127.0.0.1:54321", DB_URL: "postgresql://postgres:local-pass@127.0.0.1:54322/postgres",
  PUBLISHABLE_KEY: "sb_publishable_local_trial_test", SECRET_KEY: "sb_secret_fake_local_trial_test" };
function user(index: number, marked = true): User {
  return { id: `20000000-0000-4000-8000-00000000000${index + 1}`, email: trialAccounts[index].email,
    app_metadata: marked ? { labpc_development_seed: trialMarker } : {}, user_metadata: {},
    aud: "authenticated", created_at: "2026-10-25T00:00:00Z" };
}
function harness(users: User[] = []) {
  const auth = {
    listUsers: vi.fn().mockResolvedValue({ data: { users }, error: null }),
    createUser: vi.fn().mockImplementation(async ({ email }) => ({
      data: { user: user(trialAccounts.findIndex((account) => account.email === email)) }, error: null,
    })),
    updateUserById: vi.fn().mockImplementation(async (id) => ({ data: { user: users.find((entry) => entry.id === id) }, error: null })),
  };
  const database = { query: vi.fn().mockResolvedValue({ rows: [] }) };
  return { auth, database };
}

describe("development seed target and environment", () => {
  it("accepts only the intended local stack and keeps privileged keys out of the app file", () => {
    const target = localTarget(status, "development");
    const env = localEnvironment("# Existing notes\nOTHER=value\nNEXT_PUBLIC_SUPABASE_URL=\nAPP_URL=\n", target);
    expect(env).toContain("OTHER=value");
    expect(env).toContain(`NEXT_PUBLIC_SUPABASE_URL=${status.API_URL}`);
    expect(env).toContain(`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${status.PUBLISHABLE_KEY}`);
    expect(env).toContain("APP_URL=http://localhost:3000");
    expect(env).not.toContain(status.SECRET_KEY);
    expect(env).not.toContain(status.DB_URL);
    expect(localEnvironment(env, target)).toBe(env);
  });
  it("accepts the legacy local anon JWT while refusing a privileged public key", () => {
    const jwt = `header.${Buffer.from(JSON.stringify({ role: "anon" })).toString("base64url")}.signature`;
    expect(localTarget({ ...status, PUBLISHABLE_KEY: "", ANON_KEY: jwt }).publicKey).toBe(jwt);
    expect(() => localTarget({ ...status, PUBLISHABLE_KEY: status.SECRET_KEY })).toThrow(/public app key/);
  });
  it.each([
    { API_URL: "https://project.supabase.co" }, { API_URL: "http://127.0.0.1:54329" },
    { API_URL: "http://secret@127.0.0.1:54321" }, { API_URL: "http://127.0.0.1:54321/path" },
    { DB_URL: "postgres://postgres:password@database.example.test:54322/postgres" },
    { DB_URL: "postgres://postgres:password@127.0.0.1:54322/postgres?host=database.example.test" },
    { DB_URL: "postgres://postgres:password@127.0.0.1:54322/other_database" },
    { DB_URL: "postgres://postgres:password@127.0.0.1:6543/postgres" }, { SECRET_KEY: "" },
  ])("rejects remote, malformed and redirected targets: %j", (change) => {
    expect(() => localTarget({ ...status, ...change })).toThrow();
  });
  it("rejects production mode and preserves a different project's env file", () => {
    expect(() => localTarget(status, "production")).toThrow(/production/);
    expect(() => localEnvironment("NEXT_PUBLIC_SUPABASE_URL=https://other.supabase.co\n", localTarget(status))).toThrow(/another project/);
  });
});

describe("trial account provisioning", () => {
  it("creates confirmed real Auth accounts and grants the explicit UUID roles through owner SQL", async () => {
    const { auth, database } = harness();
    const profiles = await seedAccounts(auth, database, trialPassword);
    expect(profiles.map(({ email, role }) => ({ email, role }))).toEqual(trialAccounts);
    expect(auth.createUser).toHaveBeenCalledTimes(3);
    for (const [attributes] of auth.createUser.mock.calls) {
      expect(attributes).toMatchObject({ password: trialPassword, email_confirm: true, app_metadata: { labpc_development_seed: trialMarker } });
      expect(attributes).not.toHaveProperty("role");
      expect(attributes).not.toHaveProperty("user_metadata");
    }
    expect(database.query).toHaveBeenLastCalledWith(expect.stringContaining("ON CONFLICT (id)"), [JSON.stringify(profiles)]);
    expect(database.query.mock.calls[0][0]).toContain("allowed_email_domains ||");
    expect(database.query.mock.calls.map(([query]) => query).join("\n")).not.toMatch(/DELETE|TRUNCATE|bookings|bypassrls/i);
  });
  it("reruns update only marked accounts without duplicates or deletions", async () => {
    const { auth, database } = harness(trialAccounts.map((_, index) => user(index)));
    await seedAccounts(auth, database, "Different dev password 123!");
    expect(auth.createUser).not.toHaveBeenCalled();
    expect(auth.updateUserById).toHaveBeenCalledTimes(3);
    expect(auth.updateUserById).toHaveBeenCalledWith(user(2).id, expect.objectContaining({ password: "Different dev password 123!" }));
  });
  it("preflights every trial email and refuses to overwrite unmarked accounts before changing anything", async () => {
    const { auth, database } = harness([user(0), user(2, false)]);
    await expect(seedAccounts(auth, database, trialPassword)).rejects.toThrow(/unmarked/);
    expect(auth.createUser).not.toHaveBeenCalled();
    expect(auth.updateUserById).not.toHaveBeenCalled();
    expect(database.query).not.toHaveBeenCalled();
  });
  it("checks later Auth pages for collisions", async () => {
    const { auth, database } = harness();
    auth.listUsers.mockResolvedValueOnce({ data: { users: Array.from({ length: 100 }, (_, index) => ({ ...user(0), email: `other${index}@example.test` })) }, error: null })
      .mockResolvedValueOnce({ data: { users: [user(2, false)] }, error: null });
    await expect(seedAccounts(auth, database, trialPassword)).rejects.toThrow(/unmarked/);
    expect(auth.listUsers).toHaveBeenLastCalledWith({ page: 2, perPage: 100 });
    expect(database.query).not.toHaveBeenCalled();
  });
  it("stops on Auth failure without granting incomplete profiles", async () => {
    const { auth, database } = harness();
    auth.createUser.mockResolvedValueOnce({ data: { user: null }, error: { message: "private provider diagnostic" } });
    await expect(seedAccounts(auth, database, trialPassword)).rejects.toThrow(/did not complete/);
    expect(database.query).toHaveBeenCalledTimes(1);
  });
  it("rejects invalid passwords before calling Auth or SQL", async () => {
    const { auth, database } = harness();
    await expect(seedAccounts(auth, database, "short")).rejects.toThrow(/8–128/);
    expect(auth.listUsers).not.toHaveBeenCalled();
    expect(database.query).not.toHaveBeenCalled();
  });
});
