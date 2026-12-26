# Scoped conservative cosmetic exception guards

With document exceptions supported, the combined candidate audit had zero emitted cosmetic hides because complex unsupported CSS exceptions and generic-hide options suppressed whole source classes globally. This change retains source ownership and bounds over-suppression to applicable documents.

- For unsupported `#@#` with valid positive host scopes, a conservative all-hide guard on those host suffixes preserves the exception (may disable other hides there). Invalid/unbounded scopes still fail safe globally.
- For hide-only options where no ordinary network action is requested, a restricted data-only guard masks generic, specific, or all hides. Empty pattern + positive domain list → host suffix; domain anchor → host-label-aligned prefix (intentionally excludes more when source has path/ambiguous suffix); local literal substring → document URL substring. Any unsupported form retains prior global suppression. Negative scope conditions are ignored only to broaden the conservative mask, never narrow it.
- Runtime guards only apply when their source core is enabled; union across active sources; ordinary supported selector exceptions still apply. User-authored cosmetics are separate. Per-document matching uses browser-provided sender URL, in memory only, and caches selector results by host and mask booleans, not URLs.
- Production source audit: 109,402 emitted network rules; 21,353 candidate hide rules (20,849 ads, 2 privacy, 502 VN); 236 conservative guards; 4 document exemptions. An emitted hide is not proof of website recall or native application. In particular 8,000-selector/256KiB per-document budget remains. [Audit evidence](evidence/source-audit-cosmetic-guards.json).

Tests model source switching, generic vs specific, URL/domain scope, corrupt input, and cross-source exemptions. Native CSS test adds source-scoped guard behavior. This is development-only and not a production admission decision.
