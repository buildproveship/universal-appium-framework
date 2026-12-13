import {
  AstBuilder,
  Parser,
  GherkinClassicTokenMatcher,
  compile,
} from "@cucumber/gherkin";
import { IdGenerator } from "@cucumber/messages";

export const scenario = "The initial app screen is available";
export const expected =
  "the initial app screen should expose a native view hierarchy";
export type Platform = "android" | "ios";
export const bindings: Record<Platform, readonly string[]> = {
  android: [expected],
  ios: [expected],
};

export function validateJourney(source: string, registry = bindings) {
  const next = IdGenerator.incrementing();
  const parser = new Parser(
    new AstBuilder(next),
    new GherkinClassicTokenMatcher(),
  );
  const cases = compile(parser.parse(source), "app-launch.feature", next);
  const selected = cases.filter((c) => c.tags.some((t) => t.name === "@smoke"));
  const [journey] = selected;
  if (
    selected.length !== 1 ||
    journey.name !== scenario ||
    journey.steps.length !== 1
  )
    throw new Error("Select exactly the approved single-step @smoke scenario");
  for (const [index, step] of journey.steps.entries()) {
    for (const platform of ["android", "ios"] as const) {
      const count = registry[platform].filter(
        (text) => text === step.text,
      ).length;
      if (count !== 1 || step.argument || step.text !== expected)
        throw new Error(
          platform +
            " step " +
            String(index + 1) +
            ": " +
            (count > 1 ? "ambiguous" : "unimplemented or unapproved"),
        );
    }
  }
}
