# Starter template bridge

`bps-starter-bridge` pairs `customer-expo-starter` with Agent 4 MCP discovery and deterministic Appium verification (`AR-073`).

## Two-phase loop

1. **Discovery and compilation (`src/explorer.ts`)**: `bps_mobile_inspect_tree`, `bps_mobile_screenshot`, and `bps_mobile_compile_deterministic_spec` scope strictly to target `bps-starter-bridge`, validate observed `testID` locators, reject unobserved selectors or extra injection properties, and emit deterministic step code matching [compiled-starter-bridge.page.ts](../src/page-objects/compiled-starter-bridge.page.ts).
2. **Deterministic verification (`src/starter-bridge.ts`)**: Exercises app launch, biometric fail-closed unlock, pre-auth protected route blocking, strict `customerstarter://` deep-link allowlisting, offline queue mutation replay, conflict tombstone retention, and session lock recovery. Hard invariants emit `fail_closed` NDJSON and never invoke recovery.

## Execution boundary

Run the synthetic prove pack offline via:

```sh
pnpm run prove:starter-bridge
```

Offline checks verify the MCP contract, fixture driver, and loopback W3C WebDriver protocol double (`simulatorExecuted: false`). Real device or simulator runs still require an approved customer build and booted target.
