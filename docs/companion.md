# Companion smoke and release proof

## Authoring

Agent #4 (Interactive Browser & Accessibility Explorer) uses Appium MCP on disposable synthetic accounts only. Inspect the view hierarchy and redacted screenshots for both themes on each device. Compare every accessible name and modal to the page object and steps. Compile changes into reviewed deterministic Cucumber steps. The current bindings come from Companion source and await that device validation. Never send raw source, contact data, secrets or device logs to a model.

## Execution

- Linux PR gate runs `pnpm run check` offline. The synthetic proof tests generate ephemeral keys. They cannot authorize a build.
- Android gate runs the compiled journey with UiAutomator2 against a booted test emulator, enrolled fingerprint 1 and the approved APK.
- macOS release gate repeats with Xcode, XCUITest, an iOS Simulator build (.app), enrolled Face ID and prior permission. Exercise real devices separately before store release.

Place the test build under apps. Set BPS_ENV=test, BPS_PLATFORM=android or ios, and the matching ANDROID_ or IOS_ variables DEVICE_ID, BUILD (basename) and SHA256 (framework digest). For Android use an emulator-N serial. For iOS use a simulator UUID. Set the OS appearance, set COMPANION_THEME to the matching light or dark value, then use a fresh private BPS_RUN_DIR for each invocation. Run `pnpm exec wdio run ./wdio.companion.conf.ts` through the test guard for each appearance. The config stages the verified app and starts loopback Appium on 4739. Dispose of the private directory after collecting redacted results. No retry or model runs in the successful path.

For a locator or modal failure the diagnostic callback reports a category and rethrows. Only after failure may Agent #4 propose a locator repair, inspect a permission prompt or triage redacted screenshots and logs. A human reviews that patch before a new run. Assertion failures bypass recovery. Never change security, RBAC, PII, spend or ledger expectations in recovery. Preserve failed evidence.

## Signing boundary

An isolated customer signer must correlate the immutable run report with the approved artifact, device and Git revision. Require both themes, all steps, zero skips and independent invariant evidence before signing. Never derive ledger or RBAC truth from a label. Serialize UTF-8 compact JSON in the field order of the strict payload schema in src/mobile-proof.ts. Sign those bytes with Ed25519 and include their lowercase SHA-256 digest, canonical base64 signature and key ID. Call requireProof with the envelope, pinned public key, approved key ID and independently expected run. It rejects a valid signature for another target or a failed run. The signer and release pipeline are external to this offline suite.

## Explorer host and tier setup

Register the four entries in `mobileTools` with the trusted MCP host. Bind its tools/call handler to `explorer({tree, redactedPng})` from src/explorer.ts for one disposable session. Supply only approved screen groups and button names, plus an independently redacted PNG in base64. The host owns authorization, capture and redaction. Never forward parse errors or device logs. The only target is `companion-demo`. Inspect and screenshot take just the target. Compile adds an ordered array of observed `taps`. Review the returned TypeScript before checking it into src/page-objects/compiled.page.ts. A fixture checks the generated login action byte for byte.

Only an identified UI timeout or unexpected alert can request a diagnostic suggestion. The step number counts page interactions. The result has no execution authority. Hard assertions run synchronously with trusted evidence and emit fail_closed JSON to stderr and private run storage when configured. The signer supplies independent ledger and RBAC results. Feed original and replayed transaction receipts to requireIdempotentReplay separately when exercising QR. The Companion demo does not issue QR receipts.

Set COMPANION_BUILD_RUN to the approved same-repository artifact run ID, plus ANDROID_SHA256 and IOS_SHA256 to the framework digests. Supply companion-android containing Companion.apk and companion-ios containing Companion.zip with executable Companion.app at its root. Prepare biometric enrollment and permissions as above. Stock runners may need extra provisioning. CI uses light and dark appearance in sequence and stops on failure. The iOS artifact contains unsigned exit summaries and any structured invariant failures. Keep signing separate.
