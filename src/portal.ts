import { randomUUID } from "node:crypto";
import { run } from "./run.js";
import { validateProfile, type Profile } from "./profile.js";

interface Identity {
  project: string;
  subject: string;
  expiresAt: number;
}
interface Binding {
  caseRevision: string;
  recipeRevision: string;
  dataRevision: string;
}
interface Access {
  version: number;
  credential: string;
}
interface Entry {
  owner: string;
  reference: string;
  fingerprint: string;
  stop: AbortController;
  result: ReturnType<typeof run>;
}

// The embedding service supplies trusted identity verification and joint TCM/TDM approval.
// Client requests cannot supply identity claims, credentials for an app, or arbitrary steps.
export function portal(
  project: string,
  verify: (credential: string) => Identity,
  approve: (identity: Identity, profile: Profile, binding: Binding) => boolean,
  execute = run,
) {
  const entries = new Map<string, Entry>();
  function authorize(access: Access) {
    if (access.version !== 1) throw new Error("Unsupported contract version");
    const identity = verify(access.credential);
    if (
      !project ||
      typeof identity.subject !== "string" ||
      !identity.subject ||
      identity.subject.length > 256 ||
      identity.project !== project ||
      !Number.isFinite(identity.expiresAt) ||
      identity.expiresAt <= Date.now()
    )
      throw new Error("Access denied");
    return identity;
  }
  function owned(access: Access, reference: string) {
    const { subject } = authorize(access);
    const entry = entries.get(reference);
    if (entry?.owner !== subject) throw new Error("Access denied");
    return entry;
  }
  const retries = new Map<string, string>();
  return {
    submit(access: Access, key: string, input: Profile, revisions: Binding) {
      const identity = authorize(access);
      const profile = Object.freeze({ ...input });
      const binding = Object.freeze({ ...revisions });
      validateProfile(profile);
      const versions = [
        binding.caseRevision,
        binding.recipeRevision,
        binding.dataRevision,
      ];
      if (
        typeof key !== "string" ||
        !key ||
        key.length > 256 ||
        versions.some(
          (v) => typeof v !== "string" || v.length > 256 || !v.trim(),
        ) ||
        !Object.is(approve(identity, profile, binding), true)
      )
        throw new Error("Current joint approval required");
      const fingerprint = JSON.stringify([
        profile.platform,
        profile.device,
        profile.sha256,
        profile.app,
        profile.environment,
        ...versions,
      ]);
      const retry = JSON.stringify([identity.subject, key]);
      const prior = entries.get(retries.get(retry) ?? "");
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          throw new Error("Retry inputs changed");
        return prior.reference;
      }
      if (entries.size >= 256)
        throw new Error("Portal capacity reached. Retry later.");
      const stop = new AbortController();
      const reference = randomUUID();
      const result = execute(profile, stop.signal);

      entries.set(reference, {
        owner: identity.subject,
        reference,
        fingerprint,
        stop,
        result,
      });
      retries.set(retry, reference);
      function expire() {
        setTimeout(
          () => {
            entries.delete(reference);
            retries.delete(retry);
          },
          60 * 60 * 1000,
        ).unref();
      }
      void result.then(expire, expire);
      return reference;
    },
    inspect(access: Access, reference: string) {
      return owned(access, reference).result;
    },
    cancel(access: Access, reference: string) {
      owned(access, reference).stop.abort();
    },
  };
}
