// Test classification: integration
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Exercises the local runner, private reports and portal with device and approval doubles.
import { getEventListeners } from "node:events";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  statSync,
  symlinkSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { digest, validateProfile, type Profile } from "../../src/profile.js";
import { expected, validateJourney } from "../../src/journey.js";
import { run } from "../../src/run.js";
import { portal } from "../../src/portal.js";
import { booted, doctor, launch, ToolBlocker } from "../../src/device.js";

async function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "mobile-"));

  const app = randomUUID() + ".apk";
  const buildRoot = mkdtempSync(join(tmpdir(), "build-"));
  t.after(() => {
    rmSync(buildRoot, { recursive: true, force: true });
  });
  const path = join(buildRoot, app);
  writeFileSync(path, "synthetic", { flag: "wx" });
  t.after(() => {
    rmSync(path, { force: true });
    rmSync(root, { recursive: true, force: true });
  });
  const p: Profile = {
    app,
    platform: "android",
    sha256: await digest(path),
    device: "emulator-5554",
    environment: "test",
  };
  const controller = new AbortController();
  const engine = {
    root,
    buildRoot,
    doctor: () => Promise.resolve(),
    launch: (_profile: Profile, dir: string, _signal: AbortSignal) => {
      writeFileSync(join(dir, "observation"), "present");
      writeFileSync(join(dir, "closed"), "1");
      return Promise.resolve(0);
    },
  };
  return { p, engine, controller, signal: controller.signal };
}

test("unsafe or mismatched input cannot reach doctor", async (t) => {
  const { p, engine, signal } = await fixture(t);
  for (const change of [
    { platform: "ios" },
    { platform: "other" },
    { device: "prod" },
    { app: "../a.apk" },
    { app: "secret.apk" },
    { environment: "live" },
    { password: "x" },
    { sha256: "" },
  ]) {
    assert.throws(() => {
      validateProfile({ ...p, ...change } as Profile);
    });
  }
  let calls = 0;
  engine.doctor = () => {
    calls++;
    return Promise.resolve();
  };
  const report = await run({ ...p, sha256: "0".repeat(64) }, signal, engine);
  assert.equal(report.outcome, "blocked");
  assert.match(report.observed, /SHA-256/);
  assert.equal(calls, 0);
});

test("the selected smoke must have exactly one approved implementation on both platforms", () => {
  const source = readFileSync("features/app-launch.feature", "utf8");
  validateJourney(source);
  assert.throws(() => {
    validateJourney(source.replace(expected, "untrusted"));
  }, /step 1: unimplemented/);
  assert.throws(() => {
    validateJourney(source, {
      android: [expected],
      ios: [expected, expected],
    });
  }, /ios step 1: ambiguous/);
  assert.throws(() => {
    validateJourney(source.replace("@smoke", "@other"));
  }, /Select exactly/);
});

test("only the recorded observation can pass and private files are removed", async (t) => {
  const { p, engine, signal } = await fixture(t);
  const report = await run(p, signal, engine);
  assert.equal(report.outcome, "passed");
  const dir = join(engine.root, report.id);
  assert.equal(existsSync(join(dir, "temp")), false);
  assert.deepEqual(
    JSON.parse(readFileSync(join(dir, "result.json"), "utf8")),
    report,
  );
  assert.ok(!JSON.stringify(report).includes(p.device));
  const launch = engine.launch;
  engine.launch = (profile, temp, abort) => {
    const code = launch(profile, temp, abort);
    writeFileSync(join(temp, "observation"), "empty");
    return code;
  };
  const failure = await run(p, signal, engine);
  assert.equal(failure.outcome, "assertion");
  assert.match(failure.observed, /empty/);
});

test("doctor blockers release locks, disconnected devices remain quarantined", async (t) => {
  const { p, engine, signal } = await fixture(t);
  const blocked = await run(p, signal, {
    ...engine,
    doctor() {
      throw new ToolBlocker("Check adb");
    },
  });
  assert.equal(blocked.observed, "Check adb");
  engine.launch = (_p, dir) => {
    writeFileSync(join(dir, "connected"), "1");
    writeFileSync(join(dir, "observation"), "private@example.invalid");
    return Promise.resolve(1);
  };
  const result = await run(p, signal, engine);
  assert.equal(result.outcome, "infrastructure");
  assert.equal(result.cleanup, "unconfirmed");
  assert.match(result.observed, /device or automation/);
  assert.match((await run(p, signal, engine)).observed, /busy/);
});

