import { createFixtureStarterDriver } from "../src/starter-bridge-fixture.js";
import { runStarterBridgeProvePack } from "../src/starter-bridge.js";

async function main() {
  const driver = createFixtureStarterDriver();
  const report = await runStarterBridgeProvePack(driver);
  process.stdout.write(JSON.stringify(report) + "\n");
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(message + "\n");
  process.exitCode = 1;
});
