// Test classification: unit
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Reads .npmrc and checks dependency lifecycle scripts stay disabled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

test("dependency lifecycle scripts are disabled on install", () => {
  assert.match(
    readFileSync(resolve(__dirname, "../../.npmrc"), "utf8"),
    /^ignore-scripts=true$/m,
  );
});
