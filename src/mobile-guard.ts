import { invariant } from "./invariants.js";
import assert from "node:assert/strict";
export function requireMasked(source: string, role: string) {
  invariant("PII_MASKING", () => {
    assert.ok(
      source.includes(role + " · Email and phone masked"),
      "Missing masking status",
    );
    assert.ok(
      !/[^\s"<>@]+@[^\s"<>@]+\.[a-z]+|\+?\d[\d ().-]{8,}\d/iu.test(source),
      "Exposed contact",
    );
    return true;
  });
}
export function requireBudget(value: string) {
  invariant("HKD_LEDGER_MATH", () => {
    const cents = /^\$(\d+)\.(\d{2}) \/ \$30$/u.exec(value);
    assert.ok(cents, "Missing spend cap");
    const amount = Number(cents[1]) * 100 + Number(cents[2]);
    assert.ok(amount >= 1840 && amount < 1940, "Unexpected spend");
    return true;
  });
}
export function requireTouch(width: number, height: number, density: number) {
  assert.ok(
    density > 0 &&
      Number.isFinite(density) &&
      Math.min(width, height) / density >= 44,
    "Undersized target",
  );
}
export class DriverFailure extends Error {
  constructor(readonly reason: "locator" | "modal" | "diagnostics") {
    super(reason);
  }
}
// Recovery only gets a failure classification. A new reviewed run is required.
export async function guardedStep(
  run: () => Promise<void>,
  diagnose: (reason: "modal" | "locator") => Promise<unknown>,
) {
  try {
    await run();
  } catch (error) {
    if (error instanceof DriverFailure && error.reason !== "diagnostics")
      await diagnose(error.reason);
    throw error;
  }
}
