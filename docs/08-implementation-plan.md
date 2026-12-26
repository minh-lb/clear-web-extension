# Implementation Plan — Design-first Milestones

## 1. Definition of ready (before writing functional code)

- Product scope and Chrome-only assumption approved.
- Each P0 requirement has a testable criterion and design component.
- For M0 foundation, no third-party data is needed. Before M1 bundling, confirm source license redistributability and pin exact revisions.
- Chrome MV3 API design baseline is 121; before M2, verify actual capabilities and permissions/CSP against target browser and fixtures.
- Initial fixture cases exist for network, cosmetics, allowlist and error recovery.
- Build-time Rust vs TypeScript baseline is measurable; no runtime WASM requirement imposed without evidence.

## 2. Milestones

| Milestone | Dependencies | Deliverables | Exit gates |
|---|---|---|---|
| M0 Project foundation | Docs approved | WXT/TS/Preact structure, Chrome manifest, pnpm/Cargo workspace, lint/test, CI | Builds unpacked Chrome extension; no unnecessary permissions |
| M1 Filter compilation | M0 | Source lock, Rust parser/IR, DNR compiler, static ruleset + provenance report | Golden fixtures + deterministic outputs + license checks |
| M2 Basic network protection | M1 | DNR adapter, enabled rulesets, service worker reconciliation | TC-NET and worker-lifecycle tests |
| M3 Cosmetic protection | M2 | Domain-aware CSS, early injection, pause/allowlist integration | TC-COS, false hide regression tests |
| M4 Product UX | M2–M3 | Popup, global/site toggles, settings, localization, recoverable errors | TC-STATE + accessibility checks |
| M5 Verification/release | M4 | Performance benchmarks, security/license audit, compatibility test suite, store package | P0 gates all met, README install guide and evidence |
| M6 P1 capability expansion | Stable MVP | Independently updated supplemental dynamic rules, rule editor, picker, advanced packaged scriptlets, diagnostics | TC-P1-001..009 and security/compatibility gates |
| M7 Optimize based on evidence | Benchmarks | Optional WASM compiler, indexing, incremental update | Measured improvement and no quality regression |

## 3. Implementation issue breakdown

- **FOUND-01** scaffold and generated manifest validation.
- **FOUND-02** typed browser adapter and storage migration.
- **FILTER-01** grammar/IR fixtures and canonicalization.
- **FILTER-02** filter source manifest and legal/provenance review.
- **FILTER-03** deterministic Rust CLI compiler and DNR lowering.
- **FILTER-04** DNR budget planner, conflicts/exceptions and unsupported rule report.
- **NET-01** static activation + observed state.
- **NET-02** global pause and site-scoped DNR exceptions.
- **COS-01** generic/domain CSS engine and lifecycle.
- **COS-02** site allowlist consistency and SPA navigation.
- **UI-01** popup status with pending/error states.
- **UI-02** settings, source visibility, accessibility, Vietnamese/English.
- **QA-01** local fixture server + Chrome Playwright E2E.
- **QA-02** performance comparison and resource budgets.
- **SEC-01** CSP/permissions/supply-chain/privacy review.
- **REL-01** unpacked extension, build archive, installation and release documentation.

Do not parallelize modules on undefined contracts. Finish IR and message interfaces before assigning compiler, DNR and UI work to different implementers.

## 4. Pull request workflow

1. Create issue with requirement IDs, scope, acceptance tests and non-goals.
2. Implement smallest vertical slice with tests and updated design when behavior changes.
3. Run static/unit/integration/E2E relevant to change, verify final diff.
4. Reviewer checks rule semantics, permissions, privacy, performance, docs and source evidence.
5. Squash merge after required checks pass. Never claim a benchmark without attached report.
6. Keep user-facing privacy/security documentation synchronized.

## 5. Release checklist

- [ ] Chrome unpacked build loads successfully on supported stable version.
- [ ] Bundled static rules pass schema, quota and golden behavior tests.
- [ ] Normal/paused/allowlisted/unsupported UI states truthful.
- [ ] No mandatory backend, telemetry or remote executable code.
- [ ] Chrome Web Store policy, filter redistribution licenses and NOTICE reviewed.
- [ ] Benchmark machine/environment reported and gates measured.
- [ ] Manual site compatibility and regression fixtures pass.
- [ ] Reproducible archive with package checksum, source revision and compiler report.
- [ ] Known limitations documented (server-side ads, YouTube, page restrictions).

## 6. Change control

Any new feature must add/modify BR/FR/NFR, architecture/technical contract, security review and verification case as needed. Unsupported assumptions must become an ADR/risk, never silently introduced as a dependency. Document ownership: product requirements before implementation; technical design before module work; test evidence before declaring complete.
