# Implementation Contracts — Chrome MV3

Status: reviewed design; no implementation, browser benchmark or license audit result claimed. This document fixes the normative choices for the MVP and specifies P1 contracts. It complements the functional specification, technical design and rule grammar.

## 1. Browser baseline and budgets

Minimum Chrome 121; target current desktop Chrome Stable on macOS, Linux and Windows where available. No use of API properties added after minimum version without a feature test and fallback. CI pins toolchain and Playwright Chromium versions; release QA separately records the actual branded Chrome version. Chrome limits below are documented API behavior, not test results.

| Budget | Chrome baseline | Clear Web policy |
|---|---|---|
| Static rulesets | 100 declared / 50 enabled; 30,000 rules guaranteed across enabled rulesets | Three mandatory core packages within guaranteed 30,000 combined; additional per-source expansion only if actual quota permits |
| Dynamic | 30,000 total safe rules since Chrome 121; 5,000 unsafe within total | Block/allow/allowAllRequests only; reserve 2,000 slots for controls and future custom rules, supplemental source total <= 28,000 |
| Session | 5,000 | P0 unused |
| Regex | Separate quotas of 1,000 by Chrome rule type; compiled regex must fit Chrome's limit | P0 no source regex; max 500 saved site exceptions, exact-host regex validated individually; reserve remaining capacity |
| Source input | Product limit, not Chrome | 20 MiB decoded/source; 32 KiB/line; up to 500,000 source rules; budget and timeout checks before compilation |
| Persistent settings | Product limit | max 500 sites, max 500 P1 custom rules; no URLs or document history in storage |

Use getAvailableStaticRuleCount(), getEnabledRulesets(), getDynamicRules(), documented constants and isRegexSupported(). At runtime never assume excess global pool is available. A failed enable leaves existing selection intact; optional expansion failure produces a Partial coverage status with specific source. Core selection must fit the guaranteed budget. Use source partitions whose combined exceptions and blockers preserve semantics. If source coverage is insufficient within budget, report dropped rules and adjust partition/coverage strategy before release; do not silently prune allows. Chrome version changes and reactivation can reduce quota.

## 2. Source registry and build artifacts

| Source ID | Candidate upstream | Category/default |
|---|---|---|
| ads | https://github.com/easylist/easylist (EasyList) | Network ads + cosmetics / ON |
| privacy | Same upstream (EasyPrivacy) | Trackers / ON |
| vn | https://github.com/abpvn/abpvn (ABPVN) | Vietnamese supplement / ON |

Pin exact source commit, constituent paths, SHA-256, license texts, attribution and inclusion graph. EasyList upstream publishes licensing choices at https://easylist.to/pages/licence.html; independently confirm terms for all actual included inputs (including ABPVN). Do not select an extension code license or assert redistribution approval without owner/license review. No unpinned include/fetch directives at compiler runtime. If legal clearance fails, M1 cannot bundle that source; escalate substitution rather than mislabeling a fallback.

Compiler executable contract (names illustrative, arguments/outputs normative):
- `filter-cli compile --lock filters/sources.lock --target chrome121 --out generated/`: reads already fetched and verified inputs from the local build workspace (fetch is separate); exits nonzero on invalid lock, unexpected unsupported drift, ambiguous exception scope, impossible core budget or invalid artifacts.
- Outputs per-source core/optional static JSON, a per-source cosmetic selector index, source/line→rule mapping, manifest fragment and compilation report (counts per category, reason, source revision/hash, compiler version, exact artifact sizes).
- Same inputs/options/tool version yield byte-identical artifacts; no timestamp in content hash. Each DNR ID is positive and unique within its ruleset. Hash canonical semantics, collision-resolve deterministically, emit sorted IDs; never promise IDs remain unchanged across source reorganization.
- Source toggle enables core and requests optional expansion; an explicit toggle failure preserves the previous selection and reports quota error. Initial/upgrade reconciliation can retain core and flag unavailable expansion as partial. Source toggle disables all its groups and cosmetic ownership in one coordinator transaction. Duplicates across sources may remain in P0; disabling one does not disable another. Report cross-source duplication and verify all eight P0 source combinations including cross-source exception conflict. Invalid or unsupported rule diagnostics include reason and line, not only counts.

