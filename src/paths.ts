import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { join, resolve } from "node:path";

export const project = resolve(__dirname, "..");

export function privateDir(path: string) {
  const stat = lstatSync(path);
  if (
    !stat.isDirectory() ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o7777) !== 0o700
  )
    throw new Error("Expected an owned 0700 directory");
  return realpathSync(path);
}

export function readText(dir: string, name: string) {
  const fd = openSync(
    join(dir, name),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    if (!fstatSync(fd).isFile()) throw new Error("Expected a regular file");
    return readFileSync(fd, "utf8");
  } finally {
    closeSync(fd);
  }
}
