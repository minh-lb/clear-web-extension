# Functional Specification

## 1. Concepts

- **Protection mode:** global `enabled | paused`.
- **Site setting:** `protected | allowlisted`, keyed by canonicalized hostname; optional includeSubdomains.
- **Filter list:** `bundled | user-enabled remote`, with version, enabled, update status.
- **Effective protection:** derived from global mode, site scope, available permission and loaded rule activation; not merely a UI preference.
- **Rule status:** `active | skipped-unsupported | skipped-quota | invalid | failed`.

## 2. Functional scenarios

### FR-01 On install and browser restart

1. Chrome loads packaged static DNR rules independently of any service-worker lifetime.
2. Content-script styling applies on supported pages as early as feasible.
3. Service worker wakes for configuration/commands; it MUST NOT be relied upon for persistent in-memory protection.
4. Options and popup read stored preferences and actual DNR enabled rulesets.
5. If configuration schema changes, migration is idempotent and has rollback/recovery behavior.

**Errors:** bad storage falls back to safe defaults with visible warning; invalid bundled rules MUST fail build/release.

### FR-02 Pause globally

- Clicking global toggle begins a durable transaction and reconciles a persistent highest-priority dynamic allow guard plus cosmetic/scriptlet behavior. Static list selection is independent of pause; see [11](11-implementation-contracts.md).
- Popup shows `Applying`, `Paused`, `Active` or `Error` based on resolved operations.
- A paused state MUST survive restart and extension update.
- Existing page resources already loaded cannot be unrequested; a reload may be required.
- If quota or update failure prevents pause/resume consistency, report partial state and retry safely.

### FR-03 Allowlist website

- Show effective hostname from active tab URL, only for supported http/https pages.
- On user command, normalize hostname (URL parser, lowercase, IDNA/punycode by browser URL); reject unsupported schemes and malformed values.
- Create a persistent DNR `allowAllRequests` rule per site, matching only `main_frame`. Use exact-host regex or explicit subdomain scope per [11](11-implementation-contracts.md). Require full reload for the frame-hierarchy decision; do not claim unrelated background request coverage.
- Cosmetic and scriptlets must also respect the allowlist; messaging is used to stop ongoing DOM monitoring, undo reversibly applied styles where possible, and request reload when necessary.
- Website-specific setting overrides list defaults; no unscoped global bypass due to an allowlist bug.
- Deletion restores protection; UI displays real status.

### FR-04 Load and apply cosmetic filters

- Parse domain and generic CSS selectors from supported source syntax.
- Start a bundled isolated-world bootstrap at `document_start`; apply generic and applicable domain CSS only after effective-state response confirms enabled sources and protected top-level site. No ungated manifest CSS. MVP cosmetic filtering is top-frame only; P1 subframe support must honor top-level decision.
- Ignore and report invalid or unsupported selector grammar; avoid pathological selectors.
- Do not monitor DOM for CSS-only filters.
- Site rule enable/disable must not leave permanent mutations across SPA navigation or tab changes.

### FR-05 Filter selection and update

- MVP ships versioned, **build-time compiled** filters; list selection switches packaged DNR rulesets only when the list maps to a bundled ruleset and quota allows.
- P1: external lists are downloaded as text/data via HTTPS using specifically required host access; validate content type, byte limit, checksum/provenance where available, syntax and quota; compile into an independently owned supplemental dynamic block/allow set only. Bundled baseline is updated through extension releases; dropping a remote rule cannot remove a bundled block.
- Never interpret remote filter text as JS, HTML, WASM or executable rule payload.
- DNR update uses staging + journal: snapshot the source's owned IDs/data; replace in one atomic updateDynamicRules call; verify; rollback on cross-API/storage failure. Never overwrite pause/allowlist rules.
- Static rulesets cannot be rewritten by downloading new static JSON at runtime; shipping a new packaged static ruleset requires a store update.
- Update schedule is optional and should use `chrome.alarms`, not background polling.

### FR-06 Custom rules (P1)

- User may add a restricted URL-pattern block/allow rule and scoped CSS selector rule.
- Validate grammar, precedence, hostname, size and quota before activation.
- Show preview and affected scope; delete restores previous behavior.
- No arbitrary JavaScript in custom rules.
- Log failed rule validation locally without URL query strings or full paths.

### FR-07 Element picker (P1)

- User explicitly activates selection on a supported tab.
- Highlight hovered element, generate proposed CSS selector and preview affected nodes.
- Apply only after confirmation, scope to current hostname by default.
- Cancel removes overlays and makes no persistent change.
- Avoid intercepting passwords, forms and cross-origin iframe contents.

### FR-08 Advanced packaged scriptlets (P1)

- Scriptlet catalog is bundled, audited, versioned and explicitly selected by supported rule IDs.
- Run at `document_start` only where relevant; isolated world unless a tested, strictly scoped MAIN-world requirement exists.
- MAIN-world script cannot assume extension API access; content scripts and background communicate only through validated messages.
- Per-site disable, error isolation and rollback policy required.
- No remote arbitrary source execution or `eval`.

### FR-09 Statistics and diagnostics (P1)

- Display only counters that can be substantiated. DNR match/debug exposure has API, permission and runtime limits; production per-request exact observation must not be assumed.
- Alternative: count locally known rule activations or recorded bounded events and explicitly label **not equal to actual blocked requests**.
- Diagnostic view surfaces skipped rules, quota, load version, stale source and limited request evidence.
- No history retention by default; optional locally stored aggregated diagnostics require bounded retention and purge controls.

## 3. UI states

| Trigger | Pending | Success | Failure |
|---|---|---|---|
| Open popup | Loading | Active/Paused/Unsupported site | Unavailable |
| Global toggle | Applying | Reconciled status | Error with retry |
| Site allowlist | Applying | Allowlisted/Protected | Revert displayed state |
| List toggle | Validating | Enabled/Disabled | Quota/unsupported error |
| Update lists | Downloading → compiling → activating | Updated timestamp | Kept previous version |
| Custom rule | Validating | Active | Error + original text preserved |

## 4. Supported URL and navigation

Scope: http(s) documents only; exclude Chrome internal pages, Chrome Web Store restricted pages, extension pages and other non-injectable contexts. Handle same-document SPA navigation and full reload. Protected subframes require explicit test coverage; third-party frame rules can differ from top-frame site exceptions.

## 5. Traceability

| Requirement | Design | Required tests |
|---|---|---|
| BR-01 | DNR adapter, compiler | TC-NET-001..004 |
| BR-02 | Cosmetic engine | TC-COS-001..006 |
| BR-03 | Protection coordinator | TC-STATE-001..008 |
| BR-04 | Security boundary | TC-SEC-001..007 (P1 download/scriptlet cases at P1) |
| BR-05 | Filter source manifests | TC-LIST-001..003 |
| BR-06 | Safe update transaction | TC-FAIL-001..005 (remote-specific cases at P1) |
| BR-07 | Benchmark harness | TC-PERF-001..005 |
| BR-08 | Architecture, reproducible build, CI | TC-BUILD-001..003 |
| BR-09 | Source manager, quota planner (P0/P1) | TC-LIST-004..006, TC-P1-001..003 |
| BR-10 | Custom rules and picker | TC-P1-004..006 |
| BR-11 | Diagnostics | TC-P1-009 |
| BR-12 | Procedural engine and scriptlets | TC-P1-007..008 |
| NFR-01..08 | Quality attributes | TC-NET, TC-COS, TC-STATE, TC-PERF, TC-SEC, TC-BUILD, TC-UI suites |
