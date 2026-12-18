import { bps_mobile_triage_failure } from "../explorer.js";
import { DriverFailure, guardedStep, requireTouch } from "../mobile-guard.js";
export async function hierarchy(text: string) {
  await browser.waitUntil(
    async () => (await browser.getPageSource()).includes(text),
    { timeoutMsg: "Missing expected companion state" },
  );
  return browser.getPageSource();
}
export async function tap(label: string) {
  interaction++;
  await guardedStep(async () => {
    const element = await browser.$("~" + label);
    try {
      await element.waitForExist({ timeoutMsg: "Companion locator missing" });
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Companion locator missing"
      )
        throw new DriverFailure("locator");
      throw error;
    }
    if (!(await element.isDisplayed())) await element.scrollIntoView();
    const { width, height } = await element.getSize();
    const density = browser.isAndroid
      ? Number(await browser.getDisplayDensity()) / 160
      : 1;
    requireTouch(width, height, density);
    await detectSheet(element.click());
  }, diagnose);
}
export async function matchBiometric() {
  interaction++;
  await guardedStep(async () => {
    if (browser.isAndroid) await detectSheet(browser.fingerPrint(1));
    else
      await detectSheet(
        browser.execute("mobile: sendBiometricMatch", {
          type: "faceId",
          match: true,
        }),
      );
  }, diagnose);
}
function diagnose(reason: "modal" | "locator") {
  const patch = bps_mobile_triage_failure({
    target: "companion-demo",
    classification: "ui_locator_recoverable",
    reason,
    step: interaction,
  });
  return Promise.resolve(process.stderr.write(JSON.stringify(patch) + "\n"));
}
let interaction = 0;

async function detectSheet(action: Promise<unknown>) {
  try {
    await action;
  } catch (error) {
    if (error instanceof Error && error.name === "unexpected alert open")
      throw new DriverFailure("modal");
    throw error;
  }
}
