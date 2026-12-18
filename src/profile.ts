import { z } from "zod";
import { pipeline } from "node:stream/promises";
import { project } from "./paths.js";
import { createHash } from "node:crypto";
import {
  lstatSync,
  constants,
  openSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  createReadStream,
  createWriteStream,
} from "node:fs";
import { join } from "node:path";

const localName = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/)
  .refine((v) => !/prod|live|secret|passw|token|credential|api.?key/i.test(v));
export const profileSchema = z
  .strictObject({
    platform: z.enum(["android", "ios"]),
    device: localName,
    app: localName,
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    environment: z.enum(["test", "qa", "sandbox"]),
  })
  .refine((p) => p.app.endsWith(p.platform === "android" ? ".apk" : ".app"));
export type Profile = Readonly<z.infer<typeof profileSchema>>;
export function validateProfile(p: Profile) {
  if (!profileSchema.safeParse(p).success)
    throw new Error(
      "Invalid non-production device, platform, build, SHA-256 or environment",
    );
}
const chunkSize = 64 * 1024;
function stream(path: string, signal?: AbortSignal) {
  return createReadStream(path, {
    highWaterMark: chunkSize,
    fd: openSync(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    ),
    signal,
  });
}

export async function digest(
  path: string,
  signal?: AbortSignal,
): Promise<string> {
  async function hashEntry(entry: string, nested: boolean): Promise<string> {
    signal?.throwIfAborted();
    const info = lstatSync(entry);
    const hash = createHash("sha256");
    if (info.isFile()) {
      if (nested) hash.update("file\0");
      for await (const chunk of stream(entry, signal))
        hash.update(chunk as Buffer);
    } else {
      if (!info.isDirectory()) throw new Error("Expected regular build files");
      hash.update("directory\0");
      for (const name of names(entry)) {
        const child = join(entry, name);
        hash.update(
          JSON.stringify([
            name,
            lstatSync(child).isDirectory(),
            await hashEntry(child, true),
          ]),
        );
      }
    }
    return hash.digest("hex");
  }
  return hashEntry(path, false);
}

function names(path: string) {
  return readdirSync(path).sort((a, b) =>
    Buffer.compare(Buffer.from(a), Buffer.from(b)),
  );
}

// One cache entry per private run. Include every descendant, even for same-size edits.
export function snapshotKey(path: string, sha256: string) {
  const hash = createHash("sha256").update(sha256);
  function visit(entry: string) {
    const stat = lstatSync(entry, { bigint: true });
    if (!stat.isFile() && !stat.isDirectory())
      throw new Error("Invalid build entry");
    hash.update(
      JSON.stringify([
        entry,
        String(stat.dev),
        String(stat.ino),
        String(stat.size),
        String(stat.ctimeNs),
        String(stat.mtimeNs),
        String(stat.mode),
      ]),
    );
    if (stat.isDirectory())
      for (const name of names(entry)) visit(join(entry, name));
  }
  visit(path);
  return hash.digest("hex");
}

async function copy(source: string, target: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const stat = lstatSync(source);
  if (stat.isDirectory()) {
    mkdirSync(target, { mode: 0o700 });
    for (const name of names(source))
      await copy(join(source, name), join(target, name), signal);
  } else if (stat.isFile()) {
    await pipeline(
      stream(source, signal),
      createWriteStream(target, { flags: "wx", mode: stat.mode & 0o700 }),
      { signal },
    );
  } else throw new Error("Invalid build entry");
}

export async function stage(
  p: Profile,
  temp: string,
  signal: AbortSignal,
  root = join(project, "apps"),
) {
  validateProfile(p);
  const source = join(root, p.app);
  const target = join(realpathSync(temp), p.app);
  if (
    !lstatSync(root).isDirectory() ||
    realpathSync(source) !== join(realpathSync(root), p.app) ||
    !(p.platform === "android"
      ? lstatSync(source).isFile()
      : lstatSync(source).isDirectory())
  )
    throw new Error("Expected a local build");
  await copy(source, target, signal);
  const key = snapshotKey(target, p.sha256);
  if (
    (await digest(target, signal)) !== p.sha256 ||
    snapshotKey(target, p.sha256) !== key
  )
    throw new Error("Build does not match approved SHA-256");
  return key;
}
