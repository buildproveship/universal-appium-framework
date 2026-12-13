// Test classification: integration
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Real WDIO and Cucumber run against a loopback Appium protocol double without any device.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  copyFileSync,
  existsSync,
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
const port=Number(process.argv[process.argv.indexOf("--port")+1]);
http.createServer(async (request,response)=>{
 let body="";
 for await (const data of request) body+=data;
 let value=null;
 if(request.method==="POST" && request.url==="/session"){
  const capabilities=JSON.parse(body).capabilities.alwaysMatch;
  fs.writeFileSync(path.join(process.env.BPS_RUN_DIR,"requested"),JSON.stringify(capabilities));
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

for (const platform of ["android", "ios"]) {
  test("WDIO session lifecycle and permissions on " + platform, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "wdio-"));
    t.after(() => {
      rmSync(dir, { recursive: true, force: true });
    });
    writeFileSync(join(dir, "appium"), endpoint, { mode: 0o700 });
    copyFileSync(
      "features/app-launch.feature",
      join(dir, "app-launch.feature"),
    );
    const android = platform === "android";
    await promisify(execFile)(
      process.execPath,
      [
        "node_modules/@wdio/cli/bin/wdio.js",
        "run",
        "./wdio." + platform + ".conf.ts",
      ],
      {
        timeout: 45000,
        env: {
          ...process.env,
          PATH: dir + delimiter + (process.env.PATH ?? ""),
          BPS_DEVICE: "synthetic",
          BPS_PLATFORM: platform,
          BPS_APP: join(dir, android ? "test.apk" : "test.app"),
          BPS_RUN_DIR: dir,
          FAIL_CLOSE: android ? "no" : "yes",
        },
      },
    );
    const requested = JSON.parse(
      readFileSync(join(dir, "requested"), "utf8"),
    ) as Record<string, unknown>;
    assert.equal(
      requested["appium:autoGrantPermissions"],
      android ? true : undefined,
    );
    assert.equal(requested["appium:fullReset"], true);
    assert.equal(readFileSync(join(dir, "observation"), "utf8"), "present");
    assert.equal(existsSync(join(dir, "connected")), true);
    assert.equal(existsSync(join(dir, "closed")), android);
  });
}
