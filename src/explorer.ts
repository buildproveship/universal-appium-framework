import { z } from "zod";

const target = z.enum(["companion-demo", "bps-starter-bridge"]);
export type ExplorerTarget = z.infer<typeof target>;

const scope = z.strictObject({ target });

const companionLabel = z.enum([
  "Simulate passkey",
  "New pin · Review RSVP button placement",
  "Request clarification",
  "Resolve",
  "Proof",
  "Radar",
]);

const starterBridgeLabel = z.enum([
  "screen-launch",
  "auth-session-status",
  "auth-unlock-button",
  "auth-lock-button",
  "auth-error-banner",
  "nav-home-button",
  "nav-events-button",
  "nav-tickets-button",
  "nav-chat-button",
  "nav-queue-button",
  "deep-link-input",
  "deep-link-navigate-button",
  "deep-link-rejected-alert",
  "protected-route-guard",
  "guard-status-alert",
  "guard-go-auth-button",
  "protected-route-authorized",
  "screen-events",
  "screen-tickets",
  "screen-chat",
  "screen-queue",
  "offline-queue-panel",
  "queue-enqueue-button",
  "queue-sync-button",
  "queue-retry-button",
  "queue-status-error",
  "queue-conflict-banner",
  "queue-acknowledge-conflict-button",
  "queue-recovery-status",
  "queue-fail-closed-alert",
]);

const anyAllowedLabel = z.union([companionLabel, starterBridgeLabel]);

const pngField = z.base64().max(4000000).startsWith("iVBORw0KGgo");

const companionCapture = z.strictObject({
  target: z.literal("companion-demo").optional(),
  tree: z
    .array(
      z.strictObject({
        screen: z.enum(["login", "pulse", "preview", "tabs"]),
        buttons: z.array(companionLabel).max(12),
      }),
    )
    .min(1)
    .max(12),
  redactedPng: pngField,
});

const starterBridgeCapture = z.strictObject({
  target: z.literal("bps-starter-bridge"),
  tree: z
    .array(
      z.strictObject({
        screen: z.enum([
          "launch",
          "onboarding",
          "guard",
          "protected",
          "offline_queue",
        ]),
        buttons: z.array(starterBridgeLabel).max(24),
      }),
    )
    .min(1)
    .max(12),
  redactedPng: pngField,
});

const capture = z.union([companionCapture, starterBridgeCapture]);

const ui = scope.extend({
  classification: z.literal("ui_locator_recoverable"),
  reason: z.enum(["locator", "modal"]),
  step: z.int().min(1).max(64),
});

const schemas = {
  bps_mobile_inspect_tree: scope,
  bps_mobile_screenshot: scope,
  bps_mobile_compile_deterministic_spec: scope.extend({
    taps: z.array(anyAllowedLabel).min(1).max(32),
  }),
  bps_mobile_triage_failure: ui,
};

export const mobileTools = Object.entries(schemas).map(([name, schema]) => ({
  name,
  inputSchema: z.toJSONSchema(schema),
}));

export function bps_mobile_triage_failure(input: unknown) {
  const { reason, step } = ui.parse(input);
  return {
    step,
    reviewRequired: true,
    operation:
      reason === "locator" ? "review_accessibility_id" : "review_system_sheet",
  } as const;
}

const targetSpecConfig: Record<
  ExplorerTarget,
  { pageImport: string; fnName: string }
> = {
  "companion-demo": {
    pageImport: "./companion.page.js",
    fnName: "compiledJourney",
  },
  "bps-starter-bridge": {
    pageImport: "./starter-bridge.page.js",
    fnName: "compiledBridgeJourney",
  },
};

// The host owns capture, redaction and transport. No resource URI or device handle crosses this boundary.
export function explorer(snapshot: unknown) {
  const parsed = capture.parse(snapshot);
  const activeTarget: ExplorerTarget = parsed.target ?? "companion-demo";
  const sessionScope = z.strictObject({ target: z.literal(activeTarget) });
  const labelSchema =
    activeTarget === "companion-demo" ? companionLabel : starterBridgeLabel;
  const compileSchema = sessionScope.extend({
    taps: z.array(labelSchema).min(1).max(32),
  });
  const triageSchema = sessionScope.extend({
    classification: z.literal("ui_locator_recoverable"),
    reason: z.enum(["locator", "modal"]),
    step: z.int().min(1).max(64),
  });
  const { tree, redactedPng } = parsed;
  const observed = new Set<string>(tree.flatMap((node) => node.buttons));
  const { pageImport, fnName } = targetSpecConfig[activeTarget];

  return (name: string, input: unknown) => {
    switch (name) {
      case "bps_mobile_inspect_tree":
        sessionScope.parse(input);
        return { content: [{ type: "text", text: JSON.stringify(tree) }] };
      case "bps_mobile_screenshot":
        sessionScope.parse(input);
        return {
          content: [
            { type: "image", mimeType: "image/png", data: redactedPng },
          ],
        };
      case "bps_mobile_compile_deterministic_spec": {
        const { taps } = compileSchema.parse(input);
        const body = taps.map((id) => {
          if (!observed.has(id)) throw new Error("Unobserved locator");
          return "  await tap(" + JSON.stringify(id) + ");";
        });
        const text = [
          `import { tap } from "${pageImport}";`,
          `export async function ${fnName}() {`,
          ...body,
          "}",
          "",
        ].join("\n");
        return { content: [{ type: "text", text }] };
      }
      case "bps_mobile_triage_failure":
        triageSchema.parse(input);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(bps_mobile_triage_failure(input)),
            },
          ],
        };
      default:
        throw new Error("Unknown mobile tool");
    }
  };
}