test("concurrent ownership, cancellation and verified recovery", async (t) => {
  const { p, engine, signal, controller } = await fixture(t);
  const active = run(p, signal, engine);
  const other = run(p, new AbortController().signal, engine);
  await Promise.resolve();
  controller.abort();
  assert.equal((await active).outcome, "cancelled");
  assert.equal((await other).outcome, "blocked");
  assert.equal(
    (await run(p, new AbortController().signal, engine)).outcome,
    "passed",
  );
});

test("portal checks access on each operation and binds retries to approved inputs", async (t) => {
  const { p, engine } = await fixture(t);
  let count = 0;
  const client = portal(
    "one",
    (credential) => ({
      subject: credential,
      project: credential === "foreign" ? "two" : "one",
      expiresAt: credential === "expired" ? 0 : Date.now() + 60000,
    }),
    (_id, _p, b) => b.caseRevision === "1",
    (profile, signal) => {
      count++;
      return run(profile, signal, engine);
    },
  );
  const access = { version: 1, credential: "owner" };
  const binding = { caseRevision: "1", recipeRevision: "2", dataRevision: "3" };
  for (const invalid of [
    { ...access, version: 2 },
    { ...access, extra: "untrusted" },
    { ...access, credential: "expired" },
    { ...access, credential: "foreign" },
  ]) {
    assert.throws(() => client.submit(invalid, "retry", p, binding));
    assert.throws(() => client.inspect(invalid, "missing"));
    assert.throws(() => {
      client.cancel(invalid, "missing");
    });
  }
  assert.throws(() =>
    client.submit(access, "retry", p, { ...binding, caseRevision: "0" }),
  );
  assert.equal(count, 0);
  const id = client.submit(access, "retry", p, binding);
  assert.equal(client.submit(access, "retry", p, binding), id);
  assert.throws(() =>
    client.submit(access, "retry", { ...p, device: "another" }, binding),
  );
  assert.equal(count, 1);
  const other = { ...access, credential: "other" };
  assert.throws(() => client.inspect(other, id));
  assert.throws(() => {
    client.cancel(other, id);
  });
  client.cancel(access, id);
  assert.equal((await client.inspect(access, id)).outcome, "cancelled");
});

test("bundle digest orders UTF-8 names independently of the host locale", async (t) => {
  const { engine } = await fixture(t);
  const names = ["\uE000", "\u{10000}"];
  const hash = createHash("sha256").update("directory\0");
  for (const name of names) {
    const path = join(engine.root, name);
    writeFileSync(path, name);
    hash.update(
      JSON.stringify([
        name,
        false,
        createHash("sha256").update("file\0").update(name).digest("hex"),
      ]),
    );
  }
  assert.equal(await digest(engine.root), hash.digest("hex"));
});

test("detached launch handles missing executable and pre-existing cancellation", async (t) => {
  const { p, engine, signal, controller } = await fixture(t);
  const previous = process.env.PATH;
  try {
    process.env.PATH = engine.root;
    await assert.rejects(launch(p, engine.root, signal), { code: "ENOENT" });
    assert.equal(getEventListeners(signal, "abort").length, 0);
    await assert.rejects(launch(p, engine.root, signal), { code: "EEXIST" });
    writeFileSync(join(engine.root, "wdio"), "#!/bin/sh\nexec /bin/sleep 3\n", {
      mode: 0o700,
    });
    controller.abort();
    await assert.rejects(launch(p, engine.root, signal), {
      name: "AbortError",
    });
  } finally {
    process.env.PATH = previous;
  }
});

test("empty files and directories have distinct identities in simulator builds", async (t) => {
  const { engine } = await fixture(t);
  const entry = join(engine.root, "empty");
  writeFileSync(entry, "");
  const file = await digest(entry);
  const bundle = await digest(engine.root);
  rmSync(entry);
  mkdirSync(entry);
  assert.notEqual(file, await digest(entry));
  assert.notEqual(bundle, await digest(engine.root));
});

