import { createHash, verify, type KeyObject } from "node:crypto";
import { z } from "zod";
const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const payload = z.strictObject({
  appId: z.string().regex(/^[a-zA-Z][\w-]*(?:\.[a-zA-Z][\w-]*)+$/u),
  version: z.string().regex(/^\d+\.\d+\.\d+$/u),
  buildDigest: hash,
  commit: z.string().regex(/^[a-f0-9]{40}$/u),
  platform: z.enum(["android", "ios"]),
  target: z.string().trim().min(1).max(128),
  passed: z.int().positive(),
  failed: z.int().nonnegative(),
  rbac: z.boolean(),
  pii: z.boolean(),
  ledger: z.boolean(),
});
const envelope = z.strictObject({
  payload,
  algorithm: z.literal("Ed25519"),
  keyId: z.string().min(1),
  digestSha256: hash,
  signatureBase64: z.base64().length(88),
});
export type MobileRun = z.infer<typeof payload>;
export function requireProof(
  input: unknown,
  key: KeyObject,
  keyId: string,
  expected: MobileRun,
) {
  const e = envelope.parse(input);
  const bytes = Buffer.from(JSON.stringify(e.payload));
  const signature = Buffer.from(e.signatureBase64, "base64");
  if (
    key.type !== "public" ||
    key.asymmetricKeyType !== "ed25519" ||
    e.keyId !== keyId ||
    signature.toString("base64") !== e.signatureBase64 ||
    createHash("sha256").update(bytes).digest("hex") !== e.digestSha256 ||
    !verify(null, bytes, key, signature)
  )
    throw new Error("Untrusted release proof");
  const p = e.payload;
  if (
    JSON.stringify(payload.parse(expected)) !== bytes.toString() ||
    p.failed !== 0 ||
    !p.rbac ||
    !p.pii ||
    !p.ledger
  )
    throw new Error("Release blocked");
  return p;
}
