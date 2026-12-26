# Technical Design — Chrome MV3 Implementation Contracts

## 1. Baseline technology

- Chrome desktop extension, `manifest_version: 3`, WXT, TypeScript, Preact, Tailwind CSS.
- Rust stable toolchain for native **offline compiler**; `serde` and bounded parsers. Optional `wasm-bindgen` runtime module only upon proof of need and Chrome CSP compliance.
- `chrome.declarativeNetRequest` for network filtering; static rulesets are packaged with the extension. `chrome.scripting` / content scripts for CSS and approved packaged scriptlets.
- `chrome.storage.local` for small versioned settings; IndexedDB only for large cache/index/transaction snapshots if needed.
- CI: Rust test/clippy/fmt, TS typecheck/lint/Vitest, Playwright Chromium extension tests, browser quota/compatibility tests.

**Critical Chrome constraints:** DNR has version-dependent limits for rulesets, dynamic/session rules and regex rules. Determine availability using runtime constants/APIs and tested target Chrome, not stale hardcoded assumptions. Rulesets shipped as static JSON require publishing a new extension package to update. Remote updates can populate dynamic rules only within browser limits. Extensions cannot implement arbitrary synchronous interception with Rust/WASM under ordinary Chrome MV3 permissions.

## 2. Manifest and privileges (implementation draft)

```json
{
  "manifest_version": 3,
  "name": "Clear Web Extension",
  "version": "0.1.0",
  "minimum_chrome_version": "120",
  "action": { "default_popup": "popup.html" },
  "background": { "service_worker": "background.js", "type": "module" },
  "permissions": ["storage", "declarativeNetRequest", "scripting"],
  "host_permissions": ["http://*/*", "https://*/*"],
  "content_scripts": [
    { "matches": ["http://*/*", "https://*/*"], "js": ["content.js"], "run_at": "document_start" }
  ],
  "declarative_net_request": {
    "rule_resources": [{ "id": "base", "enabled": true, "path": "rules/base.json" }]
  }
}
```

WXT generates the final manifest; this is a *logical sketch*, not a directly shippable generated file. Verify minimal/optional host permission UX and `declarativeNetRequestWithHostAccess` alternative. The `scripting` permission may be removable for MVP static scripts; do not keep permissions without an actual feature. `minimum_chrome_version` is provisional and must align to tested APIs. For WASM, configure packaged-only loading and appropriate extension CSP (`wasm-unsafe-eval`) only if actually used. Store requirements prohibit remotely hosted executable logic.

## 3. Persistent schema v1

```typescript
type ProtectionMode = 'enabled' | 'paused';
type SiteRule = {
  hostname: string; // URL-parsed ASCII canonical hostname
  includeSubdomains: boolean;
  allowlisted: boolean;
  createdAt: string;
};
type FilterSource = {
  id: string; enabled: boolean; kind: 'bundled' | 'remote';
  version: string; sha256?: string;
  lastSuccessAt?: string; status: 'ready' | 'stale' | 'error';
};
type SettingsV1 = {
  schemaVersion: 1;
  protectionMode: ProtectionMode;
  sites: SiteRule[];
  sources: FilterSource[];
  advancedFilteringEnabled: boolean;
};
type EffectiveStatus =
  | { state: 'active'; site: string }
  | { state: 'paused'; site?: string }
  | { state: 'unsupported'; reason: string }
  | { state: 'partial'; reason: string }
  | { state: 'error'; code: string };
```

Key: `clearweb.settings.v1`. Defaults: enabled, empty allowlist, approved bundled filters on, advanced off. Settings migration must be idempotent and tested with fixture snapshots. Validate all storage reads before use. Conflicting updates require serialized coordinator operations and revision token.

## 4. Typed messages

```typescript
type Request =
  | { type: 'GET_STATUS'; tabId?: number }
  | { type: 'SET_GLOBAL_MODE'; mode: ProtectionMode; requestId: string }
  | { type: 'SET_SITE_ALLOWLIST'; hostname: string; value: boolean; includeSubdomains: boolean; requestId: string }
  | { type: 'SET_SOURCE_ENABLED'; sourceId: string; enabled: boolean; requestId: string }
  | { type: 'GET_DIAGNOSTICS' };
type Result<T> = { ok: true; value: T; revision: number } |
  { ok: false; error: { code: string; message: string; retryable: boolean } };
```

Validate `sender.id === chrome.runtime.id` for extension-origin messages, and validate expected `sender.tab` and active tab for content script actions. Never accept arbitrary Chrome API method names, URLs for privileged fetches or JS code in a message. Return after async Chrome API completion, not after merely writing the preference.

## 5. Rule compilation design

### 5.1 Intermediate representation (IR)

```text
FilterRule {
 source_id, source_revision, source_line, original_hash,
 kind: Network | Cosmetic | Scriptlet | Unsupported,
 action: Block | Allow | Hide | Redirect(packaged-only),
 request_domains, initiator_domains, resource_types,
 pattern: Literal | Wildcard | Regex | CSSSelector,
 important, exception, priority_class,
 capabilities[], unsupported_reason?
}
```