Build updates: scheduled maintainer workflow may propose a PR with new pins/compiled coverage/regression evidence; no auto-publish. Release new packaged static rules only after checks. Extension runtime does not fetch the bundled sources. P1 can opt into separately labeled supplemental sources, updated at most daily or manually (see §6).

## 3. DNR precedence, controls and scope

| Priority | Purpose | ID ownership |
|---:|---|---|
| 100 | Supported ordinary source block | Static per ruleset, or independently owned P1 dynamic source |
| 200 | Supported ordinary source allow | Same source ownership |
| 210 | Bounded source document/frame exemption ([ADR 23](23-document-exemption-contract.md)) | Core source ownership |
| 300 | P1 explicit user block | Dynamic custom |
| 400 | P1 explicit user allow | Dynamic custom |
| 1000 | Site exception (allowAllRequests) | Persistent dynamic site rules |
| 2000 | Master pause (allow) | Persistent dynamic control |

Dynamic ID ranges: 1 global guard; 1000–1999 site exceptions; 2000–2999 custom rules; >=10000 supplemental data rules. Store assigned IDs durably with the owning site/custom/source record; reserve IDs 2–999 and 3000–9999. IDs are unique across the entire dynamic ruleset. Static IDs only need uniqueness within each static ruleset. Do not rely on order across identical-priority rules. No header mutations, redirects, main-frame blockers or unsupported important rules in P0/P1 compiler subset. Any future action/priority addition must preserve control precedence and update tests.

The paused mode installs dynamic rule ID 1 with action allow, priority 2000, and condition containing an explicit resourceTypes list covering every type used by emitted filtering rules (including main_frame and all supported subresources, per 10). No URL/domain condition. On resume remove ID 1 only. Keep source selections and site exceptions intact; inspect actual guard state via getDynamicRules. Native DNR remains active for bookkeeping, but our block actions cannot win against the guard. It is this extension's pause, not a promise about Chrome or other extensions. Dynamic guard persists across session and package updates; unlike the guard, the active static selection resets on package update. Reapply desired list selections on startup/onInstalled and reconcile. Disabling a static group could briefly reactivate it during upgrade; do not describe zero-gap per-list selections across updates as guaranteed.

Site allowlist is a **top-frame** exemption. Exact hostname by default; subdomains opt in. Parse hostname as ASCII URL hostname; lowercase, strip a single terminal DNS root dot for canonical comparison, reject credentials, wildcards, ports in manually entered hostname and malformed input. For MVP accept DNS hostnames (including localhost), not IP literals or public suffixes alone; show unsupported site-scope control with global pause available. Validate candidate against a pinned public suffix dataset for suffix scope, or reject suffix scope until validated. Generate exact-host regex from escaped canonical host; anchor scheme and authority, optional DNS root dot and numeric port, then authority terminator/end. Confirm with Chrome:

```json
{"id":1000,"priority":1000,"action":{"type":"allowAllRequests"},"condition":{"regexFilter":"^https?://example[.]com[.]?(:[0-9]+)?(/|$)","resourceTypes":["main_frame"]}}
```

Subdomain-inclusive rule uses the same action and resourceTypes with requestDomains ["example.com"] (Chrome includes domain descendants). Validate hostname boundary, port, case, normalized input, credential URLs, public suffix, IDN and trailing-dot behavior. Reject any candidate that cannot meet exact scope with the target browser rather than broaden it. No generic initiator allow rule, since that would exempt an allowlisted domain embedded in another top-level page. The frame-hierarchy decision follows Chrome's matching semantics. On create/delete, show "Reload to apply" in affected tabs; no claim existing frame exemptions have been removed until navigation. Independent service-worker/background requests outside that hierarchy, cross-extension interference and non-HTTP(S) documents are explicitly outside the site guarantee.

## 4. Transaction and settings contract

