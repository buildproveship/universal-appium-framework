import { createServer } from "node:net";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { validateJourney, type Platform } from "./journey.js";
import { validateProfile, digest, type Profile } from "./profile.js";

export function deviceKey(device: string) {
  return createHash("sha256").update(device.toLowerCase()).digest("hex");
}

export async function sealRun(
  temp: string,
  profile: Profile,
  featureSha256: string,
) {
  // Ask the OS for a free loopback port. The unique base path also protects
  // the handoff window between releasing the port and Appium binding it.
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
  if (!address || typeof address === "string")
    throw new Error("No Appium port available");
  writeFileSync(
    join(temp, "manifest.json"),
    JSON.stringify({ profile, featureSha256, port: address.port }),
    { flag: "wx", mode: 0o600 },
  );
}

// The trust boundary is the dedicated runner OS account. Only consume the
// private snapshot of the current lock owner, never an app path from the CLI.
export function readRun(
  platform: Platform,
  dir: string,
  root = join(homedir(), ".bps-mobile"),
) {
  const id = basename(dirname(dir));
  const invalid = new Error(
    "Run the validated smoke script with an active device lock",
  );
  if (!/^[a-f0-9-]{36}$/.test(id) || dir !== join(root, id, "temp"))
    throw invalid;
  for (const path of [root, dirname(dir), dir]) {
    const info = lstatSync(path);
    if (
      !info.isDirectory() ||
      (info.mode & 0o077) !== 0 ||
      info.uid !== process.getuid?.()
    )
      throw invalid;
  }
  const manifest = join(dir, "manifest.json");
  if (!lstatSync(manifest).isFile()) throw invalid;
  const { profile, featureSha256, port } = JSON.parse(
    readFileSync(manifest, "utf8"),
  ) as { profile: Profile; featureSha256: string; port: number };
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw invalid;
  validateProfile(profile);
  const lock = join(root, deviceKey(profile.device) + ".lock");
  if (
    profile.platform !== platform ||
    readFileSync(join(lock, "owner"), "utf8") !== id
  )
    throw invalid;
  const app = join(dir, profile.app);
  const feature = join(dir, "app-launch.feature");
  if (!lstatSync(feature).isFile() || digest(feature) !== featureSha256)
    throw invalid;
  validateJourney(readFileSync(feature, "utf8"));
  if (
    realpathSync(app) !== join(realpathSync(dir), profile.app) ||
    !(platform === "android"
      ? lstatSync(app).isFile()
      : lstatSync(app).isDirectory()) ||
    digest(app) !== profile.sha256
  )
    throw invalid;
  return { app, device: profile.device, port, path: "/run/" + id };
}
