// Test classification: integration
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Exercises both in-process Appium doubles and local delivery, without real devices.
import { createServer } from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  artifactV1,
  openApiSchemaV1,
  profileV1,
  inboxV1,
  equivalent,
  evaluate,
  type Request,
  type Session,
} from "../../src/performance/index.js";

const android: Request = {
  tenant: randomUUID(),
  project: randomUUID(),
  run: randomUUID(),
  attempt: 1,
  build: "a".repeat(64),
  journeyRevision: randomUUID(),
  step: 1,
  target: { platform: "android", driver: "UiAutomator2", device: "emulator" },
  osVersion: "15",
  deviceClass: "phone",
  evidence: "synthetic",
  launch: "cold",
  marker: "first-interactive",
  refreshHz: 100,
  frozenMs: 700,
};
const ios: Request = {
  ...android,
  target: { platform: "ios", driver: "XCUITest", device: "simulator" },
  frozenMs: 250,
};
const seed = "private@example.invalid";
const mib = 2 ** 20;
const raw = {
  startup: {
    state: "terminated",
    startedMs: 40,
    usableMs: 140,
    marker: "first-interactive",
  },
  frames: { scope: "app", durationsMs: [10, 20, 700, 10] },
  resources: {
    scope: "app",
    cpuMs: 500,
    windowMs: 1000,
    cores: 4,
    ramBytes: 3 * mib,
    settledBytes: [mib, 2 * mib, 3 * mib],
  },
  network: {
    scope: "app",
    sentBytes: 10,
    receivedBytes: 500,
    headers: { authorization: "Bearer " + seed },
    url: "https://" + seed,
    body: seed,
  },
};
function double(p: Request, overrides: Partial<typeof raw> = {}) {
  const calls: string[] = [];
  const session: Session = {
    authorized: { ...p, evidence: "synthetic" },
    read(name) {
      calls.push(name);
      return Promise.resolve(overrides[name] ?? raw[name]);
    },
    stop() {
      calls.push("stop");
      return Promise.resolve();
    },
    release() {
      calls.push("release");
      return Promise.resolve();
    },
  };
  return { session, calls };
}
async function capture(p = android, overrides: Partial<typeof raw> = {}) {
  const { session, calls } = double(p, overrides);
  const result = await profileV1(p, session, new AbortController().signal);
  assert.deepEqual(calls.slice(-2), ["stop", "release"]);
  return result;
}
for (const p of [android, ios]) {
  test(
    p.target.driver + " reports exact units and excludes raw network data",
    async () => {
      const a = await capture(p);
      assert.deepEqual(a.startup, { state: "terminated", latencyMs: 100 });
      assert.deepEqual(a.frames, {
        fps: 4000 / 740,
        slowMs: 10,
        slow: 1,
        frozen: 1,
        jank: 2,
        dropped: 70,
        total: 4,
      });
      assert.deepEqual(a.resources, {
        cpuPercent: 12.5,
        cores: 4,
        ramMiB: 3,
        settledMiB: [1, 2, 3],
        trend: "suspected-growth",
      });
      assert.deepEqual(a.network, { sentBytes: 10, receivedBytes: 500 });
      assert.equal(JSON.stringify(a).includes(seed), false);
      const stable = await capture(p, {
        resources: { ...raw.resources, settledBytes: [mib, 2 * mib, mib] },
      });
      assert.ok(
        "trend" in stable.resources && stable.resources.trend === "noise",
      );
    },
  );
  test(
    p.target.driver +
      " proves lifecycle and marker before assigning launch time",
    async () => {
      const measure = async (
        launch: Request["launch"],
        state: string,
        marker: string = p.marker,
      ) =>
        (
          await capture(
            { ...p, launch },
            { startup: { ...raw.startup, state, marker } },
          )
        ).startup;
      assert.deepEqual(await measure("hot", "background-ready"), {
        state: "background-ready",
        latencyMs: 100,
      });
      assert.deepEqual(
        await measure("warm", "resident-no-ui"),
        p === ios
          ? { unavailable: "unsupported" }
          : { state: "resident-no-ui", latencyMs: 100 },
      );
      assert.deepEqual(await measure("warm", "terminated"), {
        unavailable: "lifecycle-mismatch",
      });
      assert.deepEqual(await measure("cold", "unknown"), {
        unavailable: "unsupported",
      });
      assert.deepEqual(await measure("cold", "terminated", seed), {
        unavailable: "marker-missing",
      });
    },
  );
}
test("permission loss, global counters, disconnect and failed stop preserve partial evidence", async () => {
  const { session, calls } = double(android);
  session.read = (name) => {
    if (name === "network") throw new Error(seed);
    if (name === "resources")
      return Promise.resolve({ ...raw.resources, scope: "device" });
    return Promise.resolve(name === "frames" ? "permission" : raw.startup);
  };
  session.stop = () => {
    throw new Error(seed);
  };
  const a = await profileV1(android, session, new AbortController().signal);
  assert.deepEqual(a.network, { unavailable: "disconnected" });
  assert.deepEqual(a.frames, { unavailable: "permission" });
  assert.deepEqual(a.resources, { unavailable: "invalid" });
  assert.equal(a.cleanup, "failed");
  assert.deepEqual(calls, ["release"]);
  assert.equal(JSON.stringify(a).includes(seed), false);
  assert.equal(evaluate(a, { minFps: 1 }).fps, "unavailable");
  assert.equal(evaluate(a, { latencyMs: 99 }).latencyMs, "fail");
});
test("abort interrupts a pending read, stops and releases", async () => {
  const controller = new AbortController();
  const { session, calls } = double(ios);
  session.read = () =>
    new Promise(() => {
      controller.abort();
    });
  const a = await profileV1(ios, session, controller.signal);
  assert.deepEqual(a.startup, { unavailable: "cancelled" });
  assert.deepEqual(a.network, a.startup);
  assert.deepEqual(calls, ["stop", "release"]);
});
test("invalid driver or profile cannot enter capture", async () => {
  for (const p of [
    ios,
    { ...android, osVersion: seed },
    { ...android, tenant: randomUUID() },
    { ...android, project: randomUUID() },
    { ...android, step: 2 },
    { ...android, evidence: "device" as const },
  ]) {
    const { session, calls } = double(android);
    await assert.rejects(
      profileV1(p, session, new AbortController().signal),
      /^Error: Invalid profiling/,
    );
    assert.deepEqual(calls, ["stop", "release"]);
  }
});
test("strict versioned projection, equivalent dimensions and inclusive budgets", async () => {
  const a = await capture();
  assert.equal(openApiSchemaV1.additionalProperties, false);
  for (const bad of [
    { ...a, version: 2 },
    { ...a, frames: { ...a.frames, jank: 99 } },
    { ...a, profile: { ...a.profile, frozenMs: 1 } },
    { ...a, network: raw.network },
    { ...a, subject: seed },
  ]) {
    assert.equal(artifactV1.safeParse(bad).success, false);
  }
  assert.equal(
    equivalent(
      a,
      await capture({ ...android, build: "b".repeat(64), run: randomUUID() }),
    ),
    true,
  );
  for (const p of [
    ios,
    { ...android, step: 2 },
    { ...android, refreshHz: 60 },
  ]) {
    assert.equal(equivalent(a, await capture(p)), false);
  }
  assert.equal(
    equivalent(a, { ...a, profile: { ...a.profile, evidence: "device" } }),
    false,
  );
  assert.deepEqual(
    evaluate(a, {
      latencyMs: 100,
      minFps: 6,
      jank: 1,
      frozen: 1,
      dropped: 69,
      cpuPercent: 12,
      ramMiB: 3,
      sentBytes: 9,
      receivedBytes: 500,
    }),
    {
      latencyMs: "pass",
      fps: "fail",
      slow: "unconfigured",
      jank: "fail",
      frozen: "pass",
      dropped: "fail",
      cpuPercent: "fail",
      ramMiB: "pass",
      sentBytes: "fail",
      receivedBytes: "pass",
    },
  );
});
test("scoped inbox handles retry, conflict, isolation, deletion and expiry", async (t) => {
  let scope = android;
  const inbox = inboxV1(() => scope);
  const a = await capture();
  assert.equal(inbox.deliver(a), true);
  assert.equal(inbox.deliver(a), false);
  assert.throws(
    () => inbox.deliver({ ...a, cleanup: "failed" }),
    /Conflicting/,
  );
  for (scope of [
    { ...android, tenant: randomUUID() },
    { ...android, project: randomUUID() },
  ]) {
    assert.throws(() => inbox.deliver(a), /Access denied/);
    assert.throws(() => inbox.inspect(android), /Access denied/);
    assert.throws(() => inbox.remove(android), /Access denied/);
  }
  scope = android;
  assert.throws(() => inbox.remove({ ...android, attempt: 0 }));
  assert.deepEqual(inbox.inspect(android), a);
  assert.equal(inbox.remove(android), true);
  assert.equal(inbox.inspect(android), undefined);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  inbox.deliver(a);
  t.mock.timers.tick(3600000);
  assert.equal(inbox.inspect(android), undefined);
});

