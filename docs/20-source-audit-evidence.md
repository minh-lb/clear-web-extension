# Candidate source audit — 2026-12-26

This is an **audit, not production admission or an accuracy benchmark**. All exact commits and constituent SHA-256 values in filters/upstream-candidates.json were checked against local upstream checkouts. The audit script admits only five explicit conditional expressions appropriate to Clear Web's Chrome engine (neither ABP nor uBO/AdGuard; not Safari), rejects unknown directives, and reports the excluded lines. Its flattened data is local/private to the build; the repository retains only aggregate counts and hashes in docs/evidence.

## Observed coverage

| Source | Flattened lines | Network candidate blocks / allows before suppression | Cosmetic candidate hides / exceptions | Result |
|---|---:|---:|---:|---|
| EasyList | 85,748 | 56,419 / 539 | 20,849 / 293 | Reject: unsupported document/frame exception at flattened line 85,127 |
| EasyPrivacy | 57,835 | 56,146 / 862 | 2 / 0 | Audit-only compiler could emit 53,445 network and 2 cosmetics independently |
| ABPVN | 1,131 | 330 / 33 | 502 / 21 | Audit-only compiler could emit 363 network and 504 cosmetics independently |

Combined EasyPrivacy + ABPVN candidate output (not packaged): 10,308 core DNR rules and 43,445 optional rules, 504 cosmetic rules, 3,637 separately suppressed rules, 339 unsupported source lines, 2 cross-source duplicate network semantics. The core candidate total fits 30,000; optional activation needs real runtime quota handling and browser validation. These are rule counts, not ad recall or a guarantee of correct blocking.

The compiler now recognizes a strict domain-suffix wildcard for ordinary network **allow** patterns, uses generic-hide exemptions to suppress generic CSS only, and proves a plain attribute exception cannot equal our supported compound-selector identity (other unknown exceptions remain conservatively suppressed). This resolves the former ambiguous ordinary EasyPrivacy exception. New unit and synthetic Chrome fixture validation are included. No document/frame exception semantics have been changed; EasyList remains rejected pending an explicit scope decision and native coverage. Do not drop the document exceptions or label an unadmitted subset as the complete list.

## License and provenance evidence

- [Official EasyList licensing](https://easylist.to/pages/licence.html) states the repository is generally dual GPLv3-or-later / CC BY-SA 3.0-or-later subject to component-specific exceptions, with attribution to the EasyList authors. The verified templates include pinned same-repository constituents. External inclusions and individual exceptions require review. Select the data license and include its exact terms, corresponding source/attribution and change notice before distribution; do not select a license for this project's own code.
- [ABPVN pinned LICENSE](https://github.com/abpvn/abpvn/blob/78b05d677273f1ce6ad5be9ddabfe444148bbe0c/LICENSE) and generated list header identify GPLv3. Verify the exact corresponding-source/inclusion and distribution obligations for the generated data and compiler before release. No raw or compiled third-party filter lines are added in this PR.
- The included development notice files copy the actual licenses of the known bundled pinned packages (Preact, tldts, tldts-core, WXT browser runtime, Tailwind). Verify exact WXT runtime provenance, complete transitive bundled inventory, and MPL-covered Public Suffix List data origin/terms before production. No unsupported claim of legal clearance.

## Reproduction

Check out the exact two public candidate commits at local paths easylist and abpvn (parent passed to script). From project root run:

    python scripts/test_source_audit.py
    python scripts/prepare_source_audit.py --upstreams ../clearweb-upstreams --out /tmp/audit
    cargo run --locked --release --example source_audit -- /tmp/audit

No production-lock admission or public raw rule export is performed. The existing CLI still refuses production locks. Delete local audit inputs when no longer needed.