test("portal bounds active entries and expires completed results and retry keys together", async (t) => {
  const { p, engine, signal } = await fixture(t);
  const report = await run(p, signal, engine);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const client = portal(
    "one",
    (subject) => ({ subject, project: "one", expiresAt: Date.now() + 60000 }),
    () => true,
    () => Promise.resolve(report),
  );
  const access = { version: 1, credential: "owner" };
  const submit = (key: string) =>
    client.submit(access, key, p, {
      caseRevision: "1",
      recipeRevision: "1",
      dataRevision: "1",
    });
  const first = submit("first");
  for (let i = 1; i < 256; i++) submit(String(i));
  assert.throws(() => submit("overflow"), /capacity/);
  assert.equal(submit("first"), first);
  await client.inspect(access, first);
  t.mock.timers.tick(3600000);
  assert.throws(() => client.inspect(access, first), /denied/);
  assert.notEqual(submit("first"), first);
});

test("WDIO requires a private owned snapshot and refuses changed builds or features", async (t) => {
  const { p, engine, signal } = await fixture(t);
  const { readRun, deviceKey } = await import("../../src/manifest.js");
  assert.throws(() => readRun("android", engine.root, engine.root));
  let verified = false;
  const normal = engine.launch;
  engine.launch = (profile, dir, abort) => {
    const read = () => readRun("android", dir, engine.root);
    const streams = t.mock.method(fs, "createReadStream");
    assert.equal(read().device, p.device);
    const manifest = join(dir, "manifest.json");
    const original = readFileSync(manifest, "utf8");
    writeFileSync(
      manifest,
      JSON.stringify({ ...JSON.parse(original), port: 80 }),
    );
    assert.throws(read);
    writeFileSync(manifest, original);
    assert.equal(streams.mock.callCount(), 0);
    assert.throws(() => readRun("ios", dir, engine.root));
    const app = join(dir, p.app);
    writeFileSync(app, "changed");
    assert.throws(read);
    writeFileSync(app, "synthetic");
    const feature = join(dir, "app-launch.feature");
    const source = readFileSync(feature);
    writeFileSync(feature, "changed");
    assert.throws(read);
    writeFileSync(feature, source);
    writeFileSync(
      join(engine.root, deviceKey(p.device) + ".lock", "owner"),
      "other",
    );
    assert.throws(read);
    verified = true;
    return normal(profile, dir, abort);
  };
  const report = await run(p, signal, engine);
  assert.equal(verified, true);
  assert.equal(report.cleanup, "unconfirmed");
  assert.equal(report.outcome, "infrastructure");
  assert.equal(
    readFileSync(
      join(engine.root, deviceKey(p.device) + ".lock", "owner"),
      "utf8",
    ),
    "other",
  );
});

test("abort signals the detached group and releases listeners", async (t) => {
  const { p, engine, controller, signal } = await fixture(t);
  const previous = process.env.PATH;
  process.env.PATH = engine.root;
  t.after(() => {
    process.env.PATH = previous;
  });
  writeFileSync(join(engine.root, "wdio"), "#!/bin/sh\nexec /bin/sleep 60\n", {
    mode: 0o700,
  });
  const kills = t.mock.method(process, "kill");
  const pending = launch(p, engine.root, signal);
  controller.abort();
  await pending;
  const [pid, sig] = kills.mock.calls[0].arguments;
  assert.ok(pid < 0);
  assert.equal(sig, "SIGINT");
  assert.deepEqual(kills.mock.calls.at(-1)?.arguments, [pid, "SIGKILL"]);
  assert.equal(getEventListeners(signal, "abort").length, 0);
});

test("invalid profile and permissive or linked storage fail closed before staging", async (t) => {
  const { p, engine, signal } = await fixture(t);
  const invalid = await run({ ...p, device: "../private" }, signal, engine);
  assert.equal(invalid.outcome, "blocked");
  assert.doesNotMatch(JSON.stringify(invalid), /private/);
  for (const mode of [0o755, 0o500]) {
    chmodSync(engine.root, mode);
    const report = await run(p, signal, engine);
    assert.equal(report.outcome, "blocked");
    assert.match(report.observed, /0700/);
  }
  chmodSync(engine.root, 0o700);
  const link = join(engine.root, "link");
  symlinkSync(engine.root, link);
  assert.equal(
    (await run(p, signal, { ...engine, root: link })).outcome,
    "blocked",
  );
});

