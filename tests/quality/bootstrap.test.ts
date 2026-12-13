// Test classification: integration
// Review status: Not Reviewed
// Evidence: synthetic
// Scope: Exercises the Claude bootstrap policy before and after installing dependencies.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("a fresh checkout permits frozen bootstrap while keeping other commands blocked", (t) => {
  const fresh = mkdtempSync(join(tmpdir(), "fresh-"));
  t.after(() => {
    rmSync(fresh, { recursive: true });
  });
  const settings = JSON.parse(
    readFileSync(".claude/settings.json", "utf8"),
  ) as { hooks: { PreToolUse: { hooks: { command: string }[] }[] } };
  const hook = settings.hooks.PreToolUse[0].hooks[0].command;
  function invoke(root: string, command: string) {
    return spawnSync("sh", ["-c", hook], {
      env: { ...process.env, CLAUDE_PROJECT_DIR: root },
      input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
    }).status;
  }
  assert.equal(invoke(fresh, "pnpm install --frozen-lockfile"), 0);
  assert.equal(
    invoke(fresh, "pnpm install --frozen-lockfile && git status"),
    2,
  );
  assert.equal(invoke(process.cwd(), "git status"), 0);
});
