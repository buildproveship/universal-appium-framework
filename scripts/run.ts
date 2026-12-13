import { parseArgs } from "node:util";
import { loadEnv } from "../wdio.shared.conf.js";
import { readRunInputs } from "../src/env.js";
import { run } from "../src/run.js";
import type { Profile } from "../src/profile.js";
loadEnv();
const controller = new AbortController();
for (const event of ["SIGINT", "SIGTERM"] as const)
  process.once(event, () => {
    controller.abort();
  });
const platform = parseArgs({ allowPositionals: true })
  .positionals[0] as Profile["platform"];
void run(readRunInputs(platform), controller.signal)
  .then((report) => {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (report.outcome !== "passed") process.exitCode = 1;
  })
  .catch((error: unknown) => {
    const message =
      error instanceof Error && !("code" in error)
        ? error.message
        : "Check local build and run directory permissions";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
