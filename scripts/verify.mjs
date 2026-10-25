// Local/CI acceptance run. Uses a disposable database and loopback fixtures only.
// A configured project needs a separate build after this unconfigured smoke build.
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { finished } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = new URL("../validation-results/", import.meta.url);
const commands = ["typecheck", "lint", "test", "test:database", "test:browser", "test:auth-browser", "build", "test:smoke"];
const report = {
  started_at: new Date().toISOString(),
  node: process.version,
  commit: spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).stdout?.trim() || null,
  scope: "Disposable PostgreSQL, fixture-backed Chromium, and unconfigured production smoke; excludes hosted Supabase and manual accessibility acceptance.",
  status: "running",
  checks: commands.map((command) => ({ command: `npm run ${command}`, status: "not_run" })),
};
await mkdir(output, { recursive: true });
const save = () => writeFile(new URL("summary.json", output), JSON.stringify(report, null, 2) + "\n");
await save();
const env = { ...process.env, CI: "1", NEXT_TELEMETRY_DISABLED: "1", LABPC_AUTH_TEST: "",
  NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "", APP_URL: "" };
// Let npm/Next select development or production per command, regardless of the shell.
delete env.NODE_ENV;

for (const [index, command] of commands.entries()) {
  const check = report.checks[index];
  check.status = "running";
  check.log = `${String(index + 1).padStart(2, "0")}-${command.replaceAll(":", "-")}.log`;
  await save();
  console.log(`\n[${index + 1}/${commands.length}] ${check.command}`);
  const started = Date.now();
  const log = createWriteStream(new URL(check.log, output));
  try {
    const child = spawn("npm", ["run", command], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (data) => { process.stdout.write(data); log.write(data); });
    child.stderr.on("data", (data) => { process.stderr.write(data); log.write(data); });
    const [code, signal] = await once(child, "close");
    check.status = code === 0 ? "passed" : "failed";
    check.exit_code = code;
    if (signal) check.signal = signal;
  } catch (error) {
    check.status = "failed";
    check.error = error.message;
    console.error(error.message);
  } finally {
    log.end();
    await finished(log);
  }
  check.duration_ms = Date.now() - started;
  await save();
  if (check.status !== "passed") {
    report.status = "failed";
    break;
  }
}
if (report.status === "running") report.status = "passed";
report.finished_at = new Date().toISOString();
await save();
console.log(`\nValidation ${report.status}. Evidence: validation-results/summary.json`);
process.exitCode = report.status === "passed" ? 0 : 1;
