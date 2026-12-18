import { createHash } from "node:crypto";
import {
  REDACTED_PNG_FIXTURE,
  STARTER_BRIDGE_CONTRACT,
  accessibilitySchema,
  resolveStarterDeepLink,
  type AccessibilityMetadata,
  type StarterBridgeDriver,
} from "./starter-bridge-contract.js";

interface FixtureRow {
  nonce: string;
  state: "pending" | "accepted" | "conflict";
  postingCount: number;
}

export function createFixtureStarterDriver(): StarterBridgeDriver {
  const ids = STARTER_BRIDGE_CONTRACT.testIds;
  const a11y = STARTER_BRIDGE_CONTRACT.accessibility;
  let route: "/" | "/events" | "/tickets" | "/chat" | "/queue" = "/";
  let unlocked = false;
  let biometricNext = false;
  let authFailed = false;
  let deepLinkRejected = false;
  let networkMode: "offline" | "accept" | "conflict" = "offline";
  let queueUiState:
    | "idle"
    | "retry_required"
    | "recovered"
    | "conflict"
    | "conflict_acknowledged" = "idle";
  let seq = 0;
  const ledger: FixtureRow[] = [];

  function visibleNodes(): Map<
    string,
    { text: string; a11y: AccessibilityMetadata }
  > {
    const map = new Map<
      string,
      { text: string; a11y: AccessibilityMetadata }
    >();
    if (route === "/") {
      map.set(ids.screenLaunch, { text: "Customer workspace", a11y: {} });
      map.set(ids.authStatus, {
        text: unlocked
          ? "Unlocked · Session active"
          : "Locked · Sign in required",
        a11y: { role: "text" },
      });
      if (authFailed) {
        map.set(ids.authErrorBanner, {
          text: "Authentication failed · Session remains locked",
          a11y: a11y.authErrorBanner,
        });
      }
      if (!unlocked) {
        map.set(ids.authUnlockButton, {
          text: a11y.authUnlockButton.label,
          a11y: a11y.authUnlockButton,
        });
      } else {
        map.set(ids.authLockButton, {
          text: a11y.authLockButton.label,
          a11y: a11y.authLockButton,
        });
      }
      map.set(ids.navEventsButton, {
        text: "Open events",
        a11y: { role: "button", label: "Open events" },
      });
      map.set(ids.navTicketsButton, {
        text: "Open tickets",
        a11y: { role: "button", label: "Open tickets" },
      });
      map.set(ids.navChatButton, {
        text: "Open chat",
        a11y: { role: "button", label: "Open chat" },
      });
      map.set(ids.navQueueButton, {
        text: "Open offline queue",
        a11y: { role: "button", label: "Open offline queue" },
      });
      if (deepLinkRejected) {
        map.set(ids.deepLinkRejectedAlert, {
          text: "Deep link rejected · Destination is not allowlisted",
          a11y: a11y.deepLinkRejectedAlert,
        });
      }
      return map;
    }

    if (!unlocked) {
      map.set(ids.protectedRouteGuard, { text: "Sign in required", a11y: {} });
      map.set(ids.guardStatusAlert, {
        text: "Protected route blocked · Sign in required before access",
        a11y: a11y.guardStatusAlert,
      });
      map.set(ids.guardGoAuthButton, {
        text: a11y.guardGoAuthButton.label,
        a11y: a11y.guardGoAuthButton,
      });
      return map;
    }

    map.set(ids.protectedRouteAuthorized, { text: route, a11y: {} });
    map.set(ids.navHomeButton, {
      text: "Back to workspace",
      a11y: { role: "button", label: "Back to workspace" },
    });
    if (route === "/tickets") {
      map.set(ids.screenTickets, {
        text: "Verified holder · Personal identifiers masked",
        a11y: {},
      });
    } else if (route === "/events") {
      map.set(ids.screenEvents, {
        text: "Member schedule · Contact details masked",
        a11y: {},
      });
    } else if (route === "/chat") {
      map.set(ids.screenChat, {
        text: "Moderated channel · Direct contact info hidden",
        a11y: {},
      });
    } else {
      const pending = ledger.filter((r) => r.state === "pending").length;
      const accepted = ledger.filter((r) => r.state === "accepted").length;
      const conflict = ledger.filter((r) => r.state === "conflict").length;
      map.set(ids.screenQueue, { text: "Offline sync", a11y: {} });
      map.set(ids.queuePanel, { text: "Offline queue", a11y: {} });
      map.set(ids.queuePendingCount, {
        text: `Pending: ${pending}`,
        a11y: { role: "text" },
      });
      map.set(ids.queueAcceptedCount, {
        text: `Accepted: ${accepted}`,
        a11y: { role: "text" },
      });
      map.set(ids.queueConflictCount, {
        text: `Conflicts: ${conflict}`,
        a11y: { role: "text" },
      });
      map.set(ids.queueEnqueueButton, {
        text: a11y.queueEnqueueButton.label,
        a11y: a11y.queueEnqueueButton,
      });
      map.set(ids.queueSyncButton, {
        text: a11y.queueSyncButton.label,
        a11y: { ...a11y.queueSyncButton, disabled: pending === 0 },
      });
      if (queueUiState === "retry_required") {
        map.set(ids.queueStatusError, {
          text: "Sync paused while offline · Pending mutations preserved for retry",
          a11y: a11y.queueStatusError,
        });
        map.set(ids.queueRetryButton, {
          text: a11y.queueRetryButton.label,
          a11y: a11y.queueRetryButton,
        });
      }
      if (
        queueUiState === "conflict" ||
        queueUiState === "conflict_acknowledged"
      ) {
        map.set(ids.queueConflictBanner, {
          text: "Conflict detected · Receipt preserved in ledger",
          a11y: a11y.queueConflictBanner,
        });
      }
      if (queueUiState === "conflict" && conflict > 0) {
        map.set(ids.queueAcknowledgeConflictButton, {
          text: a11y.queueAcknowledgeConflictButton.label,
          a11y: a11y.queueAcknowledgeConflictButton,
        });
      }
      if (
        queueUiState === "recovered" ||
        queueUiState === "conflict_acknowledged"
      ) {
        map.set(ids.queueRecoveryStatus, {
          text:
            queueUiState === "recovered"
              ? "Recovered · Offline queue reconciled"
              : "Conflict acknowledged · Tombstone retained",
          a11y: { role: "text" },
        });
      }
    }
    return map;
  }

  function syncRows(isRetry: boolean) {
    if (networkMode === "offline") {
      queueUiState = "retry_required";
      return;
    }
    for (const row of ledger) {
      if (row.state === "pending") {
        row.state = networkMode === "conflict" ? "conflict" : "accepted";
        row.postingCount = 1;
      }
    }
    if (ledger.some((r) => r.state === "conflict")) {
      queueUiState = "conflict";
    } else if (isRetry) {
      queueUiState = "recovered";
    } else {
      queueUiState = "idle";
    }
  }

  return {
    getHierarchy() {
      return Promise.resolve(
        [...visibleNodes().entries()]
          .map(([id, info]) => `<node testID="${id}" text="${info.text}" />`)
          .join("\n"),
      );
    },
    screenshotPngBase64() {
      return Promise.resolve(REDACTED_PNG_FIXTURE);
    },
    exists(testId: string) {
      return Promise.resolve(visibleNodes().has(testId));
    },
    getText(testId: string) {
      const node = visibleNodes().get(testId);
      if (!node) return Promise.reject(new Error(`Missing testID: ${testId}`));
      return Promise.resolve(node.text);
    },
    getAccessibility(testId: string) {
      const node = visibleNodes().get(testId);
      if (!node) return Promise.reject(new Error(`Missing testID: ${testId}`));
      return Promise.resolve(accessibilitySchema.parse(node.a11y));
    },
    tap(testId: string) {
      if (!visibleNodes().has(testId))
        return Promise.reject(new Error(`Missing tap: ${testId}`));
      if (testId === ids.authUnlockButton) {
        if (!biometricNext) {
          unlocked = false;
          authFailed = true;
          return Promise.resolve();
        }
        unlocked = true;
        authFailed = false;
      } else if (testId === ids.authLockButton) {
        unlocked = false;
        authFailed = false;
      } else if (
        testId === ids.guardGoAuthButton ||
        testId === ids.navHomeButton
      ) {
        route = "/";
      } else if (testId === ids.navEventsButton) {
        route = "/events";
      } else if (testId === ids.navTicketsButton) {
        route = "/tickets";
      } else if (testId === ids.navChatButton) {
        route = "/chat";
      } else if (testId === ids.navQueueButton) {
        route = "/queue";
      } else if (testId === ids.queueEnqueueButton) {
        seq += 1;
        const nonce = createHash("sha256")
          .update(`mutation-${seq}`)
          .digest("hex")
          .slice(0, 32);
        if (!ledger.some((r) => r.nonce === nonce)) {
          ledger.push({ nonce, state: "pending", postingCount: 0 });
        }
      } else if (testId === ids.queueSyncButton) {
        syncRows(false);
      } else if (testId === ids.queueRetryButton) {
        syncRows(true);
      } else if (testId === ids.queueAcknowledgeConflictButton) {
        if (ledger.some((r) => r.state === "conflict")) {
          queueUiState = "conflict_acknowledged";
        }
      }
      return Promise.resolve();
    },
    openDeepLink(url: string) {
      const resolved = resolveStarterDeepLink(url);
      if (!resolved) {
        deepLinkRejected = true;
        return Promise.resolve();
      }
      deepLinkRejected = false;
      route = resolved as typeof route;
      return Promise.resolve();
    },
    matchBiometric(match: boolean) {
      biometricNext = match;
      return Promise.resolve();
    },
    setNetworkMode(mode) {
      networkMode = mode;
      return Promise.resolve();
    },
    close() {
      return Promise.resolve();
    },
  };
}