test("non-project cwd, canonical parent aliases and final save failure release the device", async (t) => {
  const { p, engine, signal } = await fixture(t);
  const alias = join(engine.root, "alias");
  symlinkSync(engine.root, alias);
  engine.root = join(alias, "root");
  const cwd = process.cwd();
  process.chdir(alias);
  try {
    const normal = engine.launch;
    const first = await run(p, signal, {
      ...engine,
      launch(profile, temp, abort) {
        writeFileSync(join(temp, "..", "pending"), "collision");
        return normal(profile, temp, abort);
      },
    });
    assert.equal(first.outcome, "infrastructure");
    assert.match(first.observed, /persist/);
    assert.equal((await run(p, signal, engine)).outcome, "passed");
  } finally {
    process.chdir(cwd);
  }
});

test("doctor failure keeps private stdout and stderr, missing WDIO releases the lock", async (t) => {
  const { p, engine, signal } = await fixture(t);
  const previous = process.env.PATH;
  t.after(() => {
    process.env.PATH = previous;
  });
  process.env.PATH = engine.root;
  symlinkSync(
    join(
      previous?.split(":").find((path) => existsSync(join(path, "git"))) ??
        "/usr/bin",
      "git",
    ),
    join(engine.root, "git"),
  );
  writeFileSync(join(engine.root, "adb"), "#!/bin/sh\necho device\n", {
    mode: 0o700,
  });
  writeFileSync(
    join(engine.root, "appium"),
    "#!/bin/sh\necho private-detail\necho diagnostic >&2\nexit 2\n",
    { mode: 0o700 },
  );
  const result = await run(p, signal, { ...engine, doctor });
  assert.equal(result.outcome, "blocked");
  assert.doesNotMatch(JSON.stringify(result), /private-detail|diagnostic/);
  const log = join(engine.root, result.id, "diagnostics", "doctor.log");
  assert.match(readFileSync(log, "utf8"), /private-detail\ndiagnostic/);
  assert.equal(statSync(log).mode & 0o777, 0o600);
  const missing = await run(p, signal, { ...engine, launch });
  assert.equal(missing.cleanup, "no session");
  assert.match(missing.observed, /WDIO/);
  assert.equal((await run(p, signal, engine)).outcome, "passed");
});

test("multi-chunk APK digest matches sha256sum and symlinks are rejected", async (t) => {
  const { engine } = await fixture(t);
  const data = Buffer.alloc(131073, 42);
  const path = join(engine.root, "large.apk");
  writeFileSync(path, data);
  const streams = t.mock.method(fs, "createReadStream");
  assert.equal(
    await digest(path),
    createHash("sha256").update(data).digest("hex"),
  );
  assert.equal(streams.mock.callCount(), 1);
  assert.equal(streams.mock.calls[0].result?.readableHighWaterMark, 65536);
  const link = join(engine.root, "link");
  symlinkSync(path, link);
  await assert.rejects(digest(link), /regular/);
});

test("invalid CLI arity, platform and flags produce safe usage without stacks", () => {
  for (const script of ["run", "build-id"]) {
    for (const args of [[], ["--private-value"], ["a", "b"], ["invalid"]]) {
      const result = spawnSync(
        process.execPath,
        ["--import", "tsx", "scripts/" + script + ".ts", ...args],
        { encoding: "utf8" },
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^Usage:/);
      assert.doesNotMatch(result.stderr, /private-value|\n\s+at /);
    }
  }
});

test("simctl requires exact available booted UDID in structured output", () => {
  const item = { state: "Booted", udid: "approved", isAvailable: true };
  for (const variant of [
    item,
    { ...item, state: "Shutdown" },
    { ...item, udid: "other", name: "(approved)" },
    { ...item, isAvailable: false },
  ]) {
    assert.equal(
      booted(JSON.stringify({ devices: { iOS: [variant] } }), "approved"),
      variant === item,
    );
  }
  assert.throws(() => booted("invalid", "approved"), ToolBlocker);
});

test("diagnostic collision preserves evidence without holding a closed device", async (t) => {
  const { p, engine, signal } = await fixture(t);
  const report = await run(p, signal, {
    ...engine,
    launch(profile, temp, abort) {
      writeFileSync(join(temp, "..", "diagnostics"), "collision");
      writeFileSync(join(temp, "diagnostics", "proof"), "saved");
      return engine.launch(profile, temp, abort);
    },
  });
  assert.equal(report.outcome, "infrastructure");
  assert.equal(
    readFileSync(
      join(engine.root, report.id, "temp", "diagnostics", "proof"),
      "utf8",
    ),
    "saved",
  );
  assert.equal((await run(p, signal, engine)).outcome, "passed");
});
