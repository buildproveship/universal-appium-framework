process.stdout.write(
  "Dependency inventory only. Offline checks cover lint, types and synthetic tests. Driver doctor, emulator and real device execution are unverified by this check.\n",
);
// WDIO loads these plugins by short names at runtime.
import.meta.resolve("@wdio/appium-service");
import.meta.resolve("@wdio/local-runner");
import.meta.resolve("@wdio/allure-reporter");
import.meta.resolve("@wdio/spec-reporter");
