# Clear Web Extension — Documentation Index

Status: **Design baseline v1.1 (reviewed); development fixture implementation in stacked PRs; production not admitted** · Target: **Google Chrome, Manifest V3** · Updated: 2026-12-26.

## Read in order

| Document | Purpose | Implementer output |
|---|---|---|
| [01-product-requirements.md](01-product-requirements.md) | Business requirements, personas, scope, acceptance | Product backlog |
| [02-functional-specification.md](02-functional-specification.md) | Use cases, state transitions, observable behavior | Functional implementation |
| [03-architecture.md](03-architecture.md) | Components, trust boundaries, runtime and build paths | Modules and interfaces |
| [04-technical-design.md](04-technical-design.md) | Data models, algorithms, DNR compilation, APIs, failure handling | Core implementation |
| [05-ui-ux-design.md](05-ui-ux-design.md) | Popup/options screens, states, accessibility | UI implementation |
| [06-security-privacy.md](06-security-privacy.md) | Permissions, CSP, remote data, threat model | Security gates |
| [07-testing-verification.md](07-testing-verification.md) | Test matrix, fixtures, performance, acceptance gates | CI and release evidence |
| [08-implementation-plan.md](08-implementation-plan.md) | Dependencies, milestones, deliverable gates | Implementation issues |
| [09-decisions-and-risks.md](09-decisions-and-risks.md) | ADRs, known limitations, unresolved decisions | Decision log |
| [10-rule-contracts.md](10-rule-contracts.md) | Rule compatibility and transformation contracts | Compiler conformance suite |
| [11-implementation-contracts.md](11-implementation-contracts.md) | Concrete Chrome state, source and advanced-feature contracts | Implementation and release checklist |

## Development evidence

See [21-verification.md](21-verification.md) and [22-static-quota-evidence.md](22-static-quota-evidence.md) for verified fixture behavior, benchmark results and release blockers. Source admission audit: [20-source-audit-evidence.md](20-source-audit-evidence.md).

## Boundary

This documentation specifies a **Chrome-only extension**. Firefox, Safari, native messaging, cloud/backend, remote telemetry, ML classifiers and arbitrary user-authored JS execution are outside v1 scope. Chrome network request enforcement MUST use `chrome.declarativeNetRequest` (DNR). Rust's intended responsibilities are primarily build-time parsing and optimization; WASM is optional and MUST be justified by measurements.

## Notation / traceability

- **BR-** business requirements; **FR-** functional; **NFR-** nonfunctional; **SEC-** security; **TC-** tests; **ADR-** architecture decisions.
- **MUST** = release blocking; **SHOULD** = intended, deviations documented; **MAY** = optional.
- Examples with domains under `example.com` are nonproduction test fixtures.
- Design thresholds are targets, not measurements. See development evidence documents for measured fixture results and open release gates.
- Each implemented behavior MUST map: requirement → design component → test case → evidence.

## External authority

1. Chrome DNR: https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest/
2. MV3 lifecycle: https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle
3. Content scripts and execution worlds: https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts
4. Chrome Web Store remotely hosted code policy: https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code
5. Chrome extension security/CSP: https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure
6. WXT: https://wxt.dev/guide/essentials/config/manifest.html
7. Brave Rust engine (evaluation candidate): https://github.com/brave/adblock-rust
8. AdGuard filtering tools (evaluation candidates): https://github.com/AdguardTeam/tsurlfilter and https://github.com/AdguardTeam/ExtendedCss
9. ABPVN: https://github.com/abpvn/abpvn

Reverify API capabilities, quotas, extension store policies and third-party licenses against the release target, rather than treating these references or dates as permanently fixed.

Additional references: [Chrome storage](https://developer.chrome.com/docs/extensions/reference/api/storage/), [scripting](https://developer.chrome.com/docs/extensions/reference/api/scripting/), [tabs](https://developer.chrome.com/docs/extensions/reference/api/tabs/), [Playwright extensions](https://playwright.dev/docs/chrome-extensions), [EasyList licensing](https://easylist.to/pages/licence.html).
