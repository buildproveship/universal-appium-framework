import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { privateDir } from "./paths.js";

export function diagnostics(dir: string) {
  const path = join(dir, "diagnostics");
  mkdirSync(path, { recursive: true, mode: 0o700 });
  return privateDir(path);
}

export function privateReporter(directory: string) {
  return {
    outputDir: join(diagnostics(directory), "allure-results"),
    disableWebdriverStepsReporting: true,
    disableWebdriverScreenshotsReporting: true,
  };
}
