// Test classification: contract
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: signed run data and immutable safety checks without a device.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { requireProof, type MobileRun } from "../../src/mobile-proof.js";
import {
  guardedStep,
  DriverFailure,
  requireMasked,
  requireBudget,
  requireTouch,
} from "../../src/mobile-guard.js";
const pair = generateKeyPairSync("ed25519");
const run: MobileRun = {
  appId: "app.example.companion",
  version: "1.0.0",
  buildDigest: "a".repeat(64),
  commit: "b".repeat(40),
  platform: "android",
  target: "emulator-5554",
  passed: 5,
  failed: 0,
  rbac: true,
  pii: true,
  ledger: true,
};
function fixture(p: MobileRun) {
  const data = Buffer.from(JSON.stringify(p));
  return {
    payload: p,
    algorithm: "Ed25519",
    keyId: "ci",
    digestSha256: createHash("sha256").update(data).digest("hex"),
    signatureBase64: sign(null, data, pair.privateKey).toString("base64"),
  };
}
for (const platform of ["android", "ios"] as const)
  test("signed " + platform + " fixture", () => {
    const p = {
      ...run,
      platform,
      target: platform === "ios" ? "Simulator" : run.target,
    };
    assert.deepEqual(requireProof(fixture(p), pair.publicKey, "ci", p), p);
  });
test("tampering, key substitution, scope and invalid fields", () => {
  const e = fixture(run);
  for (const invalid of [
    { ...e, payload: { ...run, passed: 7 } },
    { ...e, digestSha256: "f".repeat(64) },
    { ...e, signatureBase64: Buffer.alloc(64).toString("base64") },
    fixture({ ...run, commit: "bad" }),
  ])
    assert.throws(() => requireProof(invalid, pair.publicKey, "ci", run));
  assert.throws(() =>
    requireProof(e, generateKeyPairSync("ed25519").publicKey, "ci", run),
  );
  assert.throws(() =>
    requireProof(e, pair.publicKey, "ci", { ...run, target: "other" }),
  );
});
for (const change of [
  { pii: false },
  { rbac: false },
  { ledger: false },
  { failed: 1 },
  { passed: 0 },
])
  test("signed blocker " + JSON.stringify(change), () => {
    const p = { ...run, ...change };
    assert.throws(() => requireProof(fixture(p), pair.publicKey, "ci", p));
  });
test("recovery cannot heal PII, financial or security failures", async () => {
  let calls = 0;
  const recover = () => {
    calls++;
    return Promise.resolve(true);
  };
  const masked = "Guest · Email and phone masked";
  requireMasked(masked, "Guest");
  requireBudget("$18.40 / $30");
  requireTouch(88, 96, 2);
  assert.throws(() => {
    requireTouch(87, 96, 2);
  });
  for (const check of [
    () => {
      requireMasked(masked + " x@example.invalid", "Guest");
    },
    () => {
      requireMasked(masked + " +1 202 555 0100", "Guest");
    },
    () => {
      requireMasked(masked, "Host");
    },
    () => {
      requireBudget("$31.00 / $30");
    },
    () => {
      requireBudget("$18.40 / $40");
    },
    () => assert.fail("RBAC"),
  ]) {
    await assert.rejects(
      guardedStep(() => {
        check();
        return Promise.resolve();
      }, recover),
      assert.AssertionError,
    );
  }
  await guardedStep(() => Promise.resolve(), recover);
  assert.equal(calls, 0);
  await assert.rejects(
    guardedStep(() => Promise.reject(new DriverFailure("locator")), recover),
    DriverFailure,
  );
  assert.equal(calls, 1);
});