test("loopback streams reject redirects and never follow external destinations", async (t) => {
  const server = createServer((req, res) => {
    if (req.url === "/network") {
      res.writeHead(302, { location: "https://example.invalid" });
      res.end();
      return;
    }
    const item = Object.entries(raw).find(([key]) => req.url === "/" + key);
    res.end(JSON.stringify(item?.[1]));
  });
  server.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  for (const p of [android, ios]) {
    const { session } = double(p);
    session.read = async (name, signal) => {
      const response = await fetch(
        "http://127.0.0.1:" + String(addr.port) + "/" + name,
        { redirect: "error", signal },
      );
      return response.json();
    };
    const artifact = await profileV1(p, session, new AbortController().signal);
    assert.deepEqual(artifact.network, { unavailable: "disconnected" });
    assert.deepEqual(artifact.startup, { state: "terminated", latencyMs: 100 });
  }
});

test("invalid counters stay unavailable independently and release errors stay private", async () => {
  const { session } = double(ios, {
    startup: { ...raw.startup, usableMs: 1 },
    frames: { ...raw.frames, durationsMs: [] },
    resources: { ...raw.resources, cpuMs: 5000 },
    network: { ...raw.network, scope: "device" },
  });
  session.release = () => Promise.reject(new Error(seed));
  const a = await profileV1(ios, session, new AbortController().signal);
  for (const sample of [a.startup, a.frames, a.resources, a.network])
    assert.deepEqual(sample, { unavailable: "invalid" });
  assert.equal(a.cleanup, "failed");
  assert.equal(JSON.stringify(a).includes(seed), false);
});
test("platform freeze policy, insufficient repeats and clean frames", async () => {
  const options = {
    frames: { scope: "app", durationsMs: [10, 250] },
    resources: { ...raw.resources, settledBytes: [mib] },
  };
  const a = await capture(android, options),
    b = await capture(ios, options);
  assert.ok(
    "frozen" in a.frames && a.frames.frozen === 0 && a.frames.slow === 1,
  );
  assert.ok(
    "frozen" in b.frames && b.frames.frozen === 1 && b.frames.slow === 0,
  );
  assert.ok("trend" in a.resources && a.resources.trend === "insufficient");
  const clean = await capture(ios, {
    frames: { scope: "app", durationsMs: [10, 10] },
  });
  assert.equal(evaluate(clean, { jank: 0 }).jank, "pass");
});

test("cancellation before or during registration skips reads and releases the session", async (t) => {
  for (const alreadyAborted of [true, false]) {
    const controller = new AbortController();
    const { signal } = controller;
    const { session, calls } = double(android);
    if (alreadyAborted) controller.abort();
    else {
      const register = signal.addEventListener.bind(signal);
      t.mock.method(
        signal,
        "addEventListener",
        (...args: Parameters<typeof register>) => {
          controller.abort();
          register(...args);
        },
      );
    }
    const a = await profileV1(android, session, signal);
    assert.deepEqual(calls, ["stop", "release"]);
    assert.deepEqual(a.startup, { unavailable: "cancelled" });
    assert.equal(a.cleanup, "released");
  }
});

test("four independent profiling reads start before awaiting any result", async () => {
  const { session, calls } = double(android);
  const pending = profileV1(android, session, new AbortController().signal);
  assert.deepEqual(calls, ["startup", "frames", "resources", "network"]);
  assert.equal((await pending).cleanup, "released");
});
