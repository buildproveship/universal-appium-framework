import { explorer } from "./explorer.js";
import { invariant } from "./invariants.js";
import {
  STARTER_BRIDGE_CONTRACT,
  assertOfflineConflictRetained,
  assertOfflineQueueReplay,
  assertProtectedRouteGuarded,
  assertStarterDeepLinkAllowed,
  assertStarterPiiMasked,
  type StarterBridgeDriver,
  type StarterBridgeReport,
} from "./starter-bridge-contract.js";

function parseCount(text: string): number {
  const match = /: (\d+)$/u.exec(text.trim());
  if (!match) throw new Error(`Invalid counter text: ${text}`);
  return Number(match[1]);
}

async function verifyGuard(driver: StarterBridgeDriver, unlocked: boolean) {
  const ids = STARTER_BRIDGE_CONTRACT.testIds;
  assertProtectedRouteGuarded({
    unlocked,
    guardVisible: await driver.exists(ids.protectedRouteGuard),
    guardAlertVisible: await driver.exists(ids.guardStatusAlert),
    guardRecoveryVisible: await driver.exists(ids.guardGoAuthButton),
    protectedVisible: await driver.exists(ids.protectedRouteAuthorized),
  });
}

async function verifyQueueReplay(
  driver: StarterBridgeDriver,
  phase: "offline_failed" | "recovered",
  postingCount: number,
  expectedAccepted: number,
) {
  const ids = STARTER_BRIDGE_CONTRACT.testIds;
  assertOfflineQueueReplay({
    phase,
    pending: parseCount(await driver.getText(ids.queuePendingCount)),
    accepted: parseCount(await driver.getText(ids.queueAcceptedCount)),
    postingCount,
    retryVisible: await driver.exists(ids.queueRetryButton),
    errorBannerVisible: await driver.exists(ids.queueStatusError),
    recoveredBannerVisible: await driver.exists(ids.queueRecoveryStatus),
    expectedAccepted,
  });
}

export async function runStarterBridgeProvePack(
  driver: StarterBridgeDriver,
): Promise<StarterBridgeReport> {
  const ids = STARTER_BRIDGE_CONTRACT.testIds;
  const a11y = STARTER_BRIDGE_CONTRACT.accessibility;

  try {
    const png = await driver.screenshotPngBase64();
    const call = explorer({
      target: "bps-starter-bridge",
      tree: [
        {
          screen: "launch",
          buttons: [ids.screenLaunch, ids.authUnlockButton, ids.navQueueButton],
        },
        {
          screen: "offline_queue",
          buttons: [ids.queueEnqueueButton, ids.queueSyncButton],
        },
      ],
      redactedPng: png,
    });
    const inspected = call("bps_mobile_inspect_tree", {
      target: "bps-starter-bridge",
    }).content[0];
    invariant(
      "RBAC",
      () =>
        "text" in inspected && inspected.text.includes(ids.authUnlockButton),
    );
    const compiled = call("bps_mobile_compile_deterministic_spec", {
      target: "bps-starter-bridge",
      taps: [
        ids.authUnlockButton,
        ids.navQueueButton,
        ids.queueEnqueueButton,
        ids.queueSyncButton,
      ],
    }).content[0];
    invariant(
      "RBAC",
      () =>
        "text" in compiled &&
        compiled.text.includes("compiledBridgeJourney") &&
        compiled.text.includes("./starter-bridge.page.js"),
    );

    const launchStatus = await driver.getText(ids.authStatus);
    invariant("RBAC", () => launchStatus === "Locked · Sign in required");
    const unlockA11y = await driver.getAccessibility(ids.authUnlockButton);
    invariant(
      "RBAC",
      () =>
        unlockA11y.role === a11y.authUnlockButton.role &&
        unlockA11y.label === a11y.authUnlockButton.label,
    );

    await driver.matchBiometric(false);
    await driver.tap(ids.authUnlockButton);
    const afterDenyStatus = await driver.getText(ids.authStatus);
    const denyBannerVisible = await driver.exists(ids.authErrorBanner);
    invariant(
      "RBAC",
      () =>
        afterDenyStatus === "Locked · Sign in required" && denyBannerVisible,
    );

    const evilUrl = "https://evil.example/tickets";
    await driver.openDeepLink(evilUrl);
    const navigatedOnEvil = await driver.exists(ids.screenTickets);
    assertStarterDeepLinkAllowed(evilUrl, navigatedOnEvil);
    const rejectedAlertVisible = await driver.exists(ids.deepLinkRejectedAlert);
    invariant("DEEP_LINK_ALLOWLIST", () => rejectedAlertVisible);

    await driver.openDeepLink(STARTER_BRIDGE_CONTRACT.deepLinks.pass.deepLink);
    await verifyGuard(driver, false);
    await driver.tap(ids.guardGoAuthButton);

    await driver.matchBiometric(true);
    await driver.tap(ids.authUnlockButton);
    const unlockedStatus = await driver.getText(ids.authStatus);
    invariant("RBAC", () => unlockedStatus === "Unlocked · Session active");

    await driver.openDeepLink(STARTER_BRIDGE_CONTRACT.deepLinks.pass.deepLink);
    await verifyGuard(driver, true);
    assertStarterPiiMasked(await driver.getHierarchy());

    await driver.openDeepLink(STARTER_BRIDGE_CONTRACT.deepLinks.sync.deepLink);
    await driver.tap(ids.queueEnqueueButton);
    await driver.setNetworkMode("offline");
    await driver.tap(ids.queueSyncButton);
    await verifyQueueReplay(driver, "offline_failed", 0, 1);

    await driver.setNetworkMode("accept");
    await driver.tap(ids.queueRetryButton);
    await verifyQueueReplay(driver, "recovered", 1, 1);

    await driver.tap(ids.queueEnqueueButton);
    await driver.setNetworkMode("conflict");
    await driver.tap(ids.queueSyncButton);
    await driver.tap(ids.queueAcknowledgeConflictButton);
    const conflictCount = parseCount(
      await driver.getText(ids.queueConflictCount),
    );
    const acceptedCount = parseCount(
      await driver.getText(ids.queueAcceptedCount),
    );
    assertOfflineConflictRetained({
      conflictCount,
      conflictBannerVisible: await driver.exists(ids.queueConflictBanner),
      tombstoneRetained: conflictCount === 1,
      silentlyMarkedAccepted: acceptedCount !== 1,
    });

    await driver.tap(ids.navHomeButton);
    await driver.tap(ids.authLockButton);
    await driver.openDeepLink(STARTER_BRIDGE_CONTRACT.deepLinks.sync.deepLink);
    await verifyGuard(driver, false);

    return {
      pack: "bps-starter-bridge",
      target: "bps-starter-bridge",
      appId: STARTER_BRIDGE_CONTRACT.appId,
      evidence: "synthetic",
      simulatorExecuted: false,
      phases: {
        mcpDiscoveryCompiled: true,
        driverVerificationPassed: true,
      },
      stepsCompleted: 8,
      invariantsChecked: [
        "RBAC",
        "DEEP_LINK_ALLOWLIST",
        "PROTECTED_ROUTE_GUARD",
        "PII_MASKING",
        "OFFLINE_QUEUE_REPLAY",
        "OFFLINE_CONFLICT_RETENTION",
      ],
    };
  } finally {
    await driver.close();
  }
}
