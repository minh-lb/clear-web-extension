"""Build locally from verified pinned candidate sources; never publish or upload the resulting package."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from prepare_source_audit import prepare

ROOT = Path(__file__).resolve().parents[1]
INVENTORY = ROOT / "filters/upstream-candidates.json"
REPOSITORIES = {"easylist": "https://github.com/easylist/easylist", "abpvn": "https://github.com/abpvn/abpvn"}


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def fetch_pins(inventory, destination):
    for name, repo in REPOSITORIES.items():
        pins = {source["commit"] for source in inventory["sources"] if source["upstream"] == repo}
        if len(pins) != 1:
            raise ValueError(f"unexpected {name} revision")
        pin = pins.pop()
        path = destination / name
        path.mkdir(parents=True)
        run("git", "init", "-q", str(path))
        run("git", "-C", str(path), "fetch", "--depth", "1", repo + ".git", pin)
        run("git", "-C", str(path), "checkout", "--detach", "FETCH_HEAD")


def local_lock(inventory, identity, output):
    sources = []
    for entry in inventory["sources"]:
        found = next(item for item in identity if item["id"] == entry["id"])
        sources.append({"id": entry["id"], "revision": found["revision"], "license": entry["licenseCandidate"],
                        "attribution": entry["attribution"], "path": entry["id"] + ".txt",
                        "sha256": found["flattenedSha256"], "coreBudget": 10000})
    output.write_text(json.dumps({"schemaVersion": 1, "mode": "local-candidate", "sources": sources}, indent=2) + "\n")


def build(out, upstreams=None):
    out = out.resolve()
    if out.exists() or out.is_relative_to(ROOT):
        raise ValueError("choose a new output directory outside the source checkout")
    inventory = json.loads(INVENTORY.read_text())
    out.parent.mkdir(parents=True, exist_ok=True)
    # Stage beside the destination so the final rename is atomic.
    with tempfile.TemporaryDirectory(prefix="clearweb-local-", dir=out.parent) as scratch:
        scratch = Path(scratch)
        if upstreams is None:
            upstreams = scratch / "upstreams"
            fetch_pins(inventory, upstreams)
        inputs = scratch / "inputs"
        inputs.mkdir()
        identity = prepare(inventory, upstreams, inputs)
        lock = inputs / "candidate.lock"
        local_lock(inventory, identity, lock)
        generated = scratch / "generated"
        run("cargo", "run", "--locked", "--release", "--bin", "filter-cli", "--", "compile-candidate",
            "--lock", str(lock), "--target", "chrome121", "--out", str(generated), cwd=ROOT)
        stage = scratch / "stage"
        stage.mkdir()
        for name in ("package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"):
            shutil.copyfile(ROOT / name, stage / name)
        shutil.copytree(ROOT / "apps/extension", stage / "apps/extension",
                        ignore=shutil.ignore_patterns("node_modules", ".wxt", ".output"))
        rules = stage / "apps/extension/public/rules"
        shutil.rmtree(rules)
        rules.mkdir()
        registry = json.loads((generated / "source-registry.json").read_text())
        fragment = json.loads((generated / "manifest-fragment.json").read_text())
        required = {"source-registry.json", "compilation-report.json"}
        required.update(group["path"] for group in fragment["rule_resources"])
        for source in registry["sources"]:
            required.update(source["id"] + suffix for suffix in ("-cosmetics.json", "-documents.json", "-cosmetic-guards.json"))
        for name in sorted(required):
            shutil.copyfile(generated / name, rules / name)
        notices = stage / "apps/extension/public/source-notices"
        notices.mkdir()
        shutil.copyfile(INVENTORY, notices / "pinned-inventory.json")
        (notices / "identity.json").write_text(json.dumps(identity, indent=2) + "\n")
        shutil.copyfile(upstreams / "abpvn/LICENSE", notices / "ABPVN-LICENSE.txt")
        (notices / "README.txt").write_text(
            "LOCAL CANDIDATE, NOT APPROVED FOR REDISTRIBUTION.\n"
            "EasyList/EasyPrivacy: The EasyList authors, https://easylist.to/; upstream dual-license terms: "
            "https://easylist.to/pages/licence.html.\n"
            "ABPVN: https://github.com/abpvn/abpvn; pinned upstream GPLv3 notice in ABPVN-LICENSE.txt.\n"
            "Rules are transformed by the conservative Clear Web compiler; unsupported and suppressed "
            "rules are reported. Exact source revisions and hashes are in the inventory. No extension "
            "code license or redistribution authorization is implied.\n")
        install = ["pnpm", "install", "--frozen-lockfile"]
        if store := os.environ.get("CLEARWEB_PNPM_STORE"):
            install.extend(["--store-dir", store])
        run(*install, cwd=stage)
        run("pnpm", "build", cwd=stage)
        deliver = scratch / "deliver"
        deliver.mkdir()
        shutil.copytree(stage / "apps/extension/.output/chrome-mv3", deliver / "extension")
        shutil.copyfile(lock, deliver / "candidate.lock")
        (deliver / "README.txt").write_text("Load the extension/ folder via Chrome developer-mode Load unpacked. "
                                            "Local candidate only; do not publish or redistribute. "
                                            "The lock identifies the verified inputs, not a standalone redistributable source archive.\n")
        os.rename(deliver, out)
    print(json.dumps({"mode": "local-candidate", "sourceCount": len(registry["sources"]),
                      "networkCore": sum(s["core"] for s in registry["sources"]),
                      "networkOptional": sum(s["optional"] for s in registry["sources"])}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--upstreams", type=Path)
    args = parser.parse_args()
    build(args.out, args.upstreams.resolve() if args.upstreams else None)