The IR must retain source location and exceptions. Convert each filter rule to zero, one or several browser rules with mapping IDs and diagnostics; **never presume 1:1 lowering**.

### 5.2 Stages

1. Fetch/pin exact source revision and license in CI; normalize line endings and remove comments only where grammar permits.
2. Parse supported ABP-style network rules and basic domain-scoped CSS. Unsupported scriptlets/procedural syntax are explicit skipped records, not treated as inert accepted rules.
3. Canonicalize domain and pattern; preserve first/third party semantics and exception modifiers. Do not collapse rules based on visual similarity if semantics differ.
4. Deduplicate by canonical semantics including action, resource context, domain scope and precedence.
5. Lower representable network patterns into DNR `urlFilter`/`regexFilter`, `resourceTypes`, `requestDomains`, `initiatorDomains`, and action/priority. Validate regex through `chrome.declarativeNetRequest.isRegexSupported` where relevant.
6. Sort for stable IDs using deterministic hashing and collision resolution, explicitly maintain ID stability across updates where possible.
7. Partition into static bundles by source/category, quota and feature flags. Produce CSS output separately. Calculate expected rule count and checksum.
8. Run compatibility tests on deny/allow fixtures and generate compiler report. Release blocks on unknown high-impact filter syntax regression.

### 5.3 Precedence

Priorities and Chrome actions are *not* identical to common ABP semantics. Define explicit precedence classes: user pause/allowlist exceptions > explicit user allow > standard filter exceptions > block/redirect; `important` rules require carefully reviewed translation and tests. Chrome DNR action ordering and ruleset selection can affect outcomes. Never assert universal override without validating browser behavior. Use `allowAllRequests` only for supported frame resource types and empirically verify subresource behavior. Global pause may need disabling bundled static rulesets plus removing dynamic rule groups.

### 5.4 Supported / unsupported rules

See [10-rule-contracts.md](10-rule-contracts.md). Document exact network grammar and exception coverage per source. Unknown third-party syntax never becomes executable JS.

## 6. Site allowlist and state reconciliation

```text
SET_SITE_ALLOWLIST
 → validate tab origin and canonical hostname
 → acquire single-writer coordinator lock
 → construct scoped network exceptions + CSS exclusion metadata
 → check DNR limits and shadowing
 → apply DNR rule changes
 → verify effective enabled/loaded state where APIs permit
 → persist new settings revision
 → notify active tabs and mark reload required as appropriate
 → acknowledge, else roll back or report partial state
```

Never write `allowlisted: true` and immediately render success when DNR activation fails. On restart, reconcile settings with current DNR state. Exact-host and suffix matching must be delimiter-aware. Test requests initiated by top frame, subframes and service workers.

## 7. Dynamic filter update transaction (P1)

- Restrict source URLs to explicit HTTPS allowlist; no arbitrary redirects to local or non-HTTPS schemes.
- Enforce download size ceiling (initial proposal **20 MiB/source**), timeout, total rule-count budget and syntax quality threshold; these are policy values, not Chrome requirements.
- Stage normalized IR + compiled candidate and manifest checksum in bounded storage.
- Validate candidate schema and DNR supported regex; preserve original active snapshot.
- Apply sorted batched `updateDynamicRules`; API calls may not make a multi-batch update atomic.
- Verify rule counts/IDs and sample fixtures where feasible, finalize journal; on failure restore previous snapshot, mark source stale, and surface explicit warning.
- A single failed update MUST NOT silently wipe bundled baseline. Handle suspend/restart by replaying journal idempotently.
- Use `chrome.alarms` for scheduling, only with user-visible update policy. No background timer loops.

## 8. Cosmetic engine

- Static and domain-specific CSS should be injected at `document_start`; scope to hostname and honor exceptions.
- Store selector groups per domain and use indexed lookup; avoid injecting unrelated groups.
- Procedural filters (P1) are bounded: per-turn node budget, mutation batching, idle scheduling, capped observers, teardown on pause/navigation. Avoid full-document rescan per mutation.
- Undo via owned style sheets/classes rather than destructive DOM removal whenever possible.
- Restrict selectors that may hide document body/forms or cause excessive work. Preserve semantics for user-created exceptions.

## 9. Runtime Rust/WASM

Default is **no WASM loaded during normal navigation**. Runtime compiler may be activated by update/custom-rule events only, with batched calls and startup/cold-load benchmark. Configure CSP and packaging correctly; never download or compile remote executable WASM. Compare a TS baseline against Rust Native and Rust/WASM, including bridge, allocation, and cold-start. If no meaningful measured advantage, omit runtime WASM.

## 10. Known API / measurement caveats

- DNR API does not guarantee visibility of every block event in production; `onRuleMatchedDebug` requires special permission and has availability restrictions. Provide no fake exact counter.
- Network filtering does not inspect response bodies and cannot reliably remove server-side inserted video ads.
- Chrome restricts injection into privileged pages; disabled incognito extension is not a defect.
- CSS selectors are not equivalent to arbitrary ABP procedural selectors; compiler must account for supported subset.
- Third-party lists differ in licensing and bundled scriptlet semantics; use allowlisted packaged scriptlets only after review.
