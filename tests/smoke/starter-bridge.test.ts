// Test classification: integration
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Exercises the bps-starter-bridge MCP explorer, loopback WebDriver double and AR-073 invariants without a device.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { once } from "node:events";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import ts from "typescript";
import {
  bps_mobile_triage_failure,
  explorer,
  mobileTools,
} from "../../src/explorer.js";
import { InvariantFailure } from "../../src/invariants.js";
import { DriverFailure, guardedStep } from "../../src/mobile-guard.js";
import { requireProof, type MobileRun } from "../../src/mobile-proof.js";
import {
  REDACTED_PNG_FIXTURE,
  STARTER_BRIDGE_CONTRACT,
  assertOfflineConflictRetained,
  assertOfflineQueueReplay,
  assertProtectedRouteGuarded,
  assertStarterDeepLinkAllowed,
  assertStarterPiiMasked,
  resolveStarterDeepLink,
  type AccessibilityMetadata,
  type StarterBridgeDriver,
} from "../../src/starter-bridge-contract.js";
import { createFixtureStarterDriver } from "../../src/starter-bridge-fixture.js";
import { runStarterBridgeProvePack } from "../../src/starter-bridge.js";

const target = "bps-starter-bridge";
const ids = STARTER_BRIDGE_CONTRACT.testIds;
const redactedPng = REDACTED_PNG_FIXTURE;
const observedTaps = [
  ids.authUnlockButton,
  ids.navQueueButton,
  ids.queueEnqueueButton,
  ids.queueSyncButton,
];

const asString = (value: unknown): string =>
  typeof value === "string" ? value : "";

test("MCP explorer scopes bps-starter-bridge, compiles byte-identical TypeScript and rejects hallucinations", () => {
  assert.deepEqual(
    mobileTools.map((tool) => tool.name),
    [
      "bps_mobile_inspect_tree",
      "bps_mobile_screenshot",
      "bps_mobile_compile_deterministic_spec",
      "bps_mobile_triage_failure",
    ],
  );
  const call = explorer({
    target,
    tree: [
      {
        screen: "launch",
        buttons: [ids.authUnlockButton, ids.navQueueButton],
      },
      {
        screen: "offline_queue",
        buttons: [ids.queueEnqueueButton, ids.queueSyncButton],
      },
    ],
    redactedPng,
  });

  const inspected = call("bps_mobile_inspect_tree", { target }).content[0];
  assert.ok("text" in inspected && inspected.text.includes(ids.navQueueButton));
  assert.deepEqual(call("bps_mobile_screenshot", { target }).content, [
    { type: "image", mimeType: "image/png", data: redactedPng },
  ]);

  const compiled = call("bps_mobile_compile_deterministic_spec", {
    target,
    taps: observedTaps,
  }).content[0];
  assert.ok("text" in compiled);
  assert.equal(
    compiled.text,
    readFileSync("src/page-objects/compiled-starter-bridge.page.ts", "utf8"),
  );

  for (const badTaps of [
    [],
    [ids.queueRetryButton],
    ["invented-locator"],
    ['");eval("")'],
  ]) {
    assert.throws(() =>
      call("bps_mobile_compile_deterministic_spec", { target, taps: badTaps }),
    );
  }
  for (const badInput of [
    { target: "companion-demo" },
    { target: "production" },
    { target: "../starter" },
    { target, path: "../../.env" },
    { target, shell: "whoami" },
    { target, db: "SELECT 1" },
    { target, verdict: "pass" },
  ]) {
    assert.throws(() => call("bps_mobile_inspect_tree", badInput));
  }
  assert.throws(() =>
    explorer({
      target,
      tree: [{ screen: "launch", buttons: ["Simulate passkey"] }],
      redactedPng,
    }),
  );
});

