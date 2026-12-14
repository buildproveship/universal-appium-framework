import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  artifactV1,
  checked,
  type Artifact,
  type Request,
} from "./contracts.js";

const limit = z.number().nonnegative();
const budgets = z
  .strictObject({
    latencyMs: limit,
    minFps: limit,
    jank: limit,
    dropped: limit,
    frozen: limit,
    slow: limit,
    cpuPercent: limit.max(100),
    ramMiB: limit,
    sentBytes: limit,
    receivedBytes: limit,
  })
  .partial();
export function evaluate(input: Artifact, limits: z.infer<typeof budgets>) {
  const a = checked(artifactV1, input);
  const b = checked(budgets, limits);
  function check(
    value: number | undefined,
    max: number | undefined,
    minimum = false,
  ) {
    if (max === undefined) return "unconfigured";
    if (value === undefined) return "unavailable";
    return (minimum ? value < max : value > max) ? "fail" : "pass";
  }
  const f = "fps" in a.frames ? a.frames : undefined;
  const r = "ramMiB" in a.resources ? a.resources : undefined;
  const n = "sentBytes" in a.network ? a.network : undefined;
  return {
    latencyMs: check(
      "latencyMs" in a.startup ? a.startup.latencyMs : undefined,
      b.latencyMs,
    ),
    fps: check(f?.fps, b.minFps, true),
    jank: check(f?.jank, b.jank),
    slow: check(f?.slow, b.slow),
    frozen: check(f?.frozen, b.frozen),
    dropped: check(f?.dropped, b.dropped),
    cpuPercent: check(r?.cpuPercent, b.cpuPercent),
    ramMiB: check(r?.ramMiB, b.ramMiB),
    sentBytes: check(n?.sentBytes, b.sentBytes),
    receivedBytes: check(n?.receivedBytes, b.receivedBytes),
  };
}

function dimensions({ run, attempt, build, ...rest }: Request) {
  return rest;
}
export function equivalent(left: Artifact, right: Artifact) {
  const a = checked(artifactV1, left),
    b = checked(artifactV1, right);
  return (
    isDeepStrictEqual(dimensions(a.profile), dimensions(b.profile)) &&
    (!("cores" in a.resources && "cores" in b.resources) ||
      a.resources.cores === b.resources.cores)
  );
}

// Trusted host resolves a fresh authorized scope on each operation.
export function inboxV1(authorize: () => Pick<Request, "tenant" | "project">) {
  const entries = new Map<string, { value: Artifact; timer: NodeJS.Timeout }>();
  function key(p: Request) {
    const scope = authorize();
    if (scope.tenant !== p.tenant || scope.project !== p.project)
      throw new Error("Access denied");
    return JSON.stringify([p.tenant, p.project, p.run, p.attempt, p.step]);
  }
  return {
    deliver(input: unknown) {
      const value = checked(artifactV1, input);
      const id = key(value.profile);
      const prior = entries.get(id);
      if (prior) {
        if (!isDeepStrictEqual(prior.value, value))
          throw new Error("Conflicting delivery");
        return false;
      }
      if (entries.size >= 256) throw new Error("Profiling capacity reached");
      const timer = setTimeout(() => entries.delete(id), 3600000).unref();
      entries.set(id, { value, timer });
      return true;
    },
    inspect(p: Request) {
      return structuredClone(entries.get(key(p))?.value);
    },
    remove(p: Request) {
      const id = key(p);
      const entry = entries.get(id);
      if (entry) clearTimeout(entry.timer);
      return entries.delete(id);
    },
  };
}
