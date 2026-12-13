// Raw reporter files stay in the disposable private run directory.
export function privateReporter(directory: string) {
  return {
    outputDir: directory,
    disableWebdriverStepsReporting: true,
    disableWebdriverScreenshotsReporting: true,
  };
}
