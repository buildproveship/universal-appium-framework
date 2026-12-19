import { join } from "node:path";
import { loadEnv } from "../wdio.shared.conf.js";
import { readRunInputs, singleArgument } from "../src/env.js";
import { project } from "../src/paths.js";
import { run } from "../src/run.js";

async function main() {
  const platform = singleArgument();
  if (platform !== "android" && platform !== "ios")
    throw new Error("Invalid platform");
  loadEnv({ path: join(project, ".env") });
  const controller = new AbortController();
  function abort() {
    controller.abort();
  }
  process.once("SIGINT", abort);
  process.once("SIGTERM", abort);
  try {
    const report = await run(readRunInputs(platform), controller.signal);
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    if (report.outcome !== "passed") process.exitCode = 1;
  } finally {
    process.off("SIGINT", abort);
    process.off("SIGTERM", abort);
  }
}
void main().catch(() => {
  process.stderr.write(
    "Usage: run <android|ios>. Check local configuration and permissions.\n",
  );
  process.exitCode = 1;
});
