import { Then } from "@wdio/cucumber-framework";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readPlatform, readRunDir } from "../../src/env.js";
import { bindings } from "../../src/journey.js";
import appPage, {
  hasNativeViewHierarchy,
} from "../../src/page-objects/app.page.js";

const platform = readPlatform();
if (!platform) throw new Error("Missing or invalid BPS_PLATFORM");

for (const text of bindings[platform]) {
  Then(text, async () => {
    const available = hasNativeViewHierarchy(await appPage.nativeViewHierarchy);
    const directory = readRunDir();
    if (!directory) throw new Error("Missing run directory");
    writeFileSync(
      join(directory, "observation"),
      available ? "present" : "empty",
    );
    expect(available).toBe(true);
  });
}
