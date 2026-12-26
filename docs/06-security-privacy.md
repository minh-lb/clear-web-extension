# Security, Privacy & Compliance

## 1. Security goals

**SEC-01** no remote executable code; **SEC-02** least privilege; **SEC-03** never leak visited URLs or DOM contents; **SEC-04** untrusted rules cannot escalate to script execution; **SEC-05** safe and reversible rule updates; **SEC-06** supply chain traceability; **SEC-07** fail safely on malicious pages and pathological rules.

## 2. Threat model

| Adversary/input | Threat | Mitigation |
|---|---|---|
| Compromised filter-host | Malicious/syntax-bomb rule data | HTTPS, allowlisted endpoint, byte limits, parser budgets, strict data-only grammar, checksum/pinning |
| Malicious visited page | DOM injection, hostile messaging, expensive selectors | isolated-world by default, validate sender/message, bounded DOM work, never trust page attributes |
| Compromised dependency | Code execution or exfiltration | lockfiles, provenance, dependency auditing, reviewed upgrades, reproducible CI |
| Custom rule user mistake | Website breakage, wide-scope matching | preview, scope, schema validation, rollback, per-site toggle |
| Extension worker termination | Inconsistent settings/rules | durable storage, reconcile-on-wake, update journal |
| Chrome policy change | Rejected package or no-op rule | pre-release official docs audit, minimum Chrome test matrix |

## 3. Permission policy

- P0: `storage`, `declarativeNetRequest`, and broad HTTP(S) host access for cosmetic filtering. Do not request `tabs`, `scripting`, `alarms`, or `declarativeNetRequestFeedback` in production P0. Additional privileges must be feature-gated and justified. Debug feedback is permitted in a distinct unpacked test manifest only.
- Restrict `storage.local` to `TRUSTED_CONTEXTS` with `setAccessLevel` during initialization, before handling messages; content scripts receive minimal per-document policy, not the allowlist or stored settings.
- Broad HTTP(S) host access is the P0 choice for cosmetics across websites; Chrome install-time warnings must be explained. Respect access withheld by the user. Do not hide permissions in the UI.
- Access to `chrome://`, Chrome Web Store and protected pages is not guaranteed and must be reported as unsupported.
- No `webRequestBlocking` dependence for ordinary published Chrome extension.

## 4. CSP and code loading

MV3 must bundle all executable JS and WASM. No CDN scripts, `eval`, `new Function`, runtime compilation of fetched JS or arbitrary third-party remote scriptlets. If runtime WASM is enabled, verify CSP `script-src 'self' 'wasm-unsafe-eval'` for extension contexts with Chrome's supported schema; no broad `unsafe-eval`. Filter lists are data and must never select arbitrary code by URL or arbitrary filenames.

## 5. Privacy data inventory

| Data | Stored | Sent out | Retention |
|---|---|---|---|
| Global protection preference | Local storage | Never | Until deleted |
| Site allowlist hostnames | Local storage | Never | Until deleted |
| Filter source config/version | Local storage | HTTPS filter host only for update, no browsing URLs | Until replaced |
| Custom rules (P1) | Local storage | Never | Until deleted |
| Last update errors | Local limited diagnostics | Never | Bounded, user clearable |
| Full URL/search queries/page text | Not stored | Never | N/A |
| Precise per-request history | Off by default | Never | N/A |

A remote filter download can disclose the client IP and timing to the filter provider; document this limitation. No analytics, pixel beacons or external error telemetry.

## 6. Source and license governance

Maintain `filters/sources.lock` with: source ID, upstream URL, pinned revision/ETag/hash, license SPDX or verified URL, attribution, permitted redistribution, update frequency and reviewed owner. Do not bundle a list whose redistribution terms are unresolved. Third-party code dependencies likewise require license and NOTICE review.

## 7. Security test gates

- TC-SEC-001: audit compiled extension for remote executable code, eval and unexpected network endpoints.
- TC-SEC-002: malformed rule corpus (unicode, long regex, thousands of wildcards, invalid IDN) bounded.
- TC-SEC-003: malicious web page and content-script sender cannot invoke privileged mutation commands; reject spoofed sender, stale revision and tab/document mismatch.
- TC-SEC-004: filter update redirects/oversized file fail with old rules intact.
- TC-SEC-005: Chrome permissions and CSP reviewed with generated MV3 manifest.
- TC-SEC-006: privacy egress capture under normal browsing contains no telemetry or visited-site data.
- TC-SEC-007: ensure scriptlet selection cannot execute arbitrary remote/user-supplied JS.

Official policies: https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code ; https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements ; https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure
