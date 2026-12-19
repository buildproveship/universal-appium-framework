import { z } from "zod";
import { invariant } from "./invariants.js";

export const STARTER_BRIDGE_CONTRACT = {
  target: "bps-starter-bridge",
  appId: "com.customerexample.starter",
  scheme: "customerstarter",
  publicRoutes: ["/"],
  protectedRoutes: ["/events", "/tickets", "/chat", "/queue"],
  deepLinks: {
    event: { route: "/events", deepLink: "customerstarter://events" },
    pass: { route: "/tickets", deepLink: "customerstarter://tickets" },
    message: { route: "/chat", deepLink: "customerstarter://chat" },
    sync: { route: "/queue", deepLink: "customerstarter://queue" },
  },
  testIds: {
    screenLaunch: "screen-launch",
    authStatus: "auth-session-status",
    authUnlockButton: "auth-unlock-button",
    authLockButton: "auth-lock-button",
    authErrorBanner: "auth-error-banner",
    navHomeButton: "nav-home-button",
    navEventsButton: "nav-events-button",
    navTicketsButton: "nav-tickets-button",
    navChatButton: "nav-chat-button",
    navQueueButton: "nav-queue-button",
    deepLinkInput: "deep-link-input",
    deepLinkNavigateButton: "deep-link-navigate-button",
    deepLinkRejectedAlert: "deep-link-rejected-alert",
    protectedRouteGuard: "protected-route-guard",
    guardStatusAlert: "guard-status-alert",
    guardGoAuthButton: "guard-go-auth-button",
    protectedRouteAuthorized: "protected-route-authorized",
    screenEvents: "screen-events",
    screenTickets: "screen-tickets",
    screenChat: "screen-chat",
    screenQueue: "screen-queue",
    queuePanel: "offline-queue-panel",
    queueStatusBanner: "queue-status-banner",
    queuePendingCount: "queue-pending-count",
    queueAcceptedCount: "queue-accepted-count",
    queueConflictCount: "queue-conflict-count",
    queueEnqueueButton: "queue-enqueue-button",
    queueSyncButton: "queue-sync-button",
    queueRetryButton: "queue-retry-button",
    queueStatusError: "queue-status-error",
    queueConflictBanner: "queue-conflict-banner",
    queueAcknowledgeConflictButton: "queue-acknowledge-conflict-button",
    queueRecoveryStatus: "queue-recovery-status",
    queueFailClosedAlert: "queue-fail-closed-alert",
  },
  accessibility: {
    authUnlockButton: { role: "button", label: "Unlock workspace" },
    authLockButton: { role: "button", label: "Lock workspace" },
    authErrorBanner: { role: "alert", label: "Authentication failed" },
    guardStatusAlert: { role: "alert", label: "Protected route blocked" },
    guardGoAuthButton: { role: "button", label: "Return to sign in" },
    deepLinkRejectedAlert: { role: "alert", label: "Deep link rejected" },
    queueEnqueueButton: { role: "button", label: "Queue signed mutation" },
    queueSyncButton: { role: "button", label: "Sync offline queue" },
    queueRetryButton: { role: "button", label: "Retry offline sync" },
    queueStatusError: { role: "alert", label: "Offline sync failed" },
    queueConflictBanner: { role: "alert", label: "Sync conflict detected" },
    queueAcknowledgeConflictButton: {
      role: "button",
      label: "Acknowledge conflict",
    },
  },
} as const;

const deepLinkBySlug = new Map<string, string>(
  Object.values(STARTER_BRIDGE_CONTRACT.deepLinks).map((item) => [
    item.route.slice(1),
    item.route,
  ]),
);

export const REDACTED_PNG_FIXTURE = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c02" +
    "0000000b4944415478da6364f80f0001050102a7e3660000000049454e44ae426082",
  "hex",
).toString("base64");

export const accessibilitySchema = z.strictObject({
  role: z.string().optional(),
  label: z.string().optional(),
  disabled: z.boolean().optional(),
});

export type AccessibilityMetadata = z.infer<typeof accessibilitySchema>;

