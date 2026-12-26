# Clear Web Extension

A Chrome Manifest V3 ad/tracker filtering extension under development. Native Chrome DNR handles requests; Rust compiles filter data offline; Preact/TypeScript provides popup and options. No telemetry or remote executable code.

**Development build:** bundled lists and advanced site catalog use synthetic fixture domains. Custom network and cosmetic rules work on explicit user scopes, but actual EasyList/EasyPrivacy/ABPVN packages are **not yet admitted**. See [candidate source audit](docs/20-source-audit-evidence.md) and [remaining release gates](docs/21-verification.md). Do not install expecting normal automatic ad-blocking coverage.

## Build and try the development fixture

Prerequisites: Node 24, pnpm 11.25.0, Chrome/Chromium desktop (design baseline 121+, native fixture CI on current Chrome for Testing).

    pnpm install --frozen-lockfile
    pnpm verify

Open Chrome's extensions page, enable Developer mode and choose Load unpacked; select apps/extension/.output/chrome-mv3. The manifest name includes Development. No store publication or paid service. Test on a disposable profile if possible.

Rust compiler tests (Rust 1.101.0 with fmt/clippy):

    cargo test --locked
    cargo clippy --locked --all-targets -- -D warnings
    cargo run --locked --bin filter-cli -- compile --lock filters/fixtures.lock --target chrome121 --out generated

The generated directory must not already exist. The input lock only admits synthetic fixtures. Actual candidate sources are audited separately; do not replace fixture files by hand.

## Browser verification and development ZIP

    pnpm exec playwright install chromium
    pnpm test:e2e
    pnpm exec playwright test --config playwright.benchmark.config.ts
    python scripts/package_development.py

GitHub Actions publishes browser evidence, benchmark JSON, and a development ZIP plus SHA256SUMS (not a store package). Extract and load unpacked if evaluating an artifact. The source update is an explicit synthetic GitHub download only after opt-in; it does not send visited URLs, and GitHub may observe IP and request time.

The design specification is [docs/README.md](docs/README.md). Project code licensing and production release are not established by third-party dependency notices.
