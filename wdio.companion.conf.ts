import { join } from "node:path";
import { readPlatform, readRunInputs, readRunDir } from "./src/env.js";
import { privateDir, project } from "./src/paths.js";
import { stage, validateProfile } from "./src/profile.js";
const platform = readPlatform();
if (!platform) throw new Error("Select android or ios");
const profile = readRunInputs(platform);
validateProfile(profile);
const directory = privateDir(readRunDir() ?? "");
const android = platform === "android";
if (
  android
    ? !/^emulator-\d+$/u.test(profile.device)
    : !(
        /^[a-f\d-]{36}$/iu.test(profile.device) && process.platform === "darwin"
      )
)
  throw new Error("Simulator or emulator required");
const port = 4739;
export const config: WebdriverIO.Config = {
  runner: "local",
  hostname: "127.0.0.1",
  port,
  path: "/",
  logLevel: "error",
  maxInstances: 1,
  specs: [join(project, "features/companion.feature")],
  framework: "cucumber",
  cucumberOpts: {
    require: [join(project, "features/step-definitions/companion.steps.ts")],
    timeout: 90000,
  },
  services: [
    ["appium", { command: "appium", args: { address: "127.0.0.1", port } }],
  ],
  capabilities: [
    {
      platformName: android ? "Android" : "iOS",
      "appium:automationName": android ? "UiAutomator2" : "XCUITest",
      "appium:deviceName": profile.device,
      "appium:udid": profile.device,
      "appium:app": join(directory, profile.app),
    },
  ],
  async onPrepare() {
    await stage(profile, directory, AbortSignal.timeout(60000));
  },
};