Persist a single committed SettingsV1 object plus a small journal: { transactionId, expectedRevision, oldSettings, candidateSettings, oldDnrFingerprint, desiredDnrFingerprint, phase }. Store large P1 candidates in IndexedDB, referenced by immutable checksum; never store full browsing URLs. Add `siteRuleId` and, for P1, custom/source ownership map to versioned settings. Record pending intent before touching Chrome APIs. Register service-worker listeners synchronously at evaluation, await one initializer before handling commands, restrict local storage access to TRUSTED_CONTEXTS, use one serialized mutation queue. Request IDs dedupe retries; expectedRevision rejects stale writes.

1. Authorize message and validate input; calculate candidate and quota. If stale, return REVISION_CONFLICT with refresh requirement.
2. Write durable journal phase prepared. For site/global control mutations, update only owned dynamic IDs using one `updateDynamicRules` call. For list mutation use one `updateEnabledRulesets` call (plus P1 source mutation if relevant).
3. Read back effective DNR state; reconcile document policy against the same revision. Commit candidate settings with incremented revision and completion marker; remove journal after commit. If a storage write fails, restore prior DNR state from journal; if rollback fails, keep journal plus Partial/Error and tell user what succeeded.
4. Send policy invalidation to matching existing tabs; clear owned CSS immediately on pause where reachable. Global changes report reload when resources were previously blocked. Site changes always require reload. A missing/unreachable content script is not a successful cosmetic update: show reload required. Do not auto-reload.
5. On service-worker wake, startup or update, check journal and actual browser state. If committed candidate revision matches durable state, finish reconciliation/cleanup; otherwise restore old committed state or complete the previously recorded transaction according to verified fingerprints. Replay is idempotent, choosing committed settings as truth. Retain guard if previous committed state was paused; never remove it just because settings migration is pending. If committed settings are corrupt, preserve observed user pause/allow controls where possible; surface recovery rather than silently clearing preferences.

Cross-API DNR + storage changes are not one atomic transaction. Only single updateDynamicRules or updateEnabledRulesets calls are atomic individually. Recovery tests inject failure before/after each phase. Chrome may suspend before tab messages; existing content scripts re-request policy on page lifecycle or explicit invalidation, not a polling loop. Store one bounded last operation record for idempotent duplicate result. Do not retain navigation history.

## 5. Document and UI lifecycle

P0 content bootstrap is packaged, ISOLATED, top-frame, document_start. It sends GET_DOCUMENT_POLICY once; background derives top frame from sender.tab/frameId, documentId and actual tab URL. This returns { revision, effectiveMode, enabledSourceIds, cosmeticSelectorGroups } for this document only (no full allowlist). Verify sender tab still has the expected top-level origin; reject stale documents/unsupported scheme. On timeout/error, skip cosmetics and show partial on popup where observable; network baseline remains independently active. Do not inject unconditional CSS or block layout awaiting worker. Avoid payload bloat by pre-indexing selector buckets at build time, returning only applicable selectors, caching by *source revision + hostname* in worker memory (bounded 100 entries LRU, invalidated on changes, no durable history). No querySelectorAll scans for CSS-only filtering.

Document applies one owned style element (using textContent, validated selector declarations) per revision; feature-detect CSS support, drop invalid selectors with diagnostics; fallback to bundled scripting.insertCSS/removeCSS only if an ADR and permission change are justified by site CSP tests. Apply deterministic exclusion of matching #@# exceptions before rendering CSS, not a later destructive mutation. On invalidation, remove owned style and request current revision; ignore late response from an older revision. On same-document SPA navigation hostname does not change; CSS automatically matches new elements, no observer required. On page restore (pageshow persisted) re-fetch policy once. P1 frame-specific CSS only after top-frame policy is proven and allFrames behavior validated. Operational budgets: max 8,000 active selectors or 256 KiB CSS per document (truncate only with explicit partial coverage); baseline target p95 <= 10ms own bootstrap CPU excluding async wait, no long task due to extension. Calibrate on reference hardware.

