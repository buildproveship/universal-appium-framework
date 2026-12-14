import { z } from "zod";

export const count = z.int().nonnegative();
const metric = z.number().nonnegative();
const launch = z.enum(["cold", "warm", "hot"]);
const target = z.discriminatedUnion("platform", [
  z.strictObject({
    platform: z.literal("android"),
    driver: z.literal("UiAutomator2"),
    device: z.enum(["emulator", "physical"]),
  }),
  z.strictObject({
    platform: z.literal("ios"),
    driver: z.literal("XCUITest"),
    device: z.enum(["simulator", "physical"]),
  }),
]);
export const request = z.strictObject({
  tenant: z.uuid(),
  project: z.uuid(),
  run: z.uuid(),
  attempt: z.int().positive(),
  build: z.string().regex(/^[a-f0-9]{64}$/),
  journeyRevision: z.uuid(),
  step: count,
  target,
  osVersion: z.string().regex(/^\d{1,3}(\.\d{1,3}){0,2}$/),
  deviceClass: z.enum(["phone", "tablet"]),
  evidence: z.enum(["synthetic", "device"]),
  launch,
  marker: z.enum(["first-interactive", "journey-ready"]),
  refreshHz: z.int().min(1).max(500),
  frozenMs: z.int().min(1).max(60000),
});
export type Request = z.infer<typeof request>;
export const unavailable = z.enum([
  "permission",
  "disconnected",
  "cancelled",
  "unsupported",
  "invalid",
  "missing",
  "lifecycle-mismatch",
  "marker-missing",
]);
function result<T extends z.ZodRawShape>(shape: T) {
  return z.union([z.strictObject(shape), z.strictObject({ unavailable })]);
}
export const artifactV1 = z.strictObject({
  version: z.literal(1),
  profile: request,
  cleanup: z.enum(["released", "failed"]),
  startup: result({
    latencyMs: metric,
    state: z.enum(["terminated", "resident-no-ui", "background-ready"]),
  }),
  frames: result({
    fps: metric,
    slowMs: metric,
    slow: count,
    frozen: count,
    jank: count,
    dropped: count,
    total: count,
  }),
  resources: result({
    cpuPercent: metric.max(100),
    cores: z.int().positive(),
    ramMiB: metric,
    settledMiB: z.array(metric).max(100),
    trend: z.enum(["suspected-growth", "noise", "insufficient"]),
  }),
  network: result({ sentBytes: count, receivedBytes: count }),
});
export type Artifact = z.infer<typeof artifactV1>;
export const openApiSchemaV1 = z.toJSONSchema(artifactV1, {
  target: "draft-2020-12",
});
export function checked<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error("Invalid profiling data");
  return parsed.data;
}
