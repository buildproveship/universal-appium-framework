# Opt-in mobile profiling

Import [the TypeScript entry point](../src/performance/index.ts) in the trusted runner.
The functional runner does not start profiling or consume budget verdicts.
The engine has no transport, credentials, logging or disk persistence.
A host must authorize the tenant, project and approved journey before opening a dedicated
session. Bind its independently verified `authorized` snapshot to one step, including
the build digest, measured device configuration and evidence origin. Use opaque,
non-personal UUIDs. Never derive the binding from unverified request fields.

Call `profileV1(request, session, signal)` once per step. Supply bounded stop and
release operations and a read implementation that honors cancellation. Each read
returns a closed availability code or a counter object from the same step window.
The session owns platform instrumentation. Only synthetic doubles are supplied here.

- Startup uses monotonic timestamps from launch request through the agreed marker.
  Terminated means cold, a resident process without UI means warm on Android,
  and an intact background UI means hot. The iOS boundary cannot prove warm
  from process residency alone. Mismatches never trigger another launch.
- Frames use app presentation intervals in milliseconds. Slow exceeds one refresh
  interval, frozen meets the configured platform cutoff, and jank counts both
  disjoint groups. Dropped slots are estimated as the number of intervals rounded
  up minus one per frame. FPS uses elapsed time across all frames.
- App CPU time divides by elapsed time and logical core count. RAM uses binary MiB.
  At least three equivalent settled repeats with each increase at least 1 MiB
  flag suspected growth. This heuristic cannot establish a leak.
- Network input is a pair of app-attributed byte deltas. Never send raw traffic,
  URLs, headers, bodies or device totals. Keep diagnostic errors private.

Use `artifactV1.safeParse` for ingestion and `openApiSchemaV1` for OpenAPI 3.1.
Discard validator diagnostics at trust boundaries. The scoped in-memory `inboxV1`
rechecks authorization on each operation. One run, attempt and step identifies
a complete four-collector envelope. Duplicate deliveries return false and conflicts
fail closed. Delete via `remove` or let entries expire after one hour. Use
`equivalent` before comparing available metrics across runs or builds. Apply
`evaluate` for inclusive maxima and minimum FPS. Report missing data and cleanup
failures separately. Persistent storage and portal integration remain host concerns.

## Reproduce synthetic evidence

Run `node --import tsx --test tests/smoke/profiling.test.ts` from the checkout
and record `git rev-parse HEAD` with the results.

Given an authorized synthetic session for each driver, when a step reaches its
marker at 140 ms after a start clock reading of 40 ms, then latency is 100 ms.
The fixture reports 12.5% CPU, 3 MiB RAM and 10 sent and 500 received bytes.
Given a denied counter or a blocked loopback redirect, when profiling completes,
then other counters survive and the unavailable reason contains no driver text.
Given an in-flight read, when cancelled, then stop and release both run.
Given a repeated event, when delivered twice, then only one copy is available
and a different project or tenant cannot read or delete it.
