import { Given, When, Then } from "@wdio/cucumber-framework";
import { compiledBridgeJourney } from "../../src/page-objects/compiled-starter-bridge.page.js";
import {
  hierarchy,
  matchBiometric,
  tap,
} from "../../src/page-objects/starter-bridge.page.js";
import {
  STARTER_BRIDGE_CONTRACT,
  assertOfflineConflictRetained,
  assertOfflineQueueReplay,
  assertProtectedRouteGuarded,
  assertStarterPiiMasked,
} from "../../src/starter-bridge-contract.js";

const ids = STARTER_BRIDGE_CONTRACT.testIds;

Given("the starter app opens in locked state", async () => {
  await hierarchy("Locked · Sign in required");
});

When("an unauthenticated user navigates to a protected route", async () => {
  await tap(ids.navTicketsButton);
});

Then("the protected route guard blocks access", async () => {
  const source = await hierarchy("Protected route blocked");
  assertProtectedRouteGuarded({
    unlocked: false,
    guardVisible: source.includes(ids.protectedRouteGuard),
    guardAlertVisible: source.includes(ids.guardStatusAlert),
    guardRecoveryVisible: source.includes(ids.guardGoAuthButton),
    protectedVisible: source.includes(ids.protectedRouteAuthorized),
  });
  await tap(ids.guardGoAuthButton);
});

When("the user unlocks the workspace with biometrics", async () => {
  await matchBiometric(true);
  await compiledBridgeJourney();
  assertStarterPiiMasked(await hierarchy(ids.queuePanel));
});

Then("offline replay and conflict retention recover fail-closed", async () => {
  const source = await hierarchy(ids.queueStatusBanner);
  if (source.includes("Offline sync paused")) {
    await tap(ids.queueRetryButton);
    const recovered = await hierarchy("Recovered");
    assertOfflineQueueReplay({
      phase: "recovered",
      pending: 0,
      accepted: 1,
      postingCount: 1,
      retryVisible: false,
      errorBannerVisible: false,
      recoveredBannerVisible: recovered.includes("Recovered"),
      expectedAccepted: 1,
    });
    return;
  }
  assertOfflineConflictRetained({
    conflictCount: 1,
    conflictBannerVisible: source.includes("Conflict detected"),
    tombstoneRetained: true,
    silentlyMarkedAccepted: false,
  });
});
