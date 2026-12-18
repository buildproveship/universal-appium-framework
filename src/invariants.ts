import { AssertionError } from "node:assert";
import { appendFileSync, constants, openSync, closeSync } from "node:fs";
import { join } from "node:path";
import { readRunDir } from "./env.js";
import { privateDir } from "./paths.js";

export type Rule =
  | "RBAC"
  | "PII_MASKING"
  | "HKD_LEDGER_MATH"
  | "ED25519_SIGNATURE"
  | "IDEMPOTENT_QR_REPLAY"
  | "PROTECTED_ROUTE_GUARD"
  | "DEEP_LINK_ALLOWLIST"
  | "OFFLINE_QUEUE_REPLAY"
  | "OFFLINE_CONFLICT_RETENTION";
export class InvariantFailure extends AssertionError {
  constructor(
    readonly artifact: Readonly<{
      classification: "hard_invariant";
      rule: Rule;
      outcome: "fail_closed";
    }>,
  ) {
    super({ message: "fail_closed " + artifact.rule });
  }
}
// Only trusted deterministic assertions can call this boundary. No recovery port.
export function invariant(rule: Rule, assertion: () => unknown) {
  try {
    if (assertion() === true) return;
  } catch (error) {
    if (error instanceof InvariantFailure) throw error;
  }
  const failure = new InvariantFailure(
    Object.freeze({
      classification: "hard_invariant",
      rule,
      outcome: "fail_closed",
    }),
  );
  const line = JSON.stringify(failure.artifact) + "\n";
  process.stderr.write(line);
  const dir = readRunDir();
  if (dir) {
    const fd = openSync(
      join(privateDir(dir), "failures.ndjson"),
      constants.O_APPEND |
        constants.O_CREAT |
        constants.O_WRONLY |
        constants.O_NOFOLLOW |
        constants.O_NONBLOCK,
      0o600,
    );
    try {
      appendFileSync(fd, line);
    } finally {
      closeSync(fd);
    }
  }
  throw failure;
}

// Compare trusted before/after receipts for a replay of the same synthetic QR.
interface Receipt {
  transactionId: string;
  postedHkdCents: number;
  postingCount: number;
}
export function requireIdempotentReplay(original: Receipt, replayed: Receipt) {
  invariant(
    "IDEMPOTENT_QR_REPLAY",
    () =>
      original.transactionId.length > 0 &&
      original.transactionId === replayed.transactionId &&
      original.postingCount === 1 &&
      replayed.postingCount === 1 &&
      Number.isSafeInteger(original.postedHkdCents) &&
      original.postedHkdCents === replayed.postedHkdCents,
  );
}
