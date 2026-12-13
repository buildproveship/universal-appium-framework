import { parseArgs } from "node:util";
import { loadEnv } from "../wdio.shared.conf.js";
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
const prefix = platform.toUpperCase();
void run(
  {
    platform,
    device: process.env[prefix + "_DEVICE_ID"] ?? "",
    app: process.env[prefix + "_BUILD"] ?? "",
    sha256: process.env[prefix + "_SHA256"] ?? "",
    environment: process.env.BPS_ENV as Profile["environment"],
  },
  controller.signal,
)
  .then((report) => {
    console.log(JSON.stringify(report, null, 2));
    if (report.outcome !== "passed") process.exitCode = 1;
  })
  .catch((error: unknown) => {
    console.error(
      error instanceof Error && !("code" in error)
        ? error.message
        : "Check local build and run directory permissions",
    );
    process.exitCode = 1;
  });
