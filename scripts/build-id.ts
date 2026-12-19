import { singleArgument } from "../src/env.js";
import { digest } from "../src/profile.js";
async function main() {
  process.stdout.write((await digest(singleArgument())) + "\n");
}
void main().catch(() => {
  process.stderr.write(
    "Usage: build:id <path>. Supply a readable build without symlinks.\n",
  );
  process.exitCode = 1;
});
