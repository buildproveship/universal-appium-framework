import { parseArgs } from "node:util";
import type { Platform } from "./journey.js";
import type { Profile } from "./profile.js";

/** Returns the active temporary run directory for WDIO and Cucumber steps. */
export function readRunDir(): string | undefined {
  return process.env.BPS_RUN_DIR;
}

/** Returns the active target platform configured in the environment. */
export function readPlatform(): Platform | undefined {
  const value = process.env.BPS_PLATFORM;
  return value === "android" || value === "ios" ? value : undefined;
}

/** Builds a Profile input object from platform-prefixed environment variables. */
export function readRunInputs(platform: Profile["platform"]): Profile {
  const prefix = platform.toUpperCase();
  return {
    platform,
    device: process.env[prefix + "_DEVICE_ID"] ?? "",
    app: process.env[prefix + "_BUILD"] ?? "",
    sha256: process.env[prefix + "_SHA256"] ?? "",
    environment: process.env.BPS_ENV as Profile["environment"],
  };
}

/** Builds a child process environment scoped to the isolated run directory. */
export function buildChildEnv(
  dir: string,
  platform: Platform,
): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([name]) =>
        /^(?:HOME|PATH|USER|LOGNAME|SHELL|LANG|LC_ALL|TZ|SYSTEMROOT|COMSPEC|PATHEXT|JAVA_HOME|ANDROID_HOME|ANDROID_SDK_ROOT|ANDROID_USER_HOME|ANDROID_AVD_HOME|APPIUM_HOME|DEVELOPER_DIR|XCODE_SELECT_PATH|GRADLE_USER_HOME)$/i.test(
          name,
        ),
      ),
    ),
    TMPDIR: dir,
    TMP: dir,
    TEMP: dir,
    BPS_RUN_DIR: dir,
    BPS_PLATFORM: platform,
  };
}

export function singleArgument() {
  const { positionals } = parseArgs({ allowPositionals: true });
  if (positionals.length !== 1 || !positionals[0])
    throw new Error("Expected one argument");
  return positionals[0];
}

export function companionTheme() {
  const theme = process.env.COMPANION_THEME;
  if (theme !== "light" && theme !== "dark")
    throw new Error("Set COMPANION_THEME to light or dark");
  return theme;
}
