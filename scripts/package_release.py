"""Package a verified real-list preview, only after explicit release approval."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import io
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TLDTS_COMMIT = "2dba77d4f3e4c6bfd2cba221c824248e19f1ec60"
PSL_COMMIT = "12c041cdee5e0c1f58bbb79e9b5bb8866d556023"
PSL_SHA256 = "4354ae7182c0999108c563b45831db34692a7deb5c1721cff458be0be115eb0e"


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate_approval(root):
    marker = root / "release-approval.json"
    if not marker.is_file() or not (root / "LICENSE").is_file():
        raise ValueError("Public distribution not approved; missing release approval or project license")
    approval = json.loads(marker.read_text())
    package = json.loads((root / "package.json").read_text())
    if approval != {"license": "GPL-3.0-only", "inventorySha256": sha(root / "filters/upstream-candidates.json"),
                    "lockSha256": sha(root / "pnpm-lock.yaml")} or package.get("license") != approval["license"]:
        raise ValueError("Release approval does not match project license or pinned inputs")
    version = package["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Invalid Chrome release version")
    return version


def validate_candidate(extension, version):
    manifest = json.loads((extension / "manifest.json").read_text())
    registry = json.loads((extension / "rules/source-registry.json").read_text())
    if manifest["manifest_version"] != 3 or manifest["version"] != version or registry["mode"] != "local-candidate":
        raise ValueError("Not a matching real-list candidate")
    sources = {s["id"]: s for s in registry["sources"]}
    if set(sources) != {"ads", "privacy", "vn"}:
        raise ValueError("Incomplete source registry")
    expected = {f"{sid}-{kind}": s[kind] for sid, s in sources.items() for kind in ("core", "optional") if s[kind]}
    groups = manifest["declarative_net_request"]["rule_resources"]
    if len(groups) != len(expected) or {g["id"] for g in groups} != set(expected):
        raise ValueError("Rule groups differ from registry")
    for group in groups:
        if group["path"] != "rules/" + group["id"] + ".json" or group["enabled"] != group["id"].endswith("-core"):
            raise ValueError("Incorrect rule group manifest")
        if len(json.loads((extension / group["path"]).read_text())) != expected[group["id"]]:
            raise ValueError("Rule count mismatch")
    report = json.loads((extension / "rules/compilation-report.json").read_text())
    if {s["id"] for s in report["sources"]} != set(sources):
        raise ValueError("Compilation report differs from source registry")
    for source in report["sources"]:
        sid = source["id"]
        required = {f"{sid}-core.json", f"{sid}-cosmetics.json", f"{sid}-documents.json", f"{sid}-cosmetic-guards.json"}
        if sources[sid]["optional"]:
            required.add(f"{sid}-optional.json")
        if not required.issubset({f["path"] for f in source["files"]}):
            raise ValueError("Missing required compiled artifact in report")
        for name in required:
            if not (extension / "rules" / name).is_file():
                raise ValueError("Missing required compiled artifact")
        for f in source["files"]:
            path = extension / "rules" / f["path"]
            if path.is_file() and sha(path) != f["sha256"]:
                raise ValueError("Compiled filter hash mismatch")
    return sum(expected.values())


def archive_tree(root, out):
    paths = sorted(root.rglob("*"))
    if any(p.is_symlink() for p in paths):
        raise ValueError("Cannot package symlink")
    with zipfile.ZipFile(out, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for p in paths:
            if p.is_file():
                info = zipfile.ZipInfo(p.relative_to(root).as_posix(), date_time=(1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                info.compress_type = zipfile.ZIP_DEFLATED
                z.writestr(info, p.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(out) as z:
        if z.testzip() is not None:
            raise ValueError("ZIP integrity check failed")


def package(candidate, upstreams, out):
    version = validate_approval(ROOT)
    count = validate_candidate(candidate / "extension", version)
    if out.exists() or out.resolve().is_relative_to(ROOT):
        raise ValueError("Choose a new output directory outside the checkout")
    out.mkdir(parents=True)
    with tempfile.TemporaryDirectory() as d:
        stage = Path(d)
        package_root = stage / "package"
        shutil.copytree(candidate, package_root)
        # These are public previews, not store releases or a universal compatibility claim.
        (package_root / "README.txt").write_text(
            "Clear Web Extension " + version + " (preview).\n"
            "Extract, open chrome://extensions, enable Developer mode and Load unpacked the extension folder.\n"
            "Do not delete the extracted folder. Not published to the Chrome Web Store.\n"
            "Real pinned lists; selected Chromium flows tested. Website compatibility is not exhaustively verified.\n"
            "The corresponding source is available in the accompanying source ZIP. See extension/source-notices.\n")
        shutil.copyfile(ROOT / "LICENSE", package_root / "extension/LICENSE")
        shutil.copyfile(ROOT / "NOTICE.md", package_root / "extension/NOTICE.md")
        shutil.copyfile(ROOT / "licenses/MPL-2.0.txt", package_root / "extension/third-party-notices/PSL-MPL-2.0.txt")
        (package_root / "extension/third-party-notices/README.txt").write_text(
            "Third-party runtime package licenses and Public Suffix List notice. See ../NOTICE.md. "
            "Corresponding software and data source are in the accompanying source ZIP.\n")
        (package_root / "extension/source-notices/README.txt").write_text(
            "Public preview. EasyList/EasyPrivacy: The EasyList authors (https://easylist.to/); distributed under GPLv3 terms. "
            "ABPVN: https://github.com/abpvn/abpvn; GPLv3. The filters were transformed by the Clear Web compiler. "
            "See pinned-inventory.json, identity.json, ABPVN-LICENSE.txt, ../LICENSE and ../NOTICE.md. "
            "The corresponding source is provided as a separate source ZIP in the same GitHub release.\n")
        prefix = f"clear-web-v{version}"
        binary = out / f"{prefix}-chrome.zip"
        archive_tree(package_root, binary)
        source = stage / "source"
        source.mkdir()
        with zipfile.ZipFile(io.BytesIO(subprocess.check_output(["git", "-C", str(ROOT), "archive", "--format=zip", "HEAD"]))) as z:
            z.extractall(source / "project")
        inventory = json.loads((ROOT / "filters/upstream-candidates.json").read_text())
        for s in inventory["sources"]:
            upstream = "abpvn" if s["id"] == "vn" else "easylist"
            repo = upstreams / upstream
            head = subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()
            if head != s["commit"]:
                raise ValueError("Unpinned source checkout")
            for f in s["files"]:
                original = repo / f["path"]
                if original.is_symlink() or sha(original) != f["sha256"]:
                    raise ValueError("Upstream file hash mismatch")
                dst = source / "upstream" / upstream / f["path"]
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(original, dst)
        shutil.copyfile(candidate / "candidate.lock", source / "candidate.lock")
        # Exact source packages for runtime components (including generated PSL trie), not their installed environment.
        names = ["preact", "tldts", "tldts-core", "@wxt-dev/browser", "tailwindcss"]
        for name in names:
            matches = list((ROOT / "node_modules/.pnpm").glob(name.replace("/", "+") + "@*/node_modules/" + name))
            if len(matches) != 1:
                raise ValueError("Runtime dependency source not uniquely installed")
            shutil.copytree(matches[0], source / "dependencies" / name, ignore=shutil.ignore_patterns("node_modules"))
        for name, commit in (("tldts", TLDTS_COMMIT), ("publicsuffix", PSL_COMMIT)):
            repo = upstreams / name
            if subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip() != commit:
                raise ValueError("Unpinned PSL source checkout")
        psl = upstreams / "publicsuffix/public_suffix_list.dat"
        if sha(psl) != PSL_SHA256:
            raise ValueError("PSL source hash mismatch")
        generated_trie = source / "dependencies/tldts/src/data/trie.ts"
        if generated_trie.read_bytes() != (upstreams / "tldts/packages/tldts/src/data/trie.ts").read_bytes():
            raise ValueError("Installed tldts trie differs from pinned code")
        gitlink = subprocess.check_output(["git", "-C", str(upstreams / "tldts"), "ls-tree", "HEAD", "publicsuffix"], text=True)
        if gitlink.split()[2] != PSL_COMMIT:
            raise ValueError("PSL submodule pin mismatch")
        for name in ("tldts", "abpvn"):
            with zipfile.ZipFile(io.BytesIO(subprocess.check_output(["git", "-C", str(upstreams / name), "archive", "--format=zip", "HEAD"]))) as z:
                z.extractall(source / "upstream-projects" / name)
        (source / "upstream-projects/publicsuffix").mkdir()
        shutil.copyfile(psl, source / "upstream-projects/publicsuffix/public_suffix_list.dat")
        shutil.copyfile(upstreams / "publicsuffix/LICENSE", source / "upstream-projects/publicsuffix/LICENSE")
        (source / "README.txt").write_text("Exact Clear Web project source, licensed upstream filter inputs, candidate lock "
            "and installed versions of runtime source packages. Rebuild from project using documented pinned toolchain. "
            "See project/NOTICE.md for source licenses.\n")
        source_zip = out / f"{prefix}-source.zip"
        archive_tree(source, source_zip)
        (out / "SHA256SUMS.txt").write_text(f"{sha(binary)}  {binary.name}\n{sha(source_zip)}  {source_zip.name}\n")
    print(json.dumps({"version": version, "networkRules": count, "zipBytes": binary.stat().st_size}))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--candidate", type=Path, required=True)
    p.add_argument("--upstreams", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()
    package(args.candidate.resolve(), args.upstreams.resolve(), args.out.resolve())
