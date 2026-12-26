# Rule Grammar, Translation and Compatibility Contract

## 1. Objective

Provide an explicit compatibility boundary between community filter syntax and Chrome DNR, CSS and packaged scriptlets. A source's existence does not mean all its rules are supported. Compilation must report totals: read, parsed, emitted, deduplicated, unsupported, invalid, quota-pruned; include counts by source and feature and retain source locations.

## 2. Initial supported grammar (MVP subset)

| Category | Example | Output | Notes |
|---|---|---|---|
| Domain-anchored block | `\|\|ads.example.com^` | DNR block | Host boundary preserved |
| Exact URL / substring | `\|https://ads.example.com/track.js\|` | DNR urlFilter | Verify DNR anchors |
| Exception | `@@\|\|cdn.example.com^` | DNR allow | Priority and scopes tested |
| Resource type | `\|\|ads.example.com^$script` | DNR resourceTypes | Source syntax verified |
| Site-scoped network | `\|\|ads.example.com^$domain=example.com` | DNR initiatorDomains | Exception/negation semantics need tests |
| Generic cosmetic | `##.ad-slot` | CSS | Only safe selectors |
| Domain cosmetic | `example.com##.sponsor` | Domain CSS index | Domain exception supported via explicit semantics |

Examples are **test inputs**, not production source claims. Parser must differentiate actual ABP rule syntax from DNR's supported filter expressions.

## 3. Initially unsupported/experimental

- Source regex rules and `important`, `badfilter`, unsupported `document` variants (see [ADR 23](23-document-exemption-contract.md)), `generichide`, `removeparam`, header and redirect modifiers are unsupported in the initial compiler; do not lower them partially. User-scope control regex is generated internally, Chrome validated, and separate from source regex.
- Advanced procedural cosmetics `:-abp-contains`, `:has-text` variants without a dedicated reviewed runtime (P1).
- Unrecognized redirect resources; only bundled web-accessible resources if later supported.
- Arbitrary embedded scriptlets; packaged allowlisted scriptlets only in P1.
- Rules requiring body inspection, DNS/CNAME access or browser-internal privileges.
- Modifiers with no semantically correct DNR equivalent.
- Remote code or remote WASM in filter lists.

## 4. Translation contract

```text
parse(sourceLine) -> ParsedRule | Unsupported | Invalid
normalize(ParsedRule) -> CanonicalIR
lower(CanonicalIR, ChromeCapabilities) ->
  { dnrRules[], cssRules[], scriptletIds[], warnings[] }
  | Unsupported(reason)
validate(compilation) -> Result<ValidatedArtifacts, ErrorReport>
```

Compilation output MUST retain mapping `sourceId + lineNumber + sourceHash -> generated DNR rule IDs`. Stable ordering, deterministic IDs and identical output for identical inputs are mandatory. Source-specific exceptions and action precedence cannot be dropped to save rules. User allowlist exceptions are managed in a separate high-priority rule namespace and tested against Chrome matching semantics.

## 5. Corpus and goldens

For each grammar feature, store fixture: source rule, request URL, initiator URL, resource type, expected action, optional DOM fixture/expected selector result. Include same-suffix false positives, IDN, port, query, wildcards, escaped delimiters, party context, modifier negation, duplicates, regex invalidity and rule budget overflow. Fixture expected outcomes must be validated by a Chrome integration test, not only by parser expectations.

## 6. Quota planner

- Read actual Chrome limits and enabled ruleset state; do not hardcode quotas as timeless.
- Partition bundled rule sets by source/category and reference exact manifest IDs.
- Prefer semantically important and tested rules; if pruning is necessary, report missing coverage and expose it in UI. Never silently modify exceptions.
- If user source toggle exceeds quota, preserve existing enabled sets, mark requested operation failed and explain remediation.
- Static, dynamic, session and regex ceilings are separate concerns. `getAvailableStaticRuleCount` and version-dependent APIs should be tested on pinned Chrome.

## 7. Update / version metadata

```json
{
  "schemaVersion": 1,
  "compilerVersion": "TBD",
  "chromeTarget": "TBD",
  "sources": [
    {
      "id": "example-filter",
      "revision": "PINNED_SHA_OR_TAG",
      "license": "VERIFIED_LICENSE",
      "sha256": "SOURCE_SHA256",
      "rulesRead": 0,
      "dnrEmitted": 0,
      "cosmeticEmitted": 0,
      "unsupported": 0
    }
  ]
}
```

Placeholder values MUST be populated from source evidence; do not release fake source hashes/versions, license identifiers or coverage statistics.

## 8. Normative MVP lowering details

For a rule without modifier use the explicit DNR resource set: sub_frame, stylesheet, script, image, font, object, xmlhttprequest, ping, media, websocket, webtransport, webbundle, other (filter to capabilities supported by the target). No ordinary source or custom rule may block main_frame. A recognized type modifier intersects this set; all unknown or contradictory modifiers reject the entire rule. Map third-party / ~third-party only when DNR domainType and source semantics agree on fixtures. For domain=, split positive and negative domain scopes into initiatorDomains and excludedInitiatorDomains; reject invalid suffixes. Support simple CSS selector and domain-scoped CSS hide exceptions (#@#): remove only the matching canonical selector for applicable host scope, with source toggle semantics. CSS is parsed as a selector, never as a declaration, stylesheet or HTML. The renderer owns the sole declaration display:none!important. Do not emit unsafe declarations or resource URLs.

Unsupported exceptions are not equivalent to no exception. If an unsupported exception/badfilter can affect otherwise emitted blockers, mark the intersecting scope unresolved and suppress those blockers (or reject the affected source partition where safe intersection cannot be proven). The report must count suppressed coverage separately; release gate requires reviewed evidence for impact. Never broadly enable blocking by silently dropping an exception.

Golden examples (JSON values after parsing, illustrative IDs):

```json
{"id":1,"priority":100,"action":{"type":"block"},"condition":{"urlFilter":"||ads.example.com^","resourceTypes":["script"]}}
```

```json
{"id":2,"priority":200,"action":{"type":"allow"},"condition":{"urlFilter":"||ads.example.com/legitimate.js","resourceTypes":["script"]}}
```

Test request: https://ads.example.com/banner.js is blocked, https://ads.example.com/legitimate.js allowed, https://notads.example.com/banner.js unaffected for script requests. The Chrome fixture is the authority. IDs illustrate the shape; stable generated IDs and namespaces follow 11.