Popup reads active tab URL via matching host permission, then GET_STATUS. Mutations from verified popup/options extension page origin only. Content scripts may ask policy; cannot mutate storage/DNR. Return status split into desired preference, actual network status, document status (active/paused/unknown/reload required), source coverage and revision. Status text must not claim exact per-request coverage. No broad browsing-history permission. Defaults: master ON, all three requested sources ON, dark/light follows system, language browser locale if vi/en else English; user choice persisted. Options manages entries, list toggles and About (versions/licenses). No extra decorative counters.

## 6. P1 capability contracts (after P0 gates)

| Module | Input / algorithm | Lifecycle / safe failure |
|---|---|---|
| Supplemental source manager | User opts into curated HTTPS source, network block/allow subset only; no custom URLs in v1. Resolve pinned origin and path, reject redirects, cap decoded bytes/line/count, 30s timeout; compile with bounded TS implementation first or measured packaged WASM | Single source-owned dynamic replacement, last known-good on validation failure. Sources are additive; a removed remote rule does not remove a static rule. Stale label, no secret polling; alarms only after opt-in, min 24h schedule |
| Custom network rules | User-entered domain-anchored or exact HTTP(S) URL patterns plus supported types; explicit confirmation for global scope; reject main-frame block, regex, arbitrary modifiers and unknown actions. Optional initiator suffix scope labeled as such, not top-level site exemption | Validate + dry-run, allocate custom IDs, atomic replacement; allow outranks block; master/site rules outrank both; quota failure keeps old state |
| Custom cosmetic rules / picker | Exact current-host CSS selector, <= 1024 chars, no arbitrary declarations, HTML or code. Picker offers escaped stable ID/class/tag selector, bounded preview of matches, scoped confirmation | No DOM mutation until preview; temporary owned overlay and escape/cancel cleanup; no password/form/body/root selectors, no cross-origin iframe inspection; delete restores normal display |
| Procedural engine | Versioned bundled AST for explicit named operations: select -> filter by normalized text/attribute -> hide. Domain allowlist required; reject unbounded regex, arbitrary predicates and selectors targeting critical controls | One observer per document, childList + subtree by default, minimal attribute filters only when required; coalesce changes, <= 200 nodes / <= 5ms each processing turn, max 2,000 pending nodes, yield/reschedule; overflow warn and stop advanced processing rather than full rescan; disconnect and undo on pause or navigation |
| Packaged scriptlets | Reviewed catalog with exact IDs, typed bounded arguments and explicit site matches. Only extension-release packaged configurations may select execution logic; no downloaded scriptlet instructions. Use ISOLATED by default; if MAIN justified, use audited packaged script and narrowly scoped registration at document_start | P1 scripting permission and store review; unregister/disable registration for subsequent documents and require reload of existing ones (unregister does not undo injected behavior). MAIN page may tamper; no privileged bridge/data, no eval or remote code. Run one time per document, catch exceptions, disable per site |
| Diagnostics | Count compiler output and supported sources; local aggregation by code/source, no visited URL | Optional Chrome DNR action-count badge only after validating metric semantics; label as Chrome action count, never ads/tracker breakdown or bandwidth saved. Exact matched-rule inspection limited to unpacked debug builds; production no debug feedback permission |

For scriptlets, registration exclusions, persistence and global pause must be preflight tested, including upgrade, nested frames and exact host scope; do not ship a scriptlet whose execution cannot be prevented on an allowlisted site. Initial MAIN-world support may be scoped to exact static host patterns and gated behind explicit opt-in. List toggles must also remove that source's cosmetic/procedural effects. Browser cannot reliably remove server-side ads; do not market this as full video-ad blocking. No ML/AI required.

Runtime WASM gate: benchmark compilation against the same semantic TS baseline, include download/parse/serialization/bridge/cold initialization. Adopt only if p95 compile time improves >=20% without memory or package regressions exceeding agreed budget and equivalent outputs; otherwise retain TS. Native Rust compiler remains build-time regardless. Never instantiate in each tab or per HTTP request.

## 7. Additional traceable verification

