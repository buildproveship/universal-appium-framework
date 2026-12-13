import { allureReporter } from "@pamirascent/code-governance/allure";
import { loadEnv } from "@pamirascent/code-governance/dotenv";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import type { Platform } from "./src/journey.js";

export function mobileConfig(platform: Platform): WebdriverIO.Config {
  const {
    BPS_RUN_DIR: dir,
    BPS_DEVICE: device,
    BPS_APP: app,
    BPS_PLATFORM: target,
  } = process.env;
  if (!dir || !app || !device || target !== platform)
    throw new Error("Use the validated test script");
  const android = platform === "android";
  return {
    runner: "local",
    specs: [join(dir, "app-launch.feature")],
    maxInstances: 1,
    logLevel: "silent",
    framework: "cucumber",
    reporters: ["spec", allureReporter(privateReporter(dir))],
    services: [
      [
        "appium",
        {
          command: "appium",
          args: { address: "127.0.0.1" },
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
      require: ["./features/step-definitions/app-launch.steps.ts"],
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
import { privateReporter } from "./src/reporter.js";
