# Clear Web Extension Implementation Plan

> Implement in milestone order using test-first changes and review gates; see the approved design baseline v1.1.

**Goal:** Implement all P0 and P1 functionality, with optional WASM only if the measured gate warrants it.
**Architecture:** Chrome-native DNR, offline Rust compilation, gated isolated-world cosmetics, durable single-writer TypeScript coordinator, Preact UI.
**Tech stack:** Chrome MV3 >=121, WXT, TypeScript, Preact, Tailwind CSS, pnpm, Rust, Vitest, Playwright.
**Spec:** docs/01–11; the normative contracts are docs/10 and 11.

## Review focus
- Rule exceptions, unsupported modifiers and source ownership must never silently widen blocks.
- Pause must survive worker restart and static-list reset; site exemptions must match only intended top-level hosts.
- Journal recovery must not discard controls or report success on partial writes.
- Untrusted filter data and content messages cannot execute arbitrary code or access privileged operations.
- Branded Chrome, actual list licensing and benchmark evidence are distinct release gates.

## Milestones
- [ ] FOUND-01: generated WXT manifest checked by a failing manifest audit test; minimal popup/options/background/content entrypoints; build/typecheck/CI.
- [ ] FOUND-02: `SettingsV1`, `Request`, `Result`, canonical hostname, revision validation, storage migration and sender authorization tests in `apps/extension/lib`.
- [ ] FILTER-01..04: pin source commits and license evidence before bundling; Rust `filter-cli compile --lock ... --target chrome121 --out ...`, deterministic golden rule IDs, diagnostics, safe exception handling, three independently enabled source partitions, quota and provenance tests.
- [ ] NET-01..02: serialized coordinator and journal, DNR controls at priorities 1000/2000, readback, rollback and restart tests; eight source combinations and host boundary tests.
- [ ] COS-01..02: domain-indexed CSS with source exceptions, sender-derived policy, invalidation, reload and page restore; isolated document-start tests.
- [ ] UI-01..02: accessible bilingual popup/options with actual state, source and site controls, errors and reload instructions.
- [ ] QA-01..02, SEC-01, REL-01: test each trace ID against fixtures, browser lifecycle, permission/egress review, frozen 30-run performance protocol, artifact checksum/install guide. Do not certify unrun branded Chrome or license gates.
- [ ] M6: source-owned supplemental data with rollback, validated custom rules and picker, bounded procedures, audited packaged scriptlets and local diagnostics; TC-P1-001..009.
- [ ] M7: compare native/TS/WASM only if warranted; no runtime WASM without evidence.

Each milestone starts with regression/contract tests, runs relevant unit/build/real Chromium tests, updates traceability and records outstanding release gates. Merge only on green exact-head CI and review; no store publication by default.
