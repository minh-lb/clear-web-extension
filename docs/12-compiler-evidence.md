# M1 compiler evidence (development, not production rules)

The Rust compiler currently accepts the documented conservative fixture subset: HTTP URL patterns; explicit subresource types, domain includes/excludes, party and case modifiers; simple compound class/ID cosmetic selectors; ordinary exceptions. It reports unsupported lines and keeps provenance, deterministic IDs, per-source partitions and all supported network exceptions in core. An unsupported host-bounded exception suppresses intersecting host rules and unknown-pattern blockers across sources. Ambiguous document/frame exceptions or unresolved directives reject the compilation rather than change behavior. Unsupported cosmetic exceptions suppress all hides. No runtime JS or WASM is generated.

`filters/fixtures.lock` is only synthetic project data; it is **not** EasyList, EasyPrivacy or ABPVN. Run:

```sh
cargo test --locked
cargo run --locked --bin filter-cli -- compile --lock filters/fixtures.lock --target chrome121 --out generated
```

Compile twice into new directories and diff; hashes, mappings, reports and DNR rule IDs are stable. A failed input doesn't overwrite an existing output. Chrome fixture integration follows in M2; compiler tests alone do not verify native DNR matching.

## Production source gates

`filters/upstream-candidates.json` records checked-out exact commits, source paths and SHA-256 of EasyList/EasyPrivacy template constituents and ABPVN's generated file/license. This is evidence of candidate identity, **not a release lock or approval to redistribute**. No third-party rules or binaries are committed. The EasyList license page describes dual licensing and attribution; ABPVN's LICENSE and generated list header specify GPLv3. Review actual inclusions, license terms, corresponding source and attribution obligations before a production package is admitted.

At the pinned EasyList revision, `easylist/easylist_allowlist.txt` has actual document and subdocument exceptions (e.g. lines 167–168 and 201). The EasyPrivacy template similarly includes browser-specific conditional directives in its extension-specific constituents. ABPVN has generic-hide exceptions. The P0 contract disallows silently discarding these or translating a document exemption to an ordinary request exemption. A production lock remains disabled until their scope and the source coverage can be proven (or an explicit and reviewed alternative is selected). Synthetic rules serve only to prove the runtime design meanwhile; a public extension offering real ad blocking is not yet available.

Remaining M1: complete production source legal review, deterministic inclusion/preprocessor handling, broader selector grammar where safe, validate actual supported/unsupported source coverage, browser matching corpus, budget/integration gates.
