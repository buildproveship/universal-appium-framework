// Test classification: unit
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Exercises centralized env helpers in src/env.ts using synthetic process.env values; does not spawn WDIO or devices.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildChildEnv,
  readPlatform,
  readRunDir,
  readRunInputs,
} from "../../src/env.js";

function withEnv(
  updates: Record<string, string | undefined>,
  fn: () => void,
): void {
  const prev = { ...process.env };
  for (const [k, v] of Object.entries(updates)) {
    if (v === undefined) Reflect.deleteProperty(process.env, k);
    else process.env[k] = v;
  }
  try {
    fn();
  } finally {
    for (const name of Object.keys(updates)) {
      const previous = prev[name];
      if (previous === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = previous;
    }
  }
}

describe("Given centralized env readers in src/env.ts", () => {
  it("readPlatform returns android or ios only and rejects unknown values", () => {
    withEnv({ BPS_PLATFORM: "android" }, () => {
      assert.equal(readPlatform(), "android");
    });
    withEnv({ BPS_PLATFORM: "ios" }, () => {
      assert.equal(readPlatform(), "ios");
    });
    withEnv({ BPS_PLATFORM: "web" }, () => {
      assert.equal(readPlatform(), undefined);
    });
    withEnv({ BPS_PLATFORM: undefined }, () => {
      assert.equal(readPlatform(), undefined);
    });
  });

  it("readRunDir and readRunInputs read platform-prefixed environment variables", () => {
    withEnv(
      {
        BPS_RUN_DIR: "/tmp/synth-run",
        BPS_ENV: "test",
        IOS_DEVICE_ID: "sim-1",
        IOS_BUILD: "apps/demo.app",
        IOS_SHA256: "abc123",
      },
      () => {
        assert.equal(readRunDir(), "/tmp/synth-run");
        assert.deepEqual(readRunInputs("ios"), {
          platform: "ios",
          device: "sim-1",
          app: "apps/demo.app",
          sha256: "abc123",
          environment: "test",
        });
      },
    );
  });

  it("buildChildEnv isolates TMPDIR/TMP/TEMP and BPS variables", () => {
    withEnv({ GITHUB_TOKEN: "synthetic" }, () => {
      assert.equal(
        buildChildEnv("/tmp/run-42", "android").GITHUB_TOKEN,
        undefined,
      );
    });
    const child = buildChildEnv("/tmp/run-42", "android");
    assert.equal(child.TMPDIR, "/tmp/run-42");
    assert.equal(child.TMP, "/tmp/run-42");
    assert.equal(child.TEMP, "/tmp/run-42");
    assert.equal(child.BPS_RUN_DIR, "/tmp/run-42");
    assert.equal(child.BPS_PLATFORM, "android");
  });
});
