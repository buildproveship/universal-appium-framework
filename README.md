# BuildProveShip Appium framework

Run the repository's single account-free `@smoke` journey with WebdriverIO, Cucumber and Appium 3. It checks for a nonempty native hierarchy. No portal, database, login or data lease is required.

## Setup

Use Node 22.22.1 or newer in the 22 series, or Node 24+, and the pinned pnpm version via Corepack. From the repository root:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm run prepare
pnpm run check:offline
```

PR and main CI run the offline gate. It checks types, lint, formatting, governance, setup and synthetic tests. [Setup diagnostics](docs/mobile-setup-check.md) and driver checks do not prove a device run.

## Run an approved build

Use a dedicated OS user and disposable non-production device. **Full reset can uninstall the app and erase its data.** Only use an app and profile you own. Place a regular APK or symlink-free simulator bundle under `apps/`. Copy `.env.example` to `.env`. Set the filename, approved SHA-256 and exact adb serial or simulator UDID. Compare `pnpm run build:id apps/your-app.apk` (or the bundle path) against your trusted build manifest. For bundles the digest recursively hashes UTF-8 filename-ordered JSON tuples of name, directory flag and child digest.

| Target              | Install once                      | Check with device booted       | Execute                 |
| ------------------- | --------------------------------- | ------------------------------ | ----------------------- |
| Android SDK and JDK | `pnpm run appium:drivers:android` | `pnpm run setup:check:android` | `pnpm run test:android` |
| macOS with Xcode    | `pnpm run appium:drivers:ios`     | `pnpm run setup:check:ios`     | `pnpm run test:ios`     |

Ctrl-C cancels. Runs time out after five minutes. Read `~/.bps-mobile/<id>/result.json`. Raw output is withheld. If cleanup is unconfirmed, stop any remaining owned session, reset the disposable target and verify the lock's owner matches the run ID before removing its private temp folder and `~/.bps-mobile/<device hash>.lock`. Never clear an active lock.

## Optional portal

Embed `portal` from `src/portal.ts` in a trusted local client. Supply a credential verifier (expiry in Unix milliseconds) and a current joint case, recipe and data approval check for the exact project and profile. Use version 1 to submit, inspect or cancel by reference. Retry keys are scoped to the subject for this process lifetime. Results stay on disk independently. There is no outbound delivery or credential-bearing journey.
