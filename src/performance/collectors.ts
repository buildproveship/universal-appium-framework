import { z } from "zod";
import {
  count,
  unavailable,
  type Artifact,
  type Request,
} from "./contracts.js";

const time = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER);
const app = z.literal("app");
const start = z.object({
  state: z.enum([
    "terminated",
    "resident-no-ui",
    "background-ready",
    "unknown",
  ]),
  startedMs: time,
  usableMs: time.optional(),
  marker: z.string().optional(),
});
const frameStream = z.object({
  scope: app,
  durationsMs: z.array(z.number().positive().max(60000)).min(1).max(60000),
});
const usage = z.object({
  scope: app,
  cpuMs: time,
  windowMs: time.positive(),
  cores: z.int().positive().max(1024),
  ramBytes: count,
  settledBytes: z.array(count).max(100),
});
const payload = z.object({
  scope: app,
  sentBytes: count,
  receivedBytes: count,
});

function startup(s: z.infer<typeof start>, p: Request): Artifact["startup"] {
  if (
    s.state === "unknown" ||
    (p.target.platform === "ios" && s.state === "resident-no-ui")
  )
    return { unavailable: "unsupported" };
  const states = {
    terminated: "cold",
    "resident-no-ui": "warm",
    "background-ready": "hot",
  } as const;
  if (states[s.state] !== p.launch)
    return { unavailable: "lifecycle-mismatch" };
  if (s.marker !== p.marker || s.usableMs === undefined)
    return { unavailable: "marker-missing" };
  if (s.usableMs < s.startedMs) return { unavailable: "invalid" };
  return { latencyMs: s.usableMs - s.startedMs, state: s.state };
}

function frames(
  { durationsMs }: z.infer<typeof frameStream>,
  p: Request,
): Artifact["frames"] {
  const slowMs = 1000 / p.refreshHz;
  let slow = 0,
    frozen = 0,
    dropped = 0,
    elapsed = 0;
  for (const ms of durationsMs) {
    elapsed += ms;
    if (ms >= p.frozenMs) frozen++;
    else if (ms > slowMs) slow++;
    dropped += Math.max(0, Math.ceil(ms / slowMs) - 1);
  }
  const fps = (1000 * durationsMs.length) / elapsed;
  if (!Number.isFinite(fps)) return { unavailable: "invalid" };
  return {
    fps,
    slowMs,
    slow,
    frozen,
    jank: slow + frozen,
    dropped,
    total: durationsMs.length,
  };
}

function resources(s: z.infer<typeof usage>): Artifact["resources"] {
  const cpuPercent = 100 * (s.cpuMs / (s.windowMs * s.cores));
  if (cpuPercent > 100) return { unavailable: "invalid" };
  const mib = (bytes: number) => bytes / 2 ** 20;
  const settledMiB = s.settledBytes.map(mib);
  const growing = settledMiB.every(
    (value, i) => i === 0 || value - settledMiB[i - 1] >= 1,
  );
  return {
    cpuPercent,
    cores: s.cores,
    ramMiB: mib(s.ramBytes),
    settledMiB,
    trend:
      settledMiB.length < 3
        ? "insufficient"
        : growing
          ? "suspected-growth"
          : "noise",
  };
}

export const collectors = {
  startup: { schema: start, measure: startup },
  frames: { schema: frameStream, measure: frames },
  resources: { schema: usage, measure: resources },
  network: {
    schema: payload,
    measure: ({ sentBytes, receivedBytes }: z.infer<typeof payload>) => ({
      sentBytes,
      receivedBytes,
    }),
  },
};
export type Collector = keyof typeof collectors;
export function collect<T, R>(
  collector: { schema: z.ZodType<T>; measure: (sample: T, p: Request) => R },
  input: unknown,
  p: Request,
) {
  const failure = unavailable.safeParse(input);
  if (failure.success) return { unavailable: failure.data };
  const parsed = collector.schema.safeParse(input);
  if (!parsed.success) return { unavailable: "invalid" as const };
  return collector.measure(parsed.data, p);
}

export type Samples = {
  readonly [K in Collector]:
    z.input<(typeof collectors)[K]["schema"]> | z.infer<typeof unavailable>;
};
