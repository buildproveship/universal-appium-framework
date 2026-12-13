import { spawn, execFile } from "node:child_process";
import { join } from "node:path";
import type { Profile } from "./profile.js";

import { promisify } from "node:util";
const command = promisify(execFile);
export class ToolBlocker extends Error {}
export async function doctor(p: Profile, signal: AbortSignal) {
  const android = p.platform === "android";
  if (!android && process.platform !== "darwin")
    throw new ToolBlocker("iOS requires Xcode on macOS");
  const driver = android ? "uiautomator2" : "xcuitest";
  const tool = android ? "adb" : "xcrun";
  const check = await command(
    tool,
    android
      ? ["-s", p.device, "get-state"]
      : ["simctl", "list", "devices", "booted"],
    { timeout: 15000, encoding: "utf8", signal },
  ).catch(() => undefined);
  if (
    !check ||
    !(android
      ? check.stdout.trim() === "device"
      : check.stdout.includes("(" + p.device + ")"))
  )
    throw new ToolBlocker(
      "Check " + tool + " installation and boot the selected device",
    );
  await command("appium", ["driver", "doctor", driver], {
    signal,
    timeout: 60000,
  }).catch(() => {
    throw new ToolBlocker(
      "Install Appium and run appium driver doctor " + driver,
    );
  });
}

export function launch(
  p: Profile,
  dir: string,
  signal: AbortSignal,
): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const child = spawn("wdio", ["run", "./wdio." + p.platform + ".conf.ts"], {
      detached: true,
      stdio: "ignore",
      env: {
        ...process.env,
        TMPDIR: dir,
        TMP: dir,
        TEMP: dir,
        BPS_RUN_DIR: dir,
        BPS_PLATFORM: p.platform,
        BPS_DEVICE: p.device,
        BPS_APP: join(dir, p.app),
      },
    });
    function stop(force = false) {
      if (!child.pid) return;
      try {
        if (force) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGINT");
      } catch {
        /* Already exited. */
      }
    }
    let timer: NodeJS.Timeout | undefined;
    function cancel() {
      stop();
      timer = setTimeout(() => {
        stop(true);
      }, 10000);
    }
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    child.once("error", reject);
    child.once("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      resolve(code);
    });
  });
}
