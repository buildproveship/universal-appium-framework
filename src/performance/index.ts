import { isDeepStrictEqual } from "node:util";
import { collect, collectors, type Collector } from "./collectors.js";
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
    data = {
      version: 1,
      profile,
      startup: collect(collectors.startup, startup, profile),
      frames: collect(collectors.frames, frames, profile),
      resources: collect(collectors.resources, resources, profile),
      network: collect(collectors.network, network, profile),
    };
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
