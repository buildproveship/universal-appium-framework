// Test classification: integration
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Host-supplied capture, deterministic authoring and failure boundaries without a device.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { explorer, mobileTools } from "../../src/explorer.js";
import {
  invariant,
  InvariantFailure,
  requireIdempotentReplay,
} from "../../src/invariants.js";
import { guardedStep, DriverFailure } from "../../src/mobile-guard.js";
const target = "companion-demo";
const taps = ["Simulate passkey"];
const tree = [{ screen: "login", buttons: taps }];
const redactedPng =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const call = explorer({ tree, redactedPng });
function text(name: string, args: unknown) {
  const item = call(name, args).content[0];
  assert.ok("text" in item);
  return item.text;
}
const ui = {
  target,
  step: 1,
  reason: "locator",
  classification: "ui_locator_recoverable",
};
const compile = "bps_mobile_compile_deterministic_spec";
const triage = "bps_mobile_triage_failure";
const inspect = "bps_mobile_inspect_tree";
const screenshot = "bps_mobile_screenshot";
test("inventory and scoped capture", () => {
  assert.deepEqual(
    mobileTools.map((t) => t.name),
    [inspect, screenshot, compile, triage],
  );
  assert.equal(text(inspect, { target }), JSON.stringify(tree));
  assert.deepEqual(call(screenshot, { target }).content, [
    { type: "image", mimeType: "image/png", data: redactedPng },
  ]);
  assert.throws(() => call("shell", { target }));
  assert.throws(() => explorer({ tree, redactedPng: "file:///etc/passwd" }));
  assert.throws(() =>
    explorer({
      tree: [{ screen: "login", buttons: ["private"] }],
      redactedPng,
    }),
  );
});
for (const { name, inputSchema } of mobileTools)
  test(name + " rejects resource and verdict injection", () => {
    assert.equal(inputSchema.additionalProperties, false);
    const args =
      name === compile ? { target, taps } : name === triage ? ui : { target };
    for (const extra of [
      { target: "production" },
      { target: "../demo" },
      { path: "../../.env" },
      { shell: "pwd" },
      { db: "SELECT 1" },
      { url: "https://example.invalid" },
      { verdict: "pass" },
    ])
      assert.throws(() => call(name, { ...args, ...extra }));
    assert.throws(() => call(name, {}));
  });
test("fixture compiles byte-identical checked-in TypeScript and rejects invented labels", () => {
  for (let i = 0; i < 2; i++)
    assert.equal(
      text(compile, { target, taps }),
      readFileSync("src/page-objects/compiled.page.ts", "utf8"),
    );
  for (const bad of [
    [],
    ["Radar"],
    ['");eval("")'],
    Array<string>(33).fill(taps[0]),
  ])
    assert.throws(() => call(compile, { target, taps: bad }));
});
for (const reason of ["locator", "modal"] as const)
  test(
    reason + " only proposes a review and keeps original failure",
    async () => {
      const failure = new DriverFailure(reason);
      let calls = 0;
      await assert.rejects(
        guardedStep(
          () => Promise.reject(failure),
          (r) => {
            calls++;
            assert.equal(
              text(triage, { ...ui, reason: r }),
              JSON.stringify({
                step: 1,
                reviewRequired: true,
                operation:
                  reason === "locator"
                    ? "review_accessibility_id"
                    : "review_system_sheet",
              }),
            );
            return Promise.resolve(true);
          },
        ),
        failure,
      );
      assert.equal(calls, 1);
    },
  );
for (const rule of [
  "PII_MASKING",
  "RBAC",
  "HKD_LEDGER_MATH",
  "ED25519_SIGNATURE",
  "IDEMPOTENT_QR_REPLAY",
] as const)
  test(
    rule + " cannot be skipped, retried, reclassified or passed",
    async () => {
      let calls = 0;
      let attempts = 0;
      for (const check of [
        () => false,
        () => undefined,
        () => ({ verdict: "pass" }),
        () => {
          throw new DriverFailure("locator");
        },
      ]) {
        await assert.rejects(
          guardedStep(
            () => {
              attempts++;
              invariant(rule, check);
              return Promise.resolve();
            },
            () => {
              calls++;
              return Promise.resolve(true);
            },
          ),
          (error: unknown) => {
            assert.ok(error instanceof InvariantFailure);
            assert.deepEqual(error.artifact, {
              classification: "hard_invariant",
              rule,
              outcome: "fail_closed",
            });
            assert.ok(Object.isFrozen(error.artifact));
            return true;
          },
        );
      }
      assert.equal(attempts, 4);
      assert.equal(calls, 0);
      assert.throws(() =>
        call(triage, { ...ui, classification: "hard_invariant" }),
      );
      assert.throws(() => call(triage, { ...ui, rule }));
      assert.throws(() => call(triage, { ...ui, reason: rule }));
    },
  );
test("QR replay preserves one posting, identity and amount", () => {
  const first = { transactionId: "demo", postedHkdCents: 100, postingCount: 1 };
  requireIdempotentReplay(first, { ...first });
  for (const change of [
    { postingCount: 2 },
    { transactionId: "other" },
    { postedHkdCents: 200 },
  ])
    assert.throws(() => {
      requireIdempotentReplay(first, { ...first, ...change });
    }, InvariantFailure);
});