export interface StarterBridgeDriver {
  getHierarchy(): Promise<string>;
  screenshotPngBase64(): Promise<string>;
  exists(testId: string): Promise<boolean>;
  getText(testId: string): Promise<string>;
  getAccessibility(testId: string): Promise<AccessibilityMetadata>;
  tap(testId: string): Promise<void>;
  openDeepLink(url: string): Promise<void>;
  matchBiometric(match: boolean): Promise<void>;
  setNetworkMode(mode: "offline" | "accept" | "conflict"): Promise<void>;
  close(): Promise<void>;
}

export interface StarterBridgeReport {
  pack: "bps-starter-bridge";
  target: "bps-starter-bridge";
  appId: string;
  evidence: "synthetic";
  simulatorExecuted: false;
  phases: {
    mcpDiscoveryCompiled: boolean;
    driverVerificationPassed: boolean;
  };
  stepsCompleted: number;
  invariantsChecked: readonly string[];
}

export function resolveStarterDeepLink(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  if (rawUrl.length === 0 || rawUrl.length > 128) return null;
  for (let i = 0; i < rawUrl.length; i += 1) {
    const code = rawUrl.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return null;
  }
  if (/[\\?#@]/.test(rawUrl) || rawUrl.includes("..")) {
    return null;
  }
  const prefix = `${STARTER_BRIDGE_CONTRACT.scheme}://`;
  if (!rawUrl.startsWith(prefix)) return null;
  const slug = rawUrl.slice(prefix.length);
  if (slug.includes("/")) return null;
  return deepLinkBySlug.get(slug) ?? null;
}

export function assertStarterDeepLinkAllowed(
  rawUrl: unknown,
  navigated: boolean,
) {
  const allowedRoute = resolveStarterDeepLink(rawUrl);
  invariant("DEEP_LINK_ALLOWLIST", () =>
    allowedRoute === null ? !navigated : navigated,
  );
}

export function assertProtectedRouteGuarded(input: {
  unlocked: boolean;
  guardVisible: boolean;
  guardAlertVisible: boolean;
  guardRecoveryVisible: boolean;
  protectedVisible: boolean;
}) {
  invariant("PROTECTED_ROUTE_GUARD", () =>
    input.unlocked
      ? input.protectedVisible && !input.guardVisible
      : !input.protectedVisible &&
        input.guardVisible &&
        input.guardAlertVisible &&
        input.guardRecoveryVisible,
  );
}

export function assertStarterPiiMasked(source: string) {
  invariant(
    "PII_MASKING",
    () =>
      source.trim().length > 0 &&
      !/[^\s"<>@]+@[^\s"<>@]+\.[a-z]+|\+?\d[\d ().-]{8,}\d/iu.test(source),
  );
}

export function assertOfflineQueueReplay(input: {
  phase: "offline_failed" | "recovered";
  pending: number;
  accepted: number;
  postingCount: number;
  retryVisible: boolean;
  errorBannerVisible: boolean;
  recoveredBannerVisible: boolean;
  expectedAccepted: number;
}) {
  invariant("OFFLINE_QUEUE_REPLAY", () => {
    if (input.phase === "offline_failed") {
      return (
        input.pending >= 1 &&
        input.errorBannerVisible &&
        input.retryVisible &&
        !input.recoveredBannerVisible
      );
    }
    return (
      input.pending === 0 &&
      input.accepted === input.expectedAccepted &&
      input.postingCount === 1 &&
      input.recoveredBannerVisible &&
      !input.errorBannerVisible
    );
  });
}

export function assertOfflineConflictRetained(input: {
  conflictCount: number;
  conflictBannerVisible: boolean;
  tombstoneRetained: boolean;
  silentlyMarkedAccepted: boolean;
}) {
  invariant(
    "OFFLINE_CONFLICT_RETENTION",
    () =>
      input.conflictCount >= 1 &&
      input.conflictBannerVisible &&
      input.tombstoneRetained &&
      !input.silentlyMarkedAccepted,
  );
}
