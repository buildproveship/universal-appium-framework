import { compiledJourney } from "../../src/page-objects/compiled.page.js";
import { companionTheme } from "../../src/env.js";
import { Given, When, Then } from "@wdio/cucumber-framework";
import assert from "node:assert/strict";
import {
  hierarchy,
  tap,
  matchBiometric,
} from "../../src/page-objects/companion.page.js";
import { requireBudget, requireMasked } from "../../src/mobile-guard.js";
Given("I enter the demo workspace with the simulated passkey", async () => {
  const mode = companionTheme();
  await hierarchy("Offline demo · " + mode);
  await compiledJourney();
  await hierarchy("Live pulse");
});
When("I follow the new pin from Pulse", async () => {
  await tap("New pin · Review RSVP button placement");
  await hierarchy("390 × 844 · 72h TTL");
});
Then("every preview role masks contact data", async () => {
  for (const role of ["Guest", "Host", "Staff", "Admin"]) {
    await tap(role);
    requireMasked(await hierarchy(role + " · Email"), role);
  }
});
When("I request clarification and resolve the pin", async () => {
  await tap("Request clarification");
  await hierarchy("Clarification requested");
  await tap("Resolve");
  await hierarchy("Resolved");
});
Then(
  "I can approve and hold the verified release with confirmation",
  async () => {
    await tap("Proof");
    await hierarchy("Ed25519 verified");
    await hierarchy("RBAC, PII and ledger passed");
    for (const [action, result] of [
      ["Approve Release Gate", "Gate approved"],
      ["Hold Release", "Release held"],
    ] as const) {
      await tap(action);
      await hierarchy("Confirm ");
      await tap("Confirm");
      await hierarchy(result);
    }
  },
);
Then("Radar requires biometrics before freezing previews", async () => {
  await tap("Radar");
  const source = await hierarchy("Phishing and abuse · Clear");
  requireBudget(/\$\d+\.\d{2} \/ \$\d+/u.exec(source)?.[0] ?? "");
  await hierarchy("Blocked claims · 7");
  const freeze = "Freeze *.bps-preview.app";
  await tap(freeze);
  await tap("Cancel");
  assert.ok(!(await hierarchy(freeze)).includes("Preview frozen"));
  await tap(freeze);
  await tap("Confirm with biometrics");
  await matchBiometric();
  await hierarchy("Preview frozen");
});
