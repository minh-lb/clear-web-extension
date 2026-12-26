# Verification, Test Strategy & Performance Plan

## 1. Testing pyramid

**Static/build:** types, lint, cargo fmt/clippy, dependency/security audit, generated manifest validation, DNR JSON schema/ID uniqueness, filter source license checks, deterministic compiler output. **Unit/property:** parser grammar, IR and normalization, precedence, rule ID collisions, domain suffix edge cases, settings migration. **Integration:** Chrome DNR interactions, worker restart, storage, CSS. **E2E:** launched Chrome extension, local fixture sites, real-world compatibility smoke (only permitted reproducible scenarios). **Benchmark:** compare against clean Chrome and other extensions under identical settings.

## 2. Deterministic fixtures

Local HTTP fixture server serves:
- advertiser host versus benign host, 1st-/3rd-party resources;
- normal and subdomain names (e.g. `ads.example.test`, `notads.example.test`);
- allow/exception/important precedence;
- CSS banner, innocuous sidebar and forms;
- SPA mutations and dynamic ad elements;
- cross-origin iframe and service-worker initiated fetch;
- login, search, form submit, navigation, checkout-mimic (no payment);
- invalid oversized remote filter data (local test endpoint only).

No E2E dependence on the changing live YouTube/Facebook UI for release gating.

## 3. Traceable test cases

| ID | Requirement | Stimulus | Expected |
|---|---|---|---|
| TC-NET-001 | BR-01 | Known ad URL | Blocked by DNR |
| TC-NET-002 | BR-01 | Same path on benign host | Not blocked |
| TC-NET-003 | BR-01 | Allow vs block collision | Chrome-tested expected precedence |
| TC-NET-004 | BR-01 | Subresource/iframe/service-worker request | Expected per initiator/resource semantics |
| TC-COS-001 | BR-02 | Generic ad banner | Hidden without page breakage |
| TC-COS-002 | BR-02 | Legitimate page sidebar | Remains visible |
| TC-COS-003 | BR-02 | Dynamic DOM insertion | Processed within bounded work |
| TC-COS-004 | BR-02 | Site allowlist and reload | Ad styles excluded; unrelated UI intact |
| TC-STATE-001 | BR-03 | Site allowlist on/off | Effective state follows settings |
| TC-STATE-002 | BR-03 | Global pause | DNR and cosmetics both inactive |
| TC-STATE-003 | BR-03 | Chrome restart | State reconstructed correctly |
| TC-STATE-004 | BR-03 | Worker suspension | Native protection persists |
| TC-STATE-005 | BR-03 | Uninjectable page | Unsupported shown, not false Active |
| TC-LIST-001 | BR-05 | ABPVN pinned fixture | Rules compiled and attribution recorded |
| TC-LIST-002 | BR-05 | Unsupported source constructs | Diagnostic skip and source location |
| TC-LIST-003 | BR-05 | Source content changes | Deterministic lock/hash check |
| TC-FAIL-001 | BR-06 | Invalid update | Old active rules unchanged |
| TC-FAIL-002 | BR-06 | Quota exceeded | Error and rollback |
| TC-FAIL-003 | BR-06 | Worker dies mid-update | Journal reconciliation |
| TC-FAIL-004 | BR-06 | Corrupted settings | Safe recovery and UI warning |
| TC-PERF-001 | BR-07 | Idle baseline | Incremental CPU/memory bounded |
| TC-PERF-002 | BR-07 | Browser startup | No unnecessary WASM startup |
| TC-PERF-003 | BR-07 | 10k/100k/500k rule compilation | CPU time, RSS, throughput |
| TC-PERF-004 | BR-07 | DOM mutation load | No unbounded rescans/long tasks |
| TC-PERF-005 | BR-07 | Web fixture page load | LCP/TBT/resource bytes compared |
| TC-SEC-001..007 | BR-04 | As in security document | All applicable gates pass; TC-SEC-004 and 007 apply to P1 download/scriptlets |

Additional cases and P1 tests are specified in [11-implementation-contracts.md](11-implementation-contracts.md). Run Chrome-specific acceptance separately from Chromium automation.

## 4. Metrics and definitions

**Recall** = correctly blocked ads / all labeled network ad cases in a frozen corpus defined *before* compiling, independent of compiler support. Report all unsupported-but-relevant cases as misses; separately report a DNR-representable subset and cosmetic recall. **False positive rate** = incorrectly blocked benign cases / all labeled benign cases. Do not count unobservable server-side video ads in an asserted DNR capability metric. Separately report cosmetic false hides, scriptlet breakages, allowed requests and sample size.

**Performance:** p50/p95 popup open latency, added CPU time per navigated page, idle CPU delta, extension/background memory footprint, JS long tasks, startup penalty, total downloaded bytes, LCP/TBT. Use at least 30 independent runs per configuration for p95 reporting on a specified machine/Chrome build; report median, p95, confidence considerations and warm/cold cache; randomize run order.

Candidate gates (adjust after baseline and document rationale):
- 100% pass on mandatory deterministic P0 fixtures (including all known false-positive regression cases).
- No critical breakage on the frozen compatibility suite.
- No unexpected outbound telemetry / remote code.
- Parser/compiler determinism 100%; unsupported rule count and semantics reported.
- Target recall >=95% and benign false-positive rate <=0.5% on the frozen, labeled DNR-representable corpus (with overall recall reported separately); never claim web-wide coverage.
- Target popup open p95 <300 ms on reference hardware; target idle incremental CPU <0.5 percentage points (measurement uncertainty must be reported).
- Target extension package under 10 MiB unless filter data/compression tradeoffs justify otherwise.

Gates are proposals, **not verified measurements**.

## 5. Performance experiment protocol

Compare: (A) clean Chrome, (B) Clear Web, (C) uBlock Origin Lite (where available) and (D) another established blocker. Control browser build, profile, OS, cache, network throttling, extension list, filter source versions, browser startup and disabled browser optimizations. Attribute requests/CPU at browser and extension scope where possible. Use data/plots generated automatically by CI or local harness; no invented performance numbers.

Rust decision test: compare identical source fixtures using TypeScript compiler, Rust-native compiler and Rust/WASM compiler including serialization, JS→WASM bridge, module load, retained memory, output semantics and binary size. Runtime WASM is accepted only if net user-perceived benefit exceeds complexity and startup cost.

## 6. CI quality gates

```text
docs/lint + links + requirement traceability
       ↓
TS typecheck/lint/unit    Rust fmt/clippy/unit
       ↓                         ↓
         deterministic compiler fixture tests
                          ↓
               WXT build + manifest audit
                          ↓
           Chrome integration/E2E fixture tests
                          ↓
        security egress + dependency + license gates
                          ↓
               benchmark regression report
                          ↓
                versioned release evidence
```

Use test artifacts to retain logs, screenshots of failures, diffs, compiled rule report, Chrome version and per-test evidence. A green unit test run alone is not evidence of filtering accuracy.
