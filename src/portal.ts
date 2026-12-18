import { retained } from "./retention.js";
import { z } from "zod";
const revision = z
  .string()
  .max(256)
  .refine((v) => !!v.trim());
const bindingSchema = z.strictObject({
  caseRevision: revision,
  recipeRevision: revision,
  dataRevision: revision,
});
const accessSchema = z.strictObject({
  version: z.literal(1),
  credential: z.string().min(1),
});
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
  const entries = retained<Entry>();
  function authorize(access: Access) {
    if (!accessSchema.safeParse(access).success)
      throw new Error("Unsupported contract version");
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
        !z.string().min(1).max(256).safeParse(key).success ||
        !bindingSchema.safeParse(binding).success ||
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
      if (entries.full)
        throw new Error("Portal capacity reached. Retry later.");
      const stop = new AbortController();
      const reference = randomUUID();
      const result = execute(profile, stop.signal);

      entries.add(reference, {
        owner: identity.subject,
        reference,
        fingerprint,
        stop,
        result,
      });
      retries.set(retry, reference);
      function expire() {
        entries.expire(reference, () => {
          retries.delete(retry);
        });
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
