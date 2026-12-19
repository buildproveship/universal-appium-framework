import type { Profile } from "./profile.js";
import { privateDir, project, readText } from "./paths.js";
import { diagnostics } from "./reporter.js";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  rmdirSync,
  rmSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { deviceKey, sealRun } from "./manifest.js";
import { homedir } from "node:os";
import { join } from "node:path";
import { doctor, launch, LaunchFailure, ToolBlocker } from "./device.js";
import { expected, scenario, validateJourney } from "./journey.js";
import { stage, validateProfile } from "./profile.js";

const runtime = { doctor, launch, root: join(homedir(), ".bps-mobile") };
export async function run(
  profile: Profile,
  cancel: AbortSignal,
  engine: typeof runtime & { buildRoot?: string } = runtime,
) {
  const id = randomUUID();
  let device = "",
    build = "",
    platform = "",
    environment = "";
  let lock = "";
  const dir = join(engine.root, id);
  const temp = join(dir, "temp");
  let revision = "unavailable",
    featureSha256 = "unavailable",
    created = false,
    temporary = false,
    owned = false;
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(300000)]);
  let outcome = "blocked",
    observed = "not run",
    cleanup = "no session";
  let locked = false,
    started = false;
  let blocker = "Check the mobile profile";
  const record = () => ({
    version: 1,
    id,
    revision,
    featureSha256,
    device,
    platform,
    build,
    environment,
    scenario,
    expected,
    observed,
    outcome,
    cleanup,
    evidence: "Screenshots, device logs and raw output withheld",
  });
  function save() {
    writeFileSync(join(dir, "pending"), JSON.stringify(record(), null, 2), {
      mode: 0o600,
      flag: "wx",
    });
    renameSync(join(dir, "pending"), join(dir, "result.json"));
  }
  try {
    signal.throwIfAborted();
    const p = Object.freeze({ ...profile });
    validateProfile(p);
    device = deviceKey(p.device);
    build = p.sha256;
    platform = p.platform;
    environment = p.environment;
    lock = join(engine.root, device + ".lock");
    signal.throwIfAborted();
    blocker = "Check private run storage and 0700 permissions";
    mkdirSync(engine.root, { recursive: true, mode: 0o700 });
    privateDir(engine.root);
    mkdirSync(dir, { mode: 0o700 });
    privateDir(dir);
    created = true;
    mkdirSync(temp, { mode: 0o700 });
    temporary = true;
    privateDir(temp);
    diagnostics(temp);
    blocker = "Check repository revision";
    revision = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: project,
      encoding: "utf8",
      timeout: 10000,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    blocker = "Check approved smoke feature syntax";
    const source = readText(join(project, "features"), "app-launch.feature");
    featureSha256 = createHash("sha256").update(source).digest("hex");
    save();
    try {
      validateJourney(source);
    } catch (error) {
      if (
        error instanceof Error &&
        /^(android|ios) step 1: |^Select exactly/.test(error.message)
      )
        blocker = error.message;
      throw error;
    }
    writeFileSync(join(temp, "app-launch.feature"), source, {
      flag: "wx",
      mode: 0o600,
    });
    blocker = "Device busy or awaiting safe recovery";
    mkdirSync(lock, { mode: 0o700 });
    locked = true;
    privateDir(lock);
    writeFileSync(join(lock, "owner"), id, { flag: "wx", mode: 0o600 });
    owned = true;
    blocker = "Check local build path, platform and approved SHA-256";
    const key = await stage(p, temp, signal, engine.buildRoot);
    signal.throwIfAborted();
    blocker = "Check device tooling";
    try {
      await engine.doctor(p, signal, temp);
    } catch (error) {
      if (error instanceof ToolBlocker) blocker = error.message;
      throw error;
    }
    signal.throwIfAborted();
    blocker = "Check private run manifest";
    sealRun(temp, p, featureSha256, key);
    signal.throwIfAborted();
    blocker = "Check run report permissions";
    outcome = "running";
    save();
    signal.throwIfAborted();
    started = true;
    cleanup = "unconfirmed";
    const code = await engine.launch(p, temp, signal);
    const observation = join(temp, "observation");
    const value = existsSync(observation) ? readText(temp, "observation") : "";
    observed =
      value === "present"
        ? "native hierarchy present"
        : value === "empty"
          ? "empty hierarchy"
          : existsSync(join(temp, "connected"))
            ? "device or automation error"
            : "installation or session startup failed";
    if (existsSync(join(temp, "closed"))) cleanup = "closed";
    outcome =
      cleanup !== "closed"
        ? "infrastructure"
        : value === "empty"
          ? "assertion"
          : code === 0 && value === "present"
            ? "passed"
            : "infrastructure";
  } catch (error) {
    if (error instanceof LaunchFailure) {
      started = false;
      cleanup = "no session";
      blocker = error.message;
    }
    outcome = started ? "infrastructure" : "blocked";
    observed = started ? "session execution failed" : blocker;
  } finally {
    if (signal.aborted) {
      outcome = cancel.aborted ? "cancelled" : "timeout";
      if (!started) observed = "not run";
    }
    function failed() {
      cleanup = "unconfirmed";
      if (outcome === "passed") outcome = "infrastructure";
    }
    const release = !started || cleanup === "closed";
    if (temporary) {
      try {
        privateDir(temp);
        const logs = join(temp, "diagnostics");
        if (existsSync(logs)) {
          privateDir(logs);
          renameSync(logs, join(dir, "diagnostics"));
        }
        rmSync(temp, { recursive: true, force: true });
      } catch {
        failed();
      }
    }
    if (locked) {
      try {
        if (!owned) rmdirSync(lock);
        else if (readText(privateDir(lock), "owner") !== id) failed();
        else if (release) rmSync(lock, { recursive: true });
      } catch {
        failed();
      }
    }
    if (created) {
      try {
        save();
      } catch {
        if (outcome === "passed") outcome = "infrastructure";
        observed = "Could not persist final result";
      }
    }
  }
  return Object.freeze(record());
}
