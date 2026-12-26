# Static expansion and coverage status (development)

The compiler fixture now has three ad-core rules (including all allow exceptions) and one independent optional block. The manifest and runtime use a single registry derived from the compiler report; optional rulesets start disabled. The package test verifies group counts against actual JSON and the guaranteed core budget.

Startup/upgrade first attempts the committed selection and expansion. On a quota or atomic static-set rejection, it reconciles core-only and reports missing group IDs as partial coverage. An explicit source enable attempts both that source's core and expansion atomically; quota or browser rejection preserves the previous selection. Unrelated control mutations retain the actually available optional groups, so pause, site exemptions, personal rules and disable operations remain operable during degraded coverage. Readback mismatch is a transaction failure, not a quota fallback. Document policy may still apply the committed cosmetic/core policy when **only** expansion is unavailable; any unexpected mismatch suppresses cosmetic effects. UI counts cores, not groups, and labels missing expansion.

Test cases cover quota preflight, startup race, explicit enable failure and rollback, retained master guard, and reinitialization with restored quota. Native fixture checks both ads groups, pause and all eight three-source combinations against network and CSS ownership. Fake quota tests model API failures; the real browser runs a tiny fixture, not a 30,000+ rule pressure test.

## Previous measured benchmark

PR #11 exact head 9fa08a1ab0a25d3cb8c5038e40b21703a404525f, [CI 51927043443](https://github.com/minh-lb/clear-web-extension/actions/runs/51927043443), Chromium 161.0.8219.4, 30 fresh-profile pairs, synthetic local page.

| Metric | Clean p50/p95 | Extension p50/p95 |
|---|---:|---:|
| Startup (ms) | 250.5 / 285.1 | 255.5 / 272.8 |
| Navigation (ms) | 52.3 / 61.2 | 68.8 / 97.7 |
| Load event (ms) | 40.9 / 54.1 | 57.9 / 78.5 |
| Renderer task time (ms) | 23.2 / 31.1 | 26.9 / 39.5 |
| Popup document ready (ms) | n/a | 92.5 / 101.4 |
| Decoded page payload bytes | 45,424 / 45,424 | 12,639 / 12,639 |

All 30 extension samples blocked the synthetic ad and retained both benign scripts. Payload reduced 72.2%; navigation became slower in this fixture. CPU and summed process RSS are whole-browser estimates (shared memory can be counted more than once), not extension attribution. Raw samples and development archive: [artifact 17904241097](https://github.com/minh-lb/clear-web-extension/actions/runs/51927043443/artifacts/17904241097). This is not real-site performance or production admission evidence.

Release still blocked by real source exception semantics, redistribution/license review, native large-rule quota pressure, full representative site corpus including cross-source conflicts, large supplemental staging and branded Chrome Stable testing. Do not treat fixture pass as production completeness.
