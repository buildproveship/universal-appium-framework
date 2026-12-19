import { isDeepStrictEqual } from "node:util";
import {
  collect,
  collectors,
  type Collector,
  type Samples,
} from "./collectors.js";
import {
  artifactV1,
  checked,
  request,
  type Request,
  type Artifact,
} from "./contracts.js";
export {
  artifactV1,
  openApiSchemaV1,
  type Artifact,
  type Request,
} from "./contracts.js";

export interface Session {
  // Resolved by the trusted host from its identity and approved step binding.
  authorized: Request;
  read: (name: Collector, signal: AbortSignal) => Promise<unknown>;
  stop: () => Promise<void>;
  release: () => Promise<void>;
}

// Ownership of the dedicated profiling session transfers on entry.
export async function profileV1(
  input: Request,
  session: Session,
  signal: AbortSignal,
): Promise<Artifact> {
  let cleanup: Artifact["cleanup"] = "released";
  const aborted = () => signal.aborted;
  async function read(name: Collector) {
    let cancel!: () => void;
    const cancelled = new Promise<string>((resolve) => {
      cancel = () => {
        resolve("cancelled");
      };
    });
    signal.addEventListener("abort", cancel, { once: true });
    try {
      if (aborted()) return "cancelled";
      return await Promise.race([session.read(name, signal), cancelled]);
    } catch {
      return signal.aborted ? "cancelled" : "disconnected";
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }
  let data;
  try {
    const profile = checked(request, input);
    if (!isDeepStrictEqual(profile, checked(request, session.authorized)))
      throw new Error("Invalid profiling configuration");
    const [startup, frames, resources, network] = await Promise.all([
      read("startup"),
      read("frames"),
      read("resources"),
      read("network"),
    ]);
    data = measure(profile, { startup, frames, resources, network });
  } finally {
    try {
      await session.stop();
    } catch {
      cleanup = "failed";
    }
    try {
      await session.release();
    } catch {
      cleanup = "failed";
    }
  }
  return checked(artifactV1, { ...data, cleanup });
}
export { evaluate, equivalent, inboxV1 } from "./adapter.js";

export type { Samples };

function measure(
  profile: Request,
  { startup, frames, resources, network }: Record<Collector, unknown>,
) {
  return {
    version: 1 as const,
    profile,
    startup: collect(collectors.startup, startup, profile),
    frames: collect(collectors.frames, frames, profile),
    resources: collect(collectors.resources, resources, profile),
    network: collect(collectors.network, network, profile),
  };
}

// Replay completed captures through the same measurement path as live sessions.
export function collectProfileV1(
  input: Request,
  samples: Samples,
  cleanup: Artifact["cleanup"],
): Artifact {
  const profile = checked(request, input);
  return checked(artifactV1, { ...measure(profile, samples), cleanup });
}

// Parsing reconstructs each strict object in schema order, including nested metrics.
export function performanceStudioJsonV1(artifact: Artifact): string {
  return JSON.stringify(checked(artifactV1, artifact));
}
