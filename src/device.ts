import { z } from "zod";
import { spawn, execFile } from "node:child_process";
import { appendFileSync, closeSync, openSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { buildChildEnv } from "./env.js";
import type { Profile } from "./profile.js";
import { project } from "./paths.js";
import { diagnostics } from "./reporter.js";

const command = promisify(execFile);
export class ToolBlocker extends Error {}
const simulators = z.object({
  devices: z.record(
    z.string(),
    z.array(
      z.object({
        udid: z.string(),
        state: z.string(),
        isAvailable: z.boolean().optional(),
      }),
    ),
  ),
});
export function booted(output: string, device: string) {
  try {
    const { devices } = simulators.parse(JSON.parse(output));
    return Object.values(devices)
      .flat()
      .some(
        (item) =>
          item.udid === device &&
          item.state === "Booted" &&
          item.isAvailable !== false,
      );
  } catch {
    throw new ToolBlocker("Check simctl JSON output");
  }
}

export async function doctor(p: Profile, signal: AbortSignal, dir: string) {
  const android = p.platform === "android";
  if (!android && process.platform !== "darwin")
    throw new ToolBlocker("iOS requires Xcode on macOS");
  const driver = android ? "uiautomator2" : "xcuitest";
  const tool = android ? "adb" : "xcrun";
  const log = join(diagnostics(dir), "doctor.log");
  async function probe(
    name: string,
    args: string[],
    timeout: number,
    help: string,
  ) {
    signal.throwIfAborted();
    try {
      const { stdout, stderr } = await command(name, args, {
        timeout,
        env: buildChildEnv(dir, p.platform),
        signal,
        encoding: "utf8",
        cwd: project,
      });
      appendFileSync(log, name + "\n" + stdout + stderr + "\n", {
        mode: 0o600,
      });
      return stdout;
    } catch (error) {
      const reason =
        error instanceof Error && "code" in error
          ? String(error.code)
          : "failed";
      const output =
        error instanceof Error && "stdout" in error && "stderr" in error
          ? String(error.stdout) + String(error.stderr)
          : "";
      appendFileSync(log, String(error) + "\n" + output + "\n", {
        mode: 0o600,
      });
      signal.throwIfAborted();
      if (error instanceof Error && error.name === "AbortError") throw error;
      const hint = [
        "unauthorized",
        "offline",
        "permission denied",
        "not found",
        "ANDROID_HOME",
        "JAVA_HOME",
        "Xcode",
      ].find((value) => output.toLowerCase().includes(value.toLowerCase()));
      throw new ToolBlocker(
        help + " (" + reason + (hint ? ", " + hint : "") + ")",
        { cause: error },
      );
    }
  }
  const help = "Check " + tool + " installation and boot the selected device";
  const output = await probe(
    tool,
    android
      ? ["-s", p.device, "get-state"]
      : ["simctl", "list", "devices", "booted", "-j"],
    15000,
    help,
  );
  if (!(android ? output.trim() === "device" : booted(output, p.device)))
    throw new ToolBlocker(help);
  await probe(
    "appium",
    ["driver", "doctor", driver],
    60000,
    "Install Appium and run appium driver doctor " + driver,
  );
}

export class LaunchFailure extends Error {
  readonly code;
  constructor(error: Error) {
    super("WDIO could not start", { cause: error });
    this.code = "code" in error ? error.code : undefined;
  }
}
export async function launch(
  p: Profile,
  dir: string,
  signal: AbortSignal,
): Promise<number | null> {
  signal.throwIfAborted();

  const group = process.platform !== "win32";
  function start() {
    let fd: number | undefined;
    try {
      fd = openSync(join(diagnostics(dir), "wdio.log"), "wx", 0o600);
      signal.throwIfAborted();
      return spawn("wdio", ["run", "./wdio." + p.platform + ".conf.ts"], {
        cwd: project,
        detached: group,
        stdio: ["ignore", fd, fd],
        env: buildChildEnv(dir, p.platform),
      });
    } catch (error) {
      signal.throwIfAborted();
      throw new LaunchFailure(
        error instanceof Error ? error : new Error("Launch failed"),
      );
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }
  const child = start();
  return new Promise((resolve, reject) => {
    let timer: NodeJS.Timeout | undefined;
    let failure: Error | undefined;
    function stop(force = false) {
      if (!child.pid) return;
      try {
        process.kill(
          group ? -child.pid : child.pid,
          force ? "SIGKILL" : "SIGINT",
        );
      } catch (error) {
        if (!(
          error instanceof Error &&
          "code" in error &&
          error.code === "ESRCH"
        ))
          failure = new Error("Cannot stop WDIO", { cause: error });
      }
    }
    function cancel() {
      stop();
      timer = setTimeout(() => {
        stop(true);
      }, 10000);
    }
    function dispose() {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
    child.once("error", (error) => {
      dispose();
      reject(child.pid ? error : new LaunchFailure(error));
    });
    child.once("close", (code) => {
      dispose();
      if (group && signal.aborted) stop(true);
      if (failure) reject(failure);
      else resolve(code);
    });
    if (signal.aborted) cancel();
    else signal.addEventListener("abort", cancel, { once: true });
  });
}
