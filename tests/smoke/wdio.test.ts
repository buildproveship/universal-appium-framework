// Test classification: integration
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Real WDIO and Cucumber run against a loopback Appium protocol double without any device.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { digest, type Profile } from "../../src/profile.js";
import { run } from "../../src/run.js";
import { launch } from "../../src/device.js";

import {
  mkdirSync,
  readdirSync,
  statSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { test } from "node:test";

// Only the protocol exercised by the approved native hierarchy step.
const endpoint = `#!/usr/bin/env node
if (process.argv.includes("--version") || process.argv.includes("-v")) {
 console.log("3.8.0");
 process.exit(0);
}
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const base="/run/"+path.basename(path.dirname(process.env.BPS_RUN_DIR));
const port=Number(process.argv[process.argv.indexOf("--port")+1]);
http.createServer(async (request,response)=>{
 let body="";
 for await (const data of request) body+=data;
 let value=null;
 if(request.method==="POST" && request.url===base+"/session"){
  const capabilities=JSON.parse(body).capabilities.alwaysMatch;
  fs.writeFileSync(path.join(process.env.HOME,"requested"),JSON.stringify(capabilities));
  value={sessionId:"synthetic",capabilities};
 }else if(request.url.endsWith("/source")){
  value="<hierarchy/>";
 }else if(request.method==="DELETE" && process.env.FAIL_CLOSE==="yes"){
  response.statusCode=500;
  value={error:"unknown error",message:"synthetic disconnect",stacktrace:""};
 }
 response.setHeader("Content-Type","application/json");
 response.end(JSON.stringify({value}));
}).listen(port,"127.0.0.1",()=>console.log("Appium REST http interface listener started"));
`;

for (const platform of ["android", "ios"] as const) {
  test("WDIO session lifecycle and permissions on " + platform, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "wdio-"));
    t.after(() => {
      rmSync(dir, { recursive: true, force: true });
    });
    writeFileSync(join(dir, "appium"), endpoint, { mode: 0o700 });
    const android = platform === "android";
    const app = randomUUID() + (android ? ".apk" : ".app");
    const path = join("apps", app);
    if (android) writeFileSync(path, "test", { flag: "wx" });
    else mkdirSync(path);
    t.after(() => {
      rmSync(path, { recursive: true, force: true });
    });
    const p: Profile = {
      platform,
      app,
      device: "synthetic",
      environment: "test",
      sha256: await digest(path),
    };
    const previous = process.env;
    process.env = {
      ...previous,
      HOME: dir,
      PATH:
        dir +
        delimiter +
        join(process.cwd(), "node_modules", ".bin") +
        delimiter +
        (previous.PATH ?? ""),
      FAIL_CLOSE: android ? "no" : "yes",
    };
    t.after(() => {
      process.env = previous;
    });
    const result = await run(p, AbortSignal.timeout(45000), {
      root: join(dir, ".bps-mobile"),
      doctor: () => Promise.resolve(),
      launch,
    });
    const logs = join(dir, ".bps-mobile", result.id, "diagnostics");
    assert.equal(statSync(join(logs, "wdio.log")).mode & 0o777, 0o600);
    assert.ok(
      readdirSync(join(logs, "allure-results")).some((name) =>
        name.endsWith("-result.json"),
      ),
    );
    assert.equal(result.observed, "native hierarchy present");
    assert.equal(result.cleanup, android ? "closed" : "unconfirmed");
    assert.equal(result.outcome, android ? "passed" : "infrastructure");
    const requested = JSON.parse(
      readFileSync(join(dir, "requested"), "utf8"),
    ) as Record<string, unknown>;
    assert.equal(
      requested["appium:autoGrantPermissions"],
      android ? true : undefined,
    );
    assert.equal(requested["appium:fullReset"], true);
  });
}
