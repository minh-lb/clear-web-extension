"""Reproducible development ZIP; intentionally not a Chrome Web Store release."""
from pathlib import Path
import hashlib, zipfile, json
root=Path("apps/extension/.output/chrome-mv3")
if json.loads((root/"rules/source-registry.json").read_text())["mode"]!="fixture":
    raise SystemExit("Refusing to package real-source candidate for distribution")
out=Path("release-evidence")
out.mkdir(exist_ok=True)
def package(dest):
    with zipfile.ZipFile(dest,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for p in sorted(root.rglob("*")):
            if not p.is_file():continue
            info=zipfile.ZipInfo(p.relative_to(root).as_posix(),date_time=(1980,1,1,0,0,0))
            info.create_system=3
            info.external_attr=0o100644<<16
            info.compress_type=zipfile.ZIP_DEFLATED
            z.writestr(info,p.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    return hashlib.sha256(dest.read_bytes()).hexdigest()
a=out/"clear-web-development.zip"
b=out/"reproducible-check.zip"
digest=package(a)
assert digest==package(b),"non-reproducible development archive"
b.unlink()
(out/"SHA256SUMS.txt").write_text(f"{digest}  {a.name}\n")
print("Development SHA256:",digest)
