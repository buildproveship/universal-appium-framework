// Test classification: unit
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Replays synthetic device samples and verifies Studio JSON without a device.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  collectProfileV1,
  performanceStudioJsonV1,
  type Request,
  type Samples,
} from "../../src/performance/index.js";

const id = "00000000-0000-4000-8000-000000000001";
const samples: Samples = {
  startup: {
    state: "terminated",
    startedMs: 5,
    usableMs: 125,
    marker: "journey-ready",
  },
  frames: { scope: "app", durationsMs: [10, 20, 270] },
  resources: {
    scope: "app",
    cpuMs: 500,
    windowMs: 1000,
    cores: 2,
    ramBytes: 1048576,
    settledBytes: [],
  },
  network: { scope: "app", sentBytes: 0, receivedBytes: 512 },
};
for (const target of [
  { platform: "ios", driver: "XCUITest", device: "simulator" },
  { platform: "android", driver: "UiAutomator2", device: "emulator" },
] as const) {
  const profile: Request = {
    target,
    tenant: id,
    project: id,
    run: id,
    journeyRevision: id,
    attempt: 1,
    step: 1,
    build: "a".repeat(64),
    osVersion: "15",
    deviceClass: "phone",
    evidence: "synthetic",
    launch: "cold",
    marker: "journey-ready",
    refreshHz: 100,
    frozenMs: 250,
  };
  test(target.platform + " emits stable, validated Studio metrics", () => {
    const a = collectProfileV1(profile, samples, "released");
    assert.deepEqual(a.startup, { latencyMs: 120, state: "terminated" });
    assert.deepEqual(a.frames, {
      fps: 10,
      slowMs: 10,
      slow: 1,
      frozen: 1,
      jank: 2,
      dropped: 27,
      total: 3,
    });
    assert.deepEqual(a.resources, {
      cpuPercent: 25,
      cores: 2,
      ramMiB: 1,
      settledMiB: [],
      trend: "insufficient",
    });
    assert.deepEqual(a.network, { sentBytes: 0, receivedBytes: 512 });
    const { network, ...rest } = a;
    const json = performanceStudioJsonV1(a);
    assert.deepEqual(JSON.parse(json), a);
    assert.equal(
      performanceStudioJsonV1({
        network: { receivedBytes: 512, sentBytes: 0 },
        ...rest,
      }),
      json,
    );
    const unsafe = { ...a, body: "private" };
    assert.throws(
      () => performanceStudioJsonV1(unsafe),
      /Invalid profiling data/,
    );
  });
  test(
    target.platform + " preserves failed cleanup and unavailable counters",
    () => {
      const a = collectProfileV1(
        profile,
        {
          ...samples,
          network: "permission",
          frames: { scope: "app", durationsMs: [-1] },
        },
        "failed",
      );
      assert.deepEqual(a.network, { unavailable: "permission" });
      assert.deepEqual(a.frames, { unavailable: "invalid" });
      assert.equal(a.cleanup, "failed");
    },
  );
}
