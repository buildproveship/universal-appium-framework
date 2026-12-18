import { DriverFailure, guardedStep, requireTouch } from "../mobile-guard.js";
export async function hierarchy(text: string) {
  await browser.waitUntil(
    async () => (await browser.getPageSource()).includes(text),
    { timeoutMsg: "Missing expected companion state" },
  );
  return browser.getPageSource();
}
export async function tap(label: string) {
  await guardedStep(
    async () => {
      const element = await browser.$("~" + label);
      try {
        await element.waitForExist();
      } catch {
        throw new DriverFailure("locator");
      }
      if (!(await element.isDisplayed())) await element.scrollIntoView();
      const { width, height } = await element.getSize();
      const density = browser.isAndroid
        ? Number(await browser.getDisplayDensity()) / 160
        : 1;
      requireTouch(width, height, density);
      await element.click();
    },
    (reason) => {
      process.stderr.write("Companion diagnostic requested: " + reason + "\n");
      return Promise.resolve();
    },
  );
}
export async function matchBiometric() {
  await guardedStep(
    async () => {
      try {
        if (browser.isAndroid) await browser.fingerPrint(1);
        else
          await browser.execute("mobile: sendBiometricMatch", {
            type: "faceId",
            match: true,
          });
      } catch {
        throw new DriverFailure("modal");
      }
    },
    () =>
      Promise.resolve(
        process.stderr.write("Check synthetic biometric enrollment\n"),
      ),
  );
}
