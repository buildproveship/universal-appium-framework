import { project, privateDir } from "./src/paths.js";
import { readPlatform, readRunDir } from "./src/env.js";
import { readRun } from "./src/manifest.js";
import { privateReporter } from "./src/reporter.js";
import { allureReporter } from "@pamirascent/code-governance/allure";
import { loadEnv } from "@pamirascent/code-governance/dotenv";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import type { Platform } from "./src/journey.js";

export function mobileConfig(platform: Platform): WebdriverIO.Config {
  const input = readRunDir();
  if (!input || readPlatform() !== platform)
    throw new Error("Use the validated test script");
  const dir = privateDir(input);
  const { device, app, port, path } = readRun(platform, dir);
  const android = platform === "android";
  return {
    runner: "local",
    hostname: "127.0.0.1",
    port,
    path,
    specs: [join(dir, "app-launch.feature")],
    maxInstances: 1,
    logLevel: "warn",
    framework: "cucumber",
    reporters: ["spec", allureReporter(privateReporter(dir))],
    services: [
      [
        "appium",
        {
          command: "appium",
          args: { address: "127.0.0.1", port, basePath: path },
        },
      ],
    ],
    capabilities: [
      {
        platformName: android ? "Android" : "iOS",
        "appium:automationName": android ? "UiAutomator2" : "XCUITest",
        "appium:deviceName": device,
        "appium:udid": device,
        "appium:app": app,
        ...(android ? { "appium:autoGrantPermissions": true } : {}),
        "appium:fullReset": true,
        "appium:newCommandTimeout": 120,
      },
    ],
    waitforTimeout: 10000,
    connectionRetryTimeout: 120000,
    connectionRetryCount: 0,
    cucumberOpts: {
      require: [join(project, "features/step-definitions/app-launch.steps.ts")],
      tags: "@smoke",
      timeout: 60000,
    },
    before() {
      writeFileSync(join(dir, "connected"), "1");
      browser.on("result", ({ command, result }) => {
        if (
          command === "deleteSession" &&
          typeof result === "object" &&
          result !== null &&
          !("error" in result)
        )
          writeFileSync(join(dir, "closed"), "1");
      });
    },
  };
}

export { loadEnv };
