"""Verify pinned candidate input bytes and flatten only reviewed conditional branches.
Outputs local audit inputs, not redistribution packages. Never executes source directives.
"""
import argparse
import hashlib
import json
import pathlib
import re
import subprocess

CONDITIONS = {"ext_abp": False, "(ext_ublock || adguard)": False, "cap_html_filtering": False, "!env_safari": True, "ext_ubol": False}
INCLUDE = re.compile(r"^%include easylist:([^%]+)%$")
MAX_BYTES = 20 * 1024 * 1024

def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

def preprocess(lines: list[str]) -> tuple[list[str], int]:
    output, stack, active, skipped = [], [], True, 0
    for line in lines:
        if line.startswith("!#if "):
            expression = line[5:].strip()
            if expression not in CONDITIONS:
                raise ValueError(f"unreviewed conditional {expression!r}")
            condition = CONDITIONS[expression]
            stack.append((active, condition, False))
            active = active and condition
        elif line == "!#else":
            if not stack or stack[-1][2]:
                raise ValueError("unmatched/duplicate else")
            parent, condition, _ = stack[-1]
            stack[-1] = (parent, condition, True)
            active = parent and not condition
        elif line == "!#endif":
            if not stack:
                raise ValueError("unmatched endif")
            active, _, _ = stack.pop()
        elif line.startswith("!#") or line.startswith("%include"):
            raise ValueError("unreviewed directive/include")
        elif active:
            output.append(line)
        else:
            skipped += 1
    if stack:
        raise ValueError("unclosed conditional")
    return output, skipped

def prepare(candidate, upstream_root, out):
    results=[]
    for source in candidate["sources"]:
        sid=source["id"]
        repo=(upstream_root/("abpvn" if sid=="vn" else "easylist")).resolve()
        commit=subprocess.check_output(["git","-C",str(repo),"rev-parse","HEAD"],text=True).strip()
        if commit!=source["commit"]:
            raise ValueError(f"{sid}: unpinned checkout")
        files={}
        for record in source["files"]:
            path=(repo/record["path"]).resolve()
            if not path.is_relative_to(repo) or not path.is_file() or path.stat().st_size>MAX_BYTES:
                raise ValueError(f"{sid}: invalid file")
            content=path.read_bytes()
            if sha(content)!=record["sha256"]:
                raise ValueError(f"{sid}: checksum mismatch")
            files[record["path"]]=content.decode("utf-8").splitlines()
        joined=[]
        skipped=0
        if "template" in source:
            path=source["template"]
            used={path}
            for line in files[path]:
                include=INCLUDE.fullmatch(line)
                if include:
                    name=include[1]
                    if name not in files:raise ValueError("unlocked include")
                    used.add(name)
                    body, count=preprocess(files[name])
                    joined.extend(body)
                    skipped+=count
                elif line.startswith("!#") or line.startswith("%include"):
                    raise ValueError("unreviewed template directive")
                else:
                    joined.append(line)
            if used!=set(files):raise ValueError("unused locked template constituent")
        else:
            joined,skipped=preprocess(files["filter/abpvn.txt"])
        body=("\n".join(joined)+"\n").encode()
        if len(body)>MAX_BYTES:raise ValueError("source limit")
        (out/f"{sid}.txt").write_bytes(body)
        results.append({"id":sid,"revision":commit,"flattenedSha256":sha(body),"flattenedBytes":len(body),"flattenedLines":len(joined),"conditionalExcludedLines":skipped,"constituentFiles":len(files)})
    return results

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--upstreams",type=pathlib.Path,required=True)
    p.add_argument("--out",type=pathlib.Path,required=True)
    args=p.parse_args()
    candidate=json.loads(pathlib.Path("filters/upstream-candidates.json").read_text())
    args.out.mkdir(exist_ok=False,parents=True)
    report=prepare(candidate,args.upstreams,args.out)
    print(json.dumps({"mode":"audit-only","sources":report},indent=2))
