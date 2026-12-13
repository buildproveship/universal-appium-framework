import { Then } from "@wdio/cucumber-framework";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { bindings, type Platform } from "../../src/journey.js";
import appPage, {
  hasNativeViewHierarchy,
} from "../../src/page-objects/app.page.js";

for (const text of bindings[process.env.BPS_PLATFORM as Platform]) {
  Then(text, async () => {
    const available = hasNativeViewHierarchy(await appPage.nativeViewHierarchy);
    const directory = process.env.BPS_RUN_DIR;
    if (!directory) throw new Error("Missing run directory");
    writeFileSync(
      join(directory, "observation"),
      available ? "present" : "empty",
    );
    expect(available).toBe(true);
  });
}
