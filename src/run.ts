import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { deviceKey, sealRun } from "./manifest.js";
import { homedir } from "node:os";
import { join } from "node:path";
import { doctor, launch, ToolBlocker } from "./device.js";
import { expected, scenario, validateJourney } from "./journey.js";
import { stage, validateProfile, type Profile } from "./profile.js";

const runtime = { doctor, launch, root: join(homedir(), ".bps-mobile") };
export async function run(
  profile: Profile,
  cancel: AbortSignal,
  engine = runtime,
) {
  const p = Object.freeze({ ...profile });
  validateProfile(p);
  const id = randomUUID();
  const device = deviceKey(p.device);
  const lock = join(engine.root, device + ".lock");
  const dir = join(engine.root, id);
  const temp = join(dir, "temp");
  const source = readFileSync("features/app-launch.feature", "utf8");
  mkdirSync(engine.root, { recursive: true, mode: 0o700 });
  mkdirSync(dir, { mode: 0o700 });
  mkdirSync(temp, { mode: 0o700 });
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(300000)]);
  let outcome = "blocked",
    observed = "not run",
    cleanup = "no session";
  let locked = false,
    started = false;
  let blocker = "Check approved smoke feature syntax";

  const revision = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const record = () => ({
    version: 1,
    id,
    revision,
    featureSha256: createHash("sha256").update(source).digest("hex"),
    device,
    platform: p.platform,
    build: p.sha256,
    environment: p.environment,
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
    });
    renameSync(join(dir, "pending"), join(dir, "result.json"));
  }
  try {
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
    writeFileSync(join(temp, "app-launch.feature"), source);
    blocker = "Check local build path, platform and approved SHA-256";
    stage(p, temp);
    signal.throwIfAborted();
    blocker = "Device busy or awaiting safe recovery";
    mkdirSync(lock);
    locked = true;
    writeFileSync(join(lock, "owner"), id);
    blocker = "Check device tooling";
    try {
      await engine.doctor(p, signal);
    } catch (error) {
      if (error instanceof ToolBlocker) blocker = error.message;
      throw error;
    }
    signal.throwIfAborted();
    await sealRun(temp, p, record().featureSha256);
    signal.throwIfAborted();
    started = true;
    cleanup = "unconfirmed";
    outcome = "running";
    save();
    const code = await engine.launch(p, temp, signal);
    const observation = join(temp, "observation");
    const value = existsSync(observation)
      ? readFileSync(observation, "utf8")
      : "";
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
  } catch {
    outcome = started ? "infrastructure" : "blocked";
    observed = started ? "session execution failed" : blocker;
  } finally {
    if (signal.aborted) {
      outcome = cancel.aborted ? "cancelled" : "timeout";
      if (!started) observed = "not run";
    }
    try {
      rmSync(temp, { recursive: true, force: true });
      if (locked && readFileSync(join(lock, "owner"), "utf8") !== id) {
        cleanup = "unconfirmed";
        if (outcome === "passed") outcome = "infrastructure";
      }
    } catch {
      cleanup = "unconfirmed";
      if (outcome === "passed") outcome = "infrastructure";
    }
    save();
    if (locked && cleanup !== "unconfirmed") rmSync(lock, { recursive: true });
  }
  return Object.freeze(record());
}
