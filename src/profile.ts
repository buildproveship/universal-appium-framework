import { createHash } from "node:crypto";
import {
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  cpSync,
} from "node:fs";
import { resolve, join, sep } from "node:path";
import type { Platform } from "./journey.js";

export type Profile = Readonly<{
  platform: Platform;
  device: string;
  app: string;
  sha256: string;
  environment: "test" | "qa" | "sandbox";
}>;

export function validateProfile(p: Profile) {
  if (!["android", "ios"].includes(p.platform))
    throw new Error("Choose android or ios");
  if (
    !["test", "qa", "sandbox"].includes(p.environment) ||
    Object.keys(p).some(
      (k) =>
        !["platform", "device", "app", "sha256", "environment"].includes(k),
    ) ||
    ![p.device, p.app].every(
      (v) =>
        typeof v === "string" &&
        /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(v) &&
        !/prod|live|secret|passw|token|credential|api.?key/i.test(v),
    )
  )
    throw new Error(
      "Use a non-production device ID, local build name and approved test environment only",
    );
  if (!p.app.endsWith(p.platform === "android" ? ".apk" : ".app"))
    throw new Error("Build extension must match platform (.apk or .app)");
  if (typeof p.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(p.sha256))
    throw new Error("Provide the approved build SHA-256");
}

export function digest(path: string): string {
  return hashEntry(path, false);
}

function hashEntry(path: string, nested: boolean): string {
  const info = lstatSync(path);
  const hash = createHash("sha256");
  if (info.isFile()) {
    // Top-level APKs retain standard sha256sum compatibility.
    if (nested) hash.update("file\0");
    return hash.update(readFileSync(path)).digest("hex");
  }
  if (!info.isDirectory())
    throw new Error("Build must contain only regular files and directories");
  hash.update("directory\0");
  for (const name of readdirSync(path).sort((a, b) =>
    Buffer.compare(Buffer.from(a), Buffer.from(b)),
  )) {
    const child = join(path, name);
    hash.update(
      JSON.stringify([
        name,
        lstatSync(child).isDirectory(),
        hashEntry(child, true),
      ]),
    );
  }
  return hash.digest("hex");
}

export function stage(p: Profile, temp: string) {
  validateProfile(p);
  const source = resolve("apps", p.app);
  const target = join(temp, p.app);
  if (
    !realpathSync(source).startsWith(resolve("apps") + sep) ||
    !(p.platform === "android"
      ? lstatSync(source).isFile()
      : lstatSync(source).isDirectory())
  )
    throw new Error("Use a local APK file or simulator bundle under apps");
  if (digest(source) !== p.sha256)
    throw new Error("Build does not match approved SHA-256");
  cpSync(source, target, { recursive: true, errorOnExist: true, force: false });
  if (digest(target) !== p.sha256)
    throw new Error("Build changed during staging");
  return target;
}
