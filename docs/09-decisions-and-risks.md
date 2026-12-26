# Architecture Decisions, Risks and Open Questions

## Accepted decisions

### ADR-001 — Chrome only, Manifest V3

**Decision:** Target desktop Google Chrome extension with MV3. **Why:** user explicitly requests Chrome; simplifies testing and packaging. **Consequence:** Chrome DNR limits apply and a regular extension cannot perform arbitrary synchronous network interception.

### ADR-002 — Native network filtering, not per-request WASM

**Decision:** DNR owns network blocking. **Why:** Chrome native engine evaluates installed rules even when extension service worker sleeps. Rust/WASM cannot replace browser DNR for generic request interception under standard permissions. **Consequence:** custom filter constructs must be lowered or declared unsupported.

### ADR-003 — Rust build-time compiler, WASM optional

**Decision:** Rust CLI for reproducible source transformation in CI; optional Rust/WASM on updates only after benchmark. **Why:** optimize heavy parsing without slowing normal navigation. **Consequence:** two build toolchains but no guaranteed WASM runtime complexity.

### ADR-004 — Minimal permissions, no backend or telemetry

**Decision:** stored preferences local, no user account. **Consequence:** no cross-device sync; broad host permission justification still required for general-purpose cosmetics.

### ADR-005 — Packaged safe scriptlets only

**Decision:** no remotely hosted executable code and no unrestricted user JS. **Consequence:** some anti-adblock patterns cannot be supported without versioned extension updates.

### ADR-006 — Static bundled baseline before remote update

**Decision:** baseline generated at build time; runtime remote filter updates are P1. **Why:** quota/safety/policy constraints and deterministic MVP. **Consequence:** ordinary bundled filter revisions require extension release.

## Risk register

| Risk | Impact | Mitigation / gate |
|---|---|---|
| DNR quota prevents requested rule activation | High | Separate static/dynamic budgets, handle API refusal, actionable UI, CI against target Chrome |
| ABP syntax loses meaning in conversion | High | Compatibility matrix, conformance fixtures, skip reporting |
| Site allowlist fails in nested frames or service workers | High | Request/initiator coverage tests, explicit unsupported cases, truthful status |
| Remote filter list changes unexpectedly | High | Pinned source hashes, review + staged updates, last known-good |
| Filter copyrights/redistribution unclear | High | License inventory and legal review before bundling |
| MAIN-world scriptlet breaks sites | High | packaged audit, strict domain targeting, off by default until tested |
| False positives on login/checkout/media | High | compatibility suite and fast per-site recovery |
| Rust/WASM adds startup and package overhead | Medium | default no WASM, performance gate |
| Malicious DOM/rules cause high CPU/memory | High | bounded selectors/observers, parser/resource caps |
| Browser/store policy changes | High | release-time official doc checks; reserve fallback behavior |
| Users misinterpret counters | Medium | avoid unsupported exact counters and saved-data metrics |
| Unreliable public-site E2E | Medium | local deterministic fixtures; external smoke only |

## Implementation choices and empirical gates

1. **Minimum Chrome version:** 121 (API baseline); test current Chrome Stable before release. Raise minimum only through an explicit ADR.
2. **Filter license compatibility:** EasyList/EasyPrivacy/ABPVN and any AdGuard/Brave library redistribution must be checked against exact current licenses.
3. **Native compiler strategy:** implement a bounded Rust compiler for the contract in 10; evaluate existing engines only as conformance/reference candidates. Adopt a dependency only with measured coverage and license evidence.
4. **Permissions:** choose `declarativeNetRequest`, `storage`, HTTP(S) host access; test withheld permissions. No extra production privileges without feature justification.
5. **Enable/disable semantics:** use persistent dynamic pause guard and main-frame site exemptions specified in 11. Validate through actual Chrome fixtures; do not release on failure.
6. **Custom rule support (P1):** use the restricted grammar and limits in 11; conformance required before UI shipping.
7. **Runtime WASM (P1):** only if benchmark beats TypeScript including cold start and bundle footprint.
8. **Source update process:** static updates via package releases; P1 explicitly opted-in supplemental data-only downloads. Exact upstream revisions, redistribution terms and attribution remain M1/M6 gates.

## Evidence policy

Architecture choices reflect a proposal, not an implemented system. No capability or performance claim may be marked VERIFIED without a reproducible test and evidence. Re-check official Chrome documentation at feature implementation and release.
