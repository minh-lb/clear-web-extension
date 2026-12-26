# Local candidate build from pinned real sources

**Not a production distribution.** Normal development build remains synthetic; local candidate mode is explicitly different in compiler lock, manifest, popup and options. The candidate carries a small generated registry used by runtime and manifest instead of importing the full compiler report. The local build never changes the tracked fixture files.

## Reproduce locally

Prerequisites: Git, Python 3.10+, Rust 1.101.0, Node 24 and pnpm 11.25.0. From the repository root:

```sh
python scripts/build_local_candidate.py --out /tmp/clearweb-candidate
```

Choose a new path outside the repository. The script clones the exact pinned source revisions, verifies each input SHA-256 and inclusion/conditional graph, builds a separate local candidate lock, compiles data and runs WXT in a clean local staging directory. It atomically places an unpacked folder at `/tmp/clearweb-candidate/extension`. If you already have verified pinned clones, pass `--upstreams path`. Load unpacked in Chrome developer mode. Do not redistribute the result. Normal `pnpm verify` and development ZIP are unchanged; the archive script explicitly rejects candidate input.

The private local output contains source attribution, pinned inventory, exact flattened hashes, upstream ABPVN license, compiler report and candidate lock. It does not choose a code license or assert that all upstream data/third-party dependencies may be redistributed. See [EasyList's official terms](https://easylist.to/pages/licence.html) and [ABPVN's pinned license](https://github.com/abpvn/abpvn/blob/78b05d677273f1ce6ad5be9ddabfe444148bbe0c/LICENSE). The EasyList repository states GPLv3-or-later or CC BY-SA 3.0-or-later unless noted; attribution is recorded. The ABPVN list header identifies GPLv3. Distribution of the transformed list and associated source, complete license texts, exact third-party notices and code license remain an owner/legal release decision. Local candidate generated and destroyed within CI; no raw filter lists, built candidate, screenshots or traces uploaded.

## Native acceptance

The separate candidate CI job tests the actual large rule groups in clean Chromium with all test hostnames resolved only to a local HTTP fixture, never live websites. It checks core/optional readback, truthful quota fallback, selected pinned-source network matches, CSS hides versus benign elements, global pause and source disable. The generated real-source CSS exposed a scope-validator defect (IP and public-suffix source scopes were incorrectly validated using stricter user-site rules); fixed by matching compiler DNS syntax only for source scopes. Manual user site controls remain restricted. Local actual corpus diagnostic returned 6,873 applicable selectors under the per-document size cap (partial, including the expected fixture selector). A successful native check does not establish web-wide recall, branded Chrome Stable support, licensing approval, extension-attributed performance or production readiness.

No store release, actual-source distribution or automatic installation is implemented by this candidate build.

### Native result and package optimization

Hosted run [51930788652](https://github.com/minh-lb/clear-web-extension/actions/runs/51930788652) tested actual pinned data on Chromium 161.0.8219.4. All five groups loaded; no optional missing. Available quota was 220,598 with lists loaded and 330,000 with lists disabled: delta **109,402**, equal to compiled network rule total. Native selected-rule, CSS, pause and source-disable checks passed. The follow-up test asserts this exact delta. No site-wide recall inference.

Local candidate rule arrays are now written in compact JSON; fixture outputs remain byte-identical. Compared real local packages: 53,975,735 bytes before, 32,660,032 bytes after (39.49% smaller); parsed data/registry files matched exactly, excluding expected report artifact-size/hash updates. Domain-specific CSS hides are placed before generic hides when enforcing the fixed per-document limit, so generic rules cannot crowd out precise website rules. Neither size reduction nor fixture benchmark establishes real-site speed.
