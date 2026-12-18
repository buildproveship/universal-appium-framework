import { z } from "zod";
const target = z.literal("companion-demo");
const scope = z.strictObject({ target });
const label = z.enum([
  "Simulate passkey",
  "New pin · Check the RSVP button",
  "Request clarification",
  "Resolve",
  "Proof",
  "Radar",
]);
const capture = z.strictObject({
  tree: z
    .array(
      z.strictObject({
        screen: z.enum(["login", "pulse", "preview", "tabs"]),
        buttons: z.array(label).max(12),
      }),
    )
    .min(1)
    .max(12),
  redactedPng: z.base64().max(4000000).startsWith("iVBORw0KGgo"),
});
const ui = scope.extend({
  classification: z.literal("ui_locator_recoverable"),
  reason: z.enum(["locator", "modal"]),
  step: z.int().min(1).max(64),
});
const schemas = {
  bps_mobile_inspect_tree: scope,
  bps_mobile_screenshot: scope,
  bps_mobile_compile_deterministic_spec: scope.extend({
    taps: z.array(label).min(1).max(32),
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

// The host owns capture, redaction and transport. No resource URI or device handle crosses this boundary.
export function explorer(snapshot: unknown) {
  const { tree, redactedPng } = capture.parse(snapshot);
  const observed = new Set(tree.flatMap((node) => node.buttons));
  return (name: string, input: unknown) => {
    switch (name) {
      case "bps_mobile_inspect_tree":
        scope.parse(input);
        return { content: [{ type: "text", text: JSON.stringify(tree) }] };
      case "bps_mobile_screenshot":
        scope.parse(input);
        return {
          content: [
            { type: "image", mimeType: "image/png", data: redactedPng },
          ],
        };
      case "bps_mobile_compile_deterministic_spec": {
        const { taps } =
          schemas.bps_mobile_compile_deterministic_spec.parse(input);
        const body = taps.map((id) => {
          if (!observed.has(id)) throw new Error("Unobserved locator");
          return "  await tap(" + JSON.stringify(id) + ");";
        });
        const text = [
          'import { tap } from "./companion.page.js";',
          "export async function compiledJourney() {",
          ...body,
          "}",
          "",
        ].join("\n");
        return { content: [{ type: "text", text }] };
      }
      case "bps_mobile_triage_failure":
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