| Test ID | Scenario | Required expected result |
|---|---|---|
| TC-STATE-006 | Paused browser upgrade resets static sets | Persistent dynamic guard still wins; reconcile list preference on worker wake |
| TC-STATE-007 | Exact host vs subdomain/suffix/port/IDN; reload both directions | Scope matches selection, no exemption on unrelated top-level site; old document reports reload |
| TC-STATE-008 | Two concurrent commands with same revision | Exactly one commit, other conflict; retry idempotent |
| TC-FAIL-005 | Suspend before/after DNR call and storage commit | Replay journal; source rules/controls preserved; truthful status |
| TC-COS-005 | Paused startup and allowlisted first load | No unconditional CSS hides; no mutation observer in P0 |
| TC-COS-006 | Exception, source toggle, invalid selectors, page restore | Only owned active selectors applied; source exclusion honored; no CSS/HTML injection |
| TC-LIST-004 | All eight three-source enable combinations | Network and cosmetics follow selected ownership, cross-source exceptions tested |
| TC-LIST-005 | Static budget exhausted/extension reenabled | Guaranteed core activated; expansion failure reported; no silent false success |
| TC-LIST-006 | Source includes unsupported exception/badfilter | Suppress affected blocking scope or reject partition; report missed coverage |
| TC-BUILD-001 | Two clean pinned builds | Identical compiler artifacts; no unpinned network input |
| TC-BUILD-002 | Load unpacked package | No static-rule schema warnings, rule IDs collision-free, manifest audited |
| TC-BUILD-003 | License/provenance/NOTICE and package checks | Actual license evidence and attribution for every bundled input; release blocked if absent |
| TC-UI-001 | Keyboard, zoom, language, theme, error states | Accessible, translated, usable; no unsupported stats |
| TC-P1-001 | Supplemental refresh adds/removes a rule | Only source-owned dynamic rules replaced; static baseline/guards intact |
| TC-P1-002 | Quota, timeout, redirect, malicious payload | Prior active data intact; stale/error shown |
| TC-P1-003 | Source disable/enable and restart | Correct ownership and persisted state |
| TC-P1-004 | Custom rule precedence and validation | Exact defined priorities; malformed inputs rejected without mutation |
| TC-P1-005 | Custom rule quota and deletion | Unchanged active set on failure; delete removes only owned rule |
| TC-P1-006 | Picker cancel/confirm/reload | No persistence on cancel; valid scoped rule on confirmed save |
| TC-P1-007 | High mutation load, SPA, pause | Bounded work and observer count; no critical element hide; cleanup |
| TC-P1-008 | Scriptlet startup, allowlist, upgrade, malicious page | No execution outside approved scope; no privileged bridge; reload prompt for irreversible changes |
| TC-P1-009 | Production diagnostics/badge | No invented counters, no debug permission or visited-site telemetry |

Run deterministic Playwright E2E with bundled Chromium persistent context and distinct temporary user-data dirs; each scenario in a separate test file with steps/assertions. Do not presume production Google Chrome accepts command-line extension sideload (Playwright documents Chrome/Edge restrictions). On branded Chrome Stable perform developer-mode Load unpacked smoke, permissions UI, page-load/allowlist/reload, upgrade and service-worker lifecycle checks. Record actual browser/version, build hash, logs and screenshots/video where useful. Chromium E2E alone is not branded-Chrome signoff. Validate candidate thresholds in 07 with frozen corpus, hardware and run protocol; no measurement claims until execution.

## 8. Design review verdict

Ready to start M0/M1 implementation in dependency order, not ready to publish. Mandatory empirical gates remain: exact source licensing and pinned artifacts, measured rule coverage and budget, Chrome validation of network precedence and site control, UI/accessibility, privacy and performance; P1 library selection and WASM remain benchmark/license gates. No implementation code or real-browser evidence in this documentation PR.

Primary references: [DNR](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest/), [content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts), [scripting](https://developer.chrome.com/docs/extensions/reference/api/scripting/), [storage](https://developer.chrome.com/docs/extensions/reference/api/storage/), [tabs](https://developer.chrome.com/docs/extensions/reference/api/tabs/), [remote hosted code](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code), [Playwright](https://playwright.dev/docs/chrome-extensions).
