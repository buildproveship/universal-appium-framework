// Test classification: contract
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Parsed workflow action references, triggers and cost ceilings without GitHub runners.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";
const directory = ".github/workflows/";
const workflow = z.object({
  on: z.unknown(),
  jobs: z.record(
    z.string(),
    z.object({
      "timeout-minutes": z.int().positive(),
      "runs-on": z.union([z.string(), z.array(z.string()).min(1)]),
    }),
  ),
  concurrency: z
    .object({ group: z.string(), "cancel-in-progress": z.literal(true) })
    .optional(),
});
function validate(source: string, limit: number) {
  const data: unknown = parse(source);
  const parsed = workflow.parse(data);
  for (const job of Object.values(parsed.jobs))
    assert.ok(job["timeout-minutes"] <= limit);
  let count = 0;
  JSON.stringify(data, (key, value: unknown) => {
    if (key === "uses") {
      assert.equal(typeof value, "string");
      assert.match(String(value), /^[\w./-]+@[a-f0-9]{40}$/u);
      count++;
    }
    return value;
  });
  assert.ok(count > 0);
  assert.equal(
    source
      .split("\n")
      .filter((l) =>
        /^\s*(?:- )?uses: [\w./-]+@[a-f0-9]{40} # v\d+\.\d+\.\d+\s*$/u.test(l),
      ).length,
    count,
  );
  return parsed;
}
const read = (file: string) => readFileSync(directory + file, "utf8");
for (const file of readdirSync(directory).filter((f) => /\.ya?ml$/u.test(f)))
  test("AR-050 " + file, () => {
    const ios = file === "ios.yml";
    const android = file === "android.yml";
    const config = validate(read(file), ios ? 35 : android ? 25 : 15);
    const pr = file === "pr.yml";
    for (const job of Object.values(config.jobs))
      assert.deepEqual(
        job["runs-on"],
        ios
          ? "macos-15"
          : pr
            ? ["self-hosted", "linux", "ARM64", "bps-ci-arm64"]
            : "ubuntu-24.04",
      );
    if (ios || android) assert.ok(config.concurrency);
    if (ios) {
      assert.equal(config.concurrency?.group, "ios-release-proof");
      assert.deepEqual(config.on, {
        schedule: [{ cron: "23 3 * * *" }],
        push: { tags: ["release-proof-*"] },
      });
    }
    if (android)
      assert.deepEqual(config.on, { pull_request: { branches: ["main"] } });
  });
test("tiers exist and reject floating tags, missing versions and excessive minutes", () => {
  for (const file of ["android.yml", "ios.yml", "pr.yml"])
    assert.match(read(file), /pnpm install/u);
  const source = read("pr.yml");
  assert.match(source, /gitleaks git/u);
  assert.match(source, /pnpm run prove:starter-bridge/u);
  assert.match(source, /branches: \["\*\*"\]/u);
  for (const replacement of ["@main", "@v4", "@v3", "@abc"])
    assert.throws(() =>
      validate(source.replace(/@[a-f0-9]{40}/u, replacement), 15),
    );
  assert.throws(() => validate(source.replace(/# v[\d.]+/u, ""), 15));
  assert.throws(() =>
    validate(source.replace("minutes: 15", "minutes: 16"), 15),
  );
});
