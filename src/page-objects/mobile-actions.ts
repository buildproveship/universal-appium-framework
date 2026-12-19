import { bps_mobile_triage_failure, type ExplorerTarget } from "../explorer.js";
import { DriverFailure, guardedStep, requireTouch } from "../mobile-guard.js";

async function detectSheet(action: Promise<unknown>) {
  try {
    await action;
  } catch (error) {
    if (error instanceof Error && error.name === "unexpected alert open")
      throw new DriverFailure("modal");
    throw error;
  }
}

export function createMobileActions(target: ExplorerTarget) {
  let interaction = 0;

  function diagnose(reason: "modal" | "locator") {
    const patch = bps_mobile_triage_failure({
      target,
      classification: "ui_locator_recoverable",
      reason,
      step: interaction,
    });
    return Promise.resolve(process.stderr.write(JSON.stringify(patch) + "\n"));
  }

  async function hierarchy(text: string) {
    await browser.waitUntil(
      async () => (await browser.getPageSource()).includes(text),
      { timeoutMsg: `Missing expected ${target} state` },
    );
    return browser.getPageSource();
  }

  async function tap(label: string) {
    interaction++;
    await guardedStep(async () => {
      const element = await browser.$("~" + label);
      try {
        await element.waitForExist({ timeoutMsg: `${target} locator missing` });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === `${target} locator missing`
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

  async function matchBiometric(match = true) {
    interaction++;
    await guardedStep(async () => {
      if (browser.isAndroid)
        await detectSheet(browser.fingerPrint(match ? 1 : 2));
      else
        await detectSheet(
          browser.execute("mobile: sendBiometricMatch", {
            type: "faceId",
            match,
          }),
        );
    }, diagnose);
  }

  return { hierarchy, tap, matchBiometric, diagnose };
}