test("bps-starter-bridge prove pack passes deterministically with simulatorExecuted=false", async () => {
  const report = await runStarterBridgeProvePack(createFixtureStarterDriver());
  assert.deepEqual(report, {
    pack: "bps-starter-bridge",
    target: "bps-starter-bridge",
    appId: "com.customerexample.starter",
    evidence: "synthetic",
    simulatorExecuted: false,
    phases: {
      mcpDiscoveryCompiled: true,
      driverVerificationPassed: true,
    },
    stepsCompleted: 8,
    invariantsChecked: [
      "RBAC",
      "DEEP_LINK_ALLOWLIST",
      "PROTECTED_ROUTE_GUARD",
      "PII_MASKING",
      "OFFLINE_QUEUE_REPLAY",
      "OFFLINE_CONFLICT_RETENTION",
    ],
  });
});

test("bps-starter-bridge runs end-to-end over loopback W3C WebDriver HTTP protocol", async (t) => {
  const backing = createFixtureStarterDriver();
  const requests: string[] = [];
  let sessionClosed = false;

  async function handleWebDriver(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const url = req.url ?? "/";
    requests.push(`${req.method ?? "GET"} ${url}`);
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = raw
      ? (JSON.parse(raw) as Record<string, unknown>)
      : ({} as Record<string, unknown>);

    const send = (status: number, value: unknown) => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ value }));
    };

    try {
      if (req.method === "POST" && url === "/session") {
        send(200, { sessionId: "bridge-1", capabilities: body.capabilities });
        return;
      }
      if (req.method === "GET" && url === "/session/bridge-1/source") {
        send(200, await backing.getHierarchy());
        return;
      }
      if (req.method === "GET" && url === "/session/bridge-1/screenshot") {
        send(200, await backing.screenshotPngBase64());
        return;
      }
      if (req.method === "POST" && url === "/session/bridge-1/element") {
        const testId = asString(body.value);
        if (!(await backing.exists(testId))) {
          send(404, { error: "no such element", message: testId });
          return;
        }
        send(200, { "element-6066-11e4-a52e-4f735466cecf": testId });
        return;
      }
      if (req.method === "GET" && url.endsWith("/text")) {
        const testId = url.split("/")[4];
        send(200, await backing.getText(testId));
        return;
      }
      if (req.method === "GET" && url.endsWith("/attribute/accessibility")) {
        const testId = url.split("/")[4];
        send(200, await backing.getAccessibility(testId));
        return;
      }
      if (req.method === "POST" && url.endsWith("/click")) {
        const testId = url.split("/")[4];
        await backing.tap(testId);
        send(200, null);
        return;
      }
      if (req.method === "POST" && url === "/session/bridge-1/url") {
        await backing.openDeepLink(asString(body.url));
        send(200, null);
        return;
      }
      if (req.method === "POST" && url === "/session/bridge-1/execute/sync") {
        const script = asString(body.script);
        const args = Array.isArray(body.args)
          ? (body.args as Record<string, unknown>[])
          : [];
        if (script === "mobile: sendBiometricMatch") {
          await backing.matchBiometric(Boolean(args[0]?.match));
        } else if (script === "bridge: setNetworkMode") {
          await backing.setNetworkMode(
            args[0]?.mode as "offline" | "accept" | "conflict",
          );
        }
        send(200, null);
        return;
      }
      if (req.method === "DELETE" && url === "/session/bridge-1") {
        sessionClosed = true;
        await backing.close();
        send(200, null);
        return;
      }
      send(404, { error: "unknown command", message: url });
    } catch (error) {
      send(500, {
        error: "unknown error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const server = createServer((req, res) => {
    void handleWebDriver(req, res);
  });
  server.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${String(addr.port)}`;

  async function wd<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const response = await fetch(baseUrl + path, {
      method,
      redirect: "error",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = (await response.json()) as { value: T };
    if (!response.ok) throw new Error(JSON.stringify(payload.value));
    return payload.value;
  }

  async function wdVoid(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<void> {
    await wd<null>(method, path, body);
  }

  const session = await wd<{ sessionId: string }>("POST", "/session", {
    capabilities: { alwaysMatch: { platformName: "iOS" } },
  });
  const sid = session.sessionId;

  const httpDriver: StarterBridgeDriver = {
    getHierarchy: () => wd<string>("GET", `/session/${sid}/source`),
    screenshotPngBase64: () => wd<string>("GET", `/session/${sid}/screenshot`),
    async exists(testId: string) {
      try {
        await wd("POST", `/session/${sid}/element`, {
          using: "accessibility id",
          value: testId,
        });
        return true;
      } catch {
        return false;
      }
    },
    getText: (testId: string) =>
      wd<string>("GET", `/session/${sid}/element/${testId}/text`),
    getAccessibility: (testId: string) =>
      wd<AccessibilityMetadata>(
        "GET",
        `/session/${sid}/element/${testId}/attribute/accessibility`,
      ),
    tap: (testId: string) =>
      wdVoid("POST", `/session/${sid}/element/${testId}/click`, {}),
    openDeepLink: (url: string) =>
      wdVoid("POST", `/session/${sid}/url`, { url }),
    matchBiometric: (match: boolean) =>
      wdVoid("POST", `/session/${sid}/execute/sync`, {
        script: "mobile: sendBiometricMatch",
        args: [{ match }],
      }),
    setNetworkMode: (mode) =>
      wdVoid("POST", `/session/${sid}/execute/sync`, {
        script: "bridge: setNetworkMode",
        args: [{ mode }],
      }),
    close: () => wdVoid("DELETE", `/session/${sid}`),
  };

  const report = await runStarterBridgeProvePack(httpDriver);
  assert.equal(report.stepsCompleted, 8);
  assert.equal(sessionClosed, true);
  assert.ok(requests.includes("POST /session"));
  assert.ok(requests.includes("DELETE /session/bridge-1"));
});

test("AR-073 hard invariants fail closed into private 0600 NDJSON with zero recovery", async (t) => {
  const runDir = mkdtempSync(join(tmpdir(), "starter-bridge-ar073-"));
  mkdirSync(runDir, { recursive: true, mode: 0o700 });
  const prevRunDir = process.env.BPS_RUN_DIR;
  process.env.BPS_RUN_DIR = runDir;
  t.after(() => {
    if (prevRunDir === undefined)
      Reflect.deleteProperty(process.env, "BPS_RUN_DIR");
    else process.env.BPS_RUN_DIR = prevRunDir;
    rmSync(runDir, { recursive: true, force: true });
  });

  for (const validUrl of Object.values(STARTER_BRIDGE_CONTRACT.deepLinks).map(
    (d) => d.deepLink,
  )) {
    assert.ok(resolveStarterDeepLink(validUrl));
  }
  assert.equal(
    resolveStarterDeepLink("customerstarter://tickets?next=x"),
    null,
  );

  let recoveryCalls = 0;
  const diagnose = () => {
    recoveryCalls += 1;
    return Promise.resolve(true);
  };

  const failingChecks: [string, () => void][] = [
    [
      "PROTECTED_ROUTE_GUARD",
      () => {
        assertProtectedRouteGuarded({
          unlocked: false,
          guardVisible: true,
          guardAlertVisible: true,
          guardRecoveryVisible: true,
          protectedVisible: true,
        });
      },
    ],
    [
      "DEEP_LINK_ALLOWLIST",
      () => {
        assertStarterDeepLinkAllowed("https://evil.example/tickets", true);
      },
    ],
    [
      "OFFLINE_QUEUE_REPLAY",
      () => {
        assertOfflineQueueReplay({
          phase: "recovered",
          pending: 0,
          accepted: 1,
          postingCount: 2,
          retryVisible: false,
          errorBannerVisible: false,
          recoveredBannerVisible: true,
          expectedAccepted: 1,
        });
      },
    ],
    [
      "OFFLINE_CONFLICT_RETENTION",
      () => {
        assertOfflineConflictRetained({
          conflictCount: 0,
          conflictBannerVisible: true,
          tombstoneRetained: false,
          silentlyMarkedAccepted: true,
        });
      },
    ],
    [
      "PII_MASKING",
      () => {
        assertStarterPiiMasked("Exposed contact alice@example.invalid");
      },
    ],
  ];

  for (const [rule, check] of failingChecks) {
    await assert.rejects(
      guardedStep(() => {
        check();
        return Promise.resolve();
      }, diagnose),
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
  assert.equal(recoveryCalls, 0);

  const ndjsonPath = join(runDir, "failures.ndjson");
  assert.equal(statSync(ndjsonPath).mode & 0o777, 0o600);
  const lines = readFileSync(ndjsonPath, "utf8").trim().split("\n");
  assert.equal(lines.length, failingChecks.length);

  const driverErr = new DriverFailure("locator");
  await assert.rejects(
    guardedStep(
      () => Promise.reject(driverErr),
      (reason) => {
        recoveryCalls += 1;
        const triage = bps_mobile_triage_failure({
          target,
          classification: "ui_locator_recoverable",
          reason,
          step: 1,
        });
        assert.equal(triage.reviewRequired, true);
        return Promise.resolve(true);
      },
    ),
    driverErr,
  );
  assert.equal(recoveryCalls, 1);
});

test("signed proof boundary validates bps-starter-bridge runs and rejects tampering", () => {
  const keys = generateKeyPairSync("ed25519");
  for (const platform of ["android", "ios"] as const) {
    const payload: MobileRun = {
      appId: STARTER_BRIDGE_CONTRACT.appId,
      version: "1.0.0",
      buildDigest: "c".repeat(64),
      commit: "d".repeat(40),
      platform,
      target,
      passed: 8,
      failed: 0,
      rbac: true,
      pii: true,
      ledger: true,
    };
    const bytes = Buffer.from(JSON.stringify(payload));
    const envelope = {
      payload,
      algorithm: "Ed25519",
      keyId: "starter-bridge-ci",
      digestSha256: createHash("sha256").update(bytes).digest("hex"),
      signatureBase64: sign(null, bytes, keys.privateKey).toString("base64"),
    };
    assert.deepEqual(
      requireProof(envelope, keys.publicKey, "starter-bridge-ci", payload),
      payload,
    );
    assert.throws(() =>
      requireProof(
        { ...envelope, payload: { ...payload, rbac: false } },
        keys.publicKey,
        "starter-bridge-ci",
        payload,
      ),
    );
  }
});

test("prove:starter-bridge CLI emits synthetic fail-closed report without claiming simulator execution", () => {
  const res = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/prove-starter-bridge.ts"],
    { encoding: "utf8" },
  );
  assert.equal(res.status, 0);
  const parsed = JSON.parse(res.stdout.trim()) as {
    pack: string;
    simulatorExecuted: boolean;
    evidence: string;
    stepsCompleted: number;
  };
  assert.equal(parsed.pack, "bps-starter-bridge");
  assert.equal(parsed.simulatorExecuted, false);
  assert.equal(parsed.evidence, "synthetic");
  assert.equal(parsed.stepsCompleted, 8);
});

test("src modules contain zero runtime circular imports", () => {
  const srcRoot = resolve(__dirname, "../../src");
  const files = readdirSync(srcRoot, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts"))
    .map((f) => resolve(srcRoot, f));
  const fileSet = new Set(files);
  const graph = new Map<string, string[]>();

  for (const file of files) {
    const sf = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const deps: string[] = [];
    const visit = (node: ts.Node) => {
      if (
        ts.isImportDeclaration(node) &&
        node.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const spec = node.moduleSpecifier.text;
        if (spec.startsWith(".")) {
          const tsPath = resolve(dirname(file), spec.replace(/\.js$/, ".ts"));
          if (fileSet.has(tsPath)) deps.push(tsPath);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    graph.set(file, deps);
  }

  const state = new Map<string, "visiting" | "done">();
  const cycles: string[][] = [];
  const stack: string[] = [];
  const dfs = (node: string) => {
    state.set(node, "visiting");
    stack.push(node);
    for (const dep of graph.get(node) ?? []) {
      const s = state.get(dep);
      if (s === "visiting") cycles.push(stack.slice(stack.indexOf(dep)));
      else if (!s) dfs(dep);
    }
    stack.pop();
    state.set(node, "done");
  };
  for (const file of files) {
    if (!state.has(file)) dfs(file);
  }
  assert.deepEqual(cycles, []);
});
