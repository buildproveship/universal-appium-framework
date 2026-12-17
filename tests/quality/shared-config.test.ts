// Test classification: unit
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Reads wdio.shared.conf.ts, package.json and the workflow folder to check the repo uses the shared dotenv loader and Allure reporter from @pamirascent/code-governance and keeps no local copy of the code-quality caller or the Semgrep satisfies test; it does not run WebdriverIO.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const root = resolve(__dirname, "../..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

test("the WDIO config loads .env and builds the Allure reporter through @pamirascent/code-governance", () => {
  const source = read("wdio.shared.conf.ts");
  assert.match(source, /from "@pamirascent\/code-governance\/dotenv"/);
  assert.match(source, /from "@pamirascent\/code-governance\/allure"/);
  assert.doesNotMatch(source, /dotenv\/config/);
  assert.doesNotMatch(source, /outputDir/);
});

test("dotenv is not a direct dependency: the shared loader brings it", () => {
  const pkg = JSON.parse(read("package.json")) as {
    devDependencies: Record<string, string>;
  };
  assert.equal(pkg.devDependencies.dotenv, undefined);
});

test("there is no per-repo code-quality workflow caller: Cloud CI runs the offline checks", () => {
  assert.equal(
    existsSync(resolve(root, ".github/workflows/code-quality.yml")),
    false,
  );
});

test("there is no repo-local Semgrep satisfies test: the shared security-scan action covers it (RRDSCRUM-395)", () => {
  assert.equal(
    existsSync(resolve(root, "tests/quality/semgrep-parse.test.ts")),
    false,
  );
});

test("AGENTS.md links the shared defects guide in code-governance and keeps no TODO for it (RRDPLAT-136)", () => {
  const agents = read("AGENTS.md");
  assert.match(
    agents,
    /pamirascent\/code-governance\/blob\/main\/docs\/defects-we-dont-create\.md/,
  );
  assert.doesNotMatch(agents, /TODO\(RRDSCRUM-438\)/);
});

test("docs/decisions.md records that appium and driver bumps are verified on a device only (RRDSCRUM-374)", () => {
  const decisions = read("docs/decisions.md");
  assert.match(
    decisions,
    /## \d+ \w+ 2026: Appium and driver bumps are device-only/,
  );
  assert.match(decisions, /`appium`/);
  assert.match(decisions, /uiautomator2/);
  assert.match(decisions, /xcuitest/);
});

test("the repo uses the buildproveship tool names and carries the synced rules skill (RRDPLAT-136)", () => {
  const pkg = read("package.json");
  const retired = new RegExp(["release", "ready"].join(""), "i");
  assert.doesNotMatch(pkg, retired);
  assert.match(pkg, /"check:guardrails": "buildproveship-guardrails"/);
  assert.match(pkg, /"prepare": "buildproveship-hooks install"/);
  assert.doesNotMatch(read("eslint.config.mjs"), retired);
  assert.equal(
    existsSync(resolve(root, "skills/buildproveship-rules/SKILL.md")),
    true,
  );
  assert.equal(
    existsSync(resolve(root, "skills/buildproveship-code-quality/SKILL.md")),
    true,
  );
  assert.equal(existsSync(resolve(root, ".claude/skills")), false);
  assert.equal(read(".nvmrc").trim(), "24.24.0");
});

test("Cloud CI, shared hooks and public governance registry stay wired", () => {
  assert.match(
    read(".npmrc"),
    /^@pamirascent:registry=https:\/\/registry\.npmjs\.org$/m,
  );
  assert.match(
    read(".claude/settings.json"),
    /node_modules\/\.bin\/bps-no-bypass-hook/,
  );
  assert.ok(!existsSync(resolve(root, ".claude/hooks/no-bypass.js")));
  const ci = read(".github/workflows/pr.yml");
  assert.match(ci, /pull_request:/);
  assert.match(ci, /name: ci \/ ci/);
  assert.match(ci, /bps-arch-guard --base/);
  assert.match(ci, /pnpm run check:offline/);
  assert.equal(
    existsSync(resolve(root, "tests/quality/async-lint.test.ts")),
    false,
  );
  const pkg = JSON.parse(read("package.json")) as {
    scripts: Record<string, string>;
    devDependencies: Record<string, string>;
    "buildproveship-hooks"?: { "pre-commit"?: string[] };
  };
  assert.equal(pkg.scripts["check:arch"], "bps-arch-guard");
  assert.match(
    pkg.devDependencies["@pamirascent/code-governance"] ?? "",
    /\^14\.36\.0/,
  );
  assert.match(
    (pkg["buildproveship-hooks"]?.["pre-commit"] ?? []).join(" "),
    /arch-cli\.js --staged/,
  );
});

test("required CI checks Markdown changes and starts when ready", () => {
  const workflow = read(".github/workflows/pr.yml");
  assert.match(workflow, /ready_for_review/);
  assert.match(workflow, /!github.event.pull_request.draft/);
  assert.doesNotMatch(
    workflow,
    /paths(-ignore)?:|outputs.docs|documentation-only/,
  );
  assert.deepEqual(
    workflow
      .split("\n")
      .filter((line) => line.trim().startsWith("if:"))
      .map((line) => line.trim()),
    [
      "if: github.event_name != 'pull_request' || !github.event.pull_request.draft",
      "if: github.event_name == 'pull_request'",
    ],
  );
  assert.match(
    workflow,
    /actions\/checkout[\s\S]*pnpm install[\s\S]*pnpm run check:offline/,
  );
  const manifest = JSON.parse(read("package.json")) as {
    engines: { node: string };
  };
  assert.equal(manifest.engines.node, "^22.22.1 || >=24.0.0");
});
