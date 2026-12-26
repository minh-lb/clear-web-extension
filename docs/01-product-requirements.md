# Product Requirements (BRD / PRD)

## 1. Problem and outcome

Advertising, tracking and distracting page elements increase bandwidth consumption and disrupt browsing. The product must block supported ad/tracker network requests early, hide remaining ad containers and offer predictable recovery when a website breaks. The solution MUST operate without a backend and without user-account creation.

**Product definition:** Clear Web Extension, an ad-blocking Chrome extension for desktop Chrome Manifest V3. This is not a replacement for antivirus, a VPN, DNS filtering, a browser fork or a promise of complete ad elimination.

## 2. Users and jobs

- **Everyday user:** browse with default protection, temporarily pause on an incompatible site, understand basic protection state.
- **Power user:** enable specific filter lists, create domain-specific hide rules, inspect why filtering differs by site.
- **Maintainer:** update filter sources, detect invalid rules, benchmark performance and debug regressions without collecting browsing history.

## 3. Scope by release

**MVP (P0):** bundled static DNR ads/tracker rules; bundled generic and site-scoped cosmetic rules; ABPVN localizations; on/off master and per-site allowlist; independent packaged EasyList, EasyPrivacy and ABPVN source toggles with quota feedback; locally persisted settings; clear UI states; errors and offline fallback; release checks.

**P1:** securely downloaded *data-only*, separately owned supplemental network rules within Chrome DNR limits (not replacement of bundled static rules); custom network/cosmetic rules using a strictly limited syntax; element picker; advanced procedural cosmetics and packaged scriptlets for specified sites; lightweight statistics with clearly labelled accuracy limitations; rule diagnostics.

**Excluded:** unlimited third-party filter syntax, perfect YouTube/server-side ad removal, browser-internal `chrome://` pages, cross-browser support, arbitrary remote/script user code, cloud sync, analytics/telemetry, automatic ML/LLM decisions, bypass of browser security or store policy.

## 4. Requirements

| ID | Priority | Requirement | Observable acceptance |
|---|---|---|---|
| BR-01 | P0 | Block supported ad/tracker requests using Chrome-native DNR | Known network fixtures blocked; unrelated fixtures pass |
| BR-02 | P0 | Remove leftover ad slots without harming content | Cosmetic fixtures hidden, content and interaction remain usable |
| BR-03 | P0 | Make website troubleshooting reversible | User can pause/resume protection on current site and restore it after restart |
| BR-04 | P0 | Default to privacy | No account, no telemetry, no outbound browsing history or site content |
| BR-05 | P0 | Support Vietnamese websites | Include an attributed, license-checked Vietnamese filter source |
| BR-06 | P0 | Fail safely | Failed updates retain last known-good rules; crashes never inject untrusted code |
| BR-07 | P0 | Be measurable | Repeatable blocking, breakage and resource benchmarks |
| BR-08 | P0 | Support maintainable development | Chrome-only modular architecture, traceability and CI gates |
| BR-09 | P0/P1 | Configurable data sources | P0 bundled list enable/disable; P1 separately versioned supplemental updates |
| BR-10 | P1 | User-defined site rules | Create, validate, delete and roll back scoped rules |
| BR-11 | P1 | Explain decisions | Explain applicable rule with DNR observability limitations |
| BR-12 | P1 | Advanced site-specific blocking | Allowlisted packaged scriptlets/procedural filtering with site regression coverage |

## 5. Business rules

1. All protections default enabled except higher-breakage experimental capabilities.
2. Master pause disables applicable DNR/cosmetic/scriptlet behavior on supported sites; the UI must explain any delay and report actual state.
3. Site allowlist matches **hostname** and optionally subdomains according to explicit user choice; no implied eTLD+1 parsing from naive string splitting. Never treat `notexample.com` as child of `example.com`.
4. Allowlist applies to the selected top-level hostname and, only if selected, its subdomains. Clear Web's DNR rules are suppressed for the matching frame hierarchy on subsequent full navigations; cosmetic filtering follows the top-level decision. Independent background/service-worker requests and other extensions are not guaranteed exempt. Reload is required after changing a site exception.
5. Settings are local. Incognito remains unsupported unless the user explicitly enables Chrome extension incognito access; it is not assumed.
6. Only packaged, audited JS may execute. Remote text filter list is untrusted data.
7. If a source is unavailable or invalid, preserve last known-good active rules and report freshness, not silent success.
8. Statistics are estimates if DNR cannot report exact per-site/per-rule counts. Never market estimates as observed exact blocked requests.
9. Copyright/license and attribution checks are a prerequisite for bundling/updating filter lists.
10. User can export/import settings later only with validation; exporting browsing history is not a product feature.

## 6. User journeys and acceptance

**Default setup:** install → supported website opens → network/cosmetic protection active without interaction → popup shows enabled state. No registration, server endpoint or forced sign-in.

**Broken site:** click popup → toggle for this site → reload indication if required → site works → re-enable → filters restored; state persisted.

**Rule update (P1):** user checks for update → download over HTTPS → size/type validation → parse/compile in staging → quota check and rule validation → atomic or rollback-safe activation → timestamp and status; failure preserves prior effective protection.

**Privacy:** capture network traffic during baseline and ordinary browsing and show that only explicitly requested filter downloads occur; no page URL or content sent to extension-owned servers.

## 7. Definition of product success

Primary: deterministic blocked-vs-allowed outcomes across fixed fixtures, no critical-site workflow regression, bounded startup/CPU/memory overhead, ability to recover from false positives. Secondary: local user satisfaction and percentage of supported rules compiled (with exact denominators). Never optimize rule count alone.

See [functional spec](02-functional-specification.md), [testing](07-testing-verification.md), [decisions](09-decisions-and-risks.md).

## 8. Nonfunctional requirements

| ID | Requirement | Acceptance |
|---|---|---|
| NFR-01 | Correctness before rule count | Mandatory fixtures pass; recall/false positives measured separately for network and cosmetic behavior |
| NFR-02 | No continuous idle work | No polling, no per-request JS listener, no navigation-time WASM |
| NFR-03 | Bounded filtering | CSS gated by site and state; procedural work budgeted; compiler limits enforced |
| NFR-04 | Responsive UI | Async actions indicate pending/error; reference performance gates in 07 |
| NFR-05 | Resilience | Durable intent and recoverable journal; no silent loss of pause or accepted exceptions |
| NFR-06 | Privacy | No history collection, remote execution or telemetry; permission and egress tests |
| NFR-07 | Accessibility and language | Keyboard access, light/dark themes, English/Vietnamese catalogs |
| NFR-08 | Maintainability | Reproducible lockfiles, deterministic compiler output, regression evidence |

See [11-implementation-contracts.md](11-implementation-contracts.md).
