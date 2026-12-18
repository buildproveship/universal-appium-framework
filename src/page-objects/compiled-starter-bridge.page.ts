import { tap } from "./starter-bridge.page.js";
export async function compiledBridgeJourney() {
  await tap("auth-unlock-button");
  await tap("nav-queue-button");
  await tap("queue-enqueue-button");
  await tap("queue-sync-button");
}
