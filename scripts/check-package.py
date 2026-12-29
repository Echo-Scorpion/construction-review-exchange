"""Test the exact tarball, outside the checkout and without network access."""
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
NPM = shutil.which("npm.cmd" if os.name == "nt" else "npm")
CASES = ("01-mixed-revisions", "02-wrong-project", "03-duplicate-id", "04-camera-and-bounds",
         "05-equivalent-positions", "06-unknown-units")
MODULES = ("index", "json", "room", "file", "schema", "review", "location", "comment-id", "bcf", "bcf-read", "bcf-write")
ALLOW = {
    "package.json", "README.md", "SPEC.md", "verify.py", "cli.mjs", "demo.mjs",
    "LICENSE", "NOTICE", "THIRD_PARTY.md", "SECURITY.md", "CODE_OF_CONDUCT.md", "CONTRIBUTING.md",
    "docs/images/room-revision.png", "docs/images/bracket-comparison.png",
    "docs/contract.md", "docs/interchange.md", "docs/verification.md", "docs/quickstart.md",
    "dist/review.html", "dist/review.schema.json", "dist/pilot-sources.json", "dist/THIRD-PARTY-NOTICES.txt",
    *(f"src/{k}.mjs" for k in MODULES),
    *(f"examples/{k}/{name}.json" for name in ("model", "notes") for k in CASES),
    *(f"expected/{k}.json" for k in CASES),
    *(f"dist/examples/{k}.review.json" for k in ("room", "bracket", "field")),
}


def run(*command, cwd):
    return subprocess.run(command, cwd=cwd, check=True, stdout=subprocess.PIPE,
                          encoding="utf8", errors="replace", timeout=240).stdout


def main():
    if not __debug__:
        raise RuntimeError("Assertions must be enabled")
    if not NPM:
        raise RuntimeError("npm is required")
    with tempfile.TemporaryDirectory(prefix="review consumer ") as scratch:
        target = Path(scratch)
        pack = json.loads(run(NPM, "pack", "--ignore-scripts", "--json", "--pack-destination",
                              str(target), cwd=ROOT))[0]
        tarball = target / pack["filename"]
        assert tarball.parent == target
        with tarfile.open(tarball, "r:gz") as stream:
            members = stream.getmembers()
            actual = {m.name.removeprefix("package/") for m in members}
            assert ALLOW == actual, {"unexpected": actual - ALLOW, "missing": ALLOW - actual}
            assert len(members) == len(ALLOW)
            for m in members:
                name = m.name.removeprefix("package/")
                assert m.name.startswith("package/") and m.isfile()
                data = stream.extractfile(m).read()
                assert data == (ROOT / name).read_bytes(), name
                if name.endswith(".png"):
                    continue
                assert not re.search(rb"file:///|[A-Za-z]:[\\/](?:Users|Documents)[\\/]|/(?:home|Users)/[^/ ]+/", data), name
                if name == "package.json":
                    assert json.loads(data)["license"] == "Apache-2.0"
                if name == "dist/review.html":
                    from html import unescape
                    html = unescape(data.decode("utf8"))
                    for legal in ("LICENSE", "NOTICE", "dist/THIRD-PARTY-NOTICES.txt"):
                        assert (ROOT / legal).read_text("utf8").strip() in html, legal
        # Retain pinned tarball URLs and integrity. A fresh runner with only
        # npm ci's cached files may have no registry metadata for npm install.
        source = json.loads((ROOT / "package-lock.json").read_text("utf8"))["packages"]
        name = pack["name"]
        path = "file:" + tarball.name
        consumer = {"name": "review-consumer", "version": "1.0.0",
                    "dependencies": {name: path}}
        entry = {k: source[""][k] for k in ("version", "dependencies", "bin", "engines")}
        entry.update(resolved=path, integrity=pack["integrity"])
        packages = {"": consumer, "node_modules/" + name: entry}
        for key, row in source.items():
            if key and not row.get("dev"):
                packages[key] = row
        lock = {"lockfileVersion": 3, "requires": True, "packages": packages}
        (target / "package.json").write_text(json.dumps({**consumer, "private": True}), encoding="utf8")
        (target / "package-lock.json").write_text(json.dumps(lock), encoding="utf8")
        run(NPM, "ci", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", cwd=target)
        module = target / "node_modules" / pack["name"]
        assert (module / "dist" / "review.html").is_file()
        cli = target / "node_modules" / ".bin" / ("room-review.cmd" if os.name == "nt" else "room-review")
        output = json.loads(run(str(cli), str(module / "examples" / CASES[0]), cwd=target))
        assert output == json.loads((module / "expected" / (CASES[0] + ".json")).read_text("utf8"))
        print(run(sys.executable, "-B", "verify.py", "--run", "node", "cli.mjs", cwd=module).strip())
        print(run("node", "demo.mjs", cwd=module).strip())
        script = """
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeReview, evaluate, openReview, append } from 'construction-review-exchange';
import { evaluate as room } from 'construction-review-exchange/room';
import { exportBCF, compareBCF, receiveReply } from 'construction-review-exchange/bcf';
if (evaluate !== room || typeof openReview !== 'function' || typeof exportBCF !== 'function')
  throw new Error('Consumer import failed');
const dist=new URL('../dist/',import.meta.resolve('construction-review-exchange'));
const drawing=await decodeReview(await readFile(new URL('examples/bracket.review.json',dist)),{project:'ROOM-7'});
const catalog=JSON.parse(await readFile(new URL('pilot-sources.json',dist),'utf8'));
const active={...catalog.find(a=>a.key==='bracket-D'),project:drawing.project};
const before=await exportBCF(drawing,active);
assert.equal(before.report.topics[0].code,'unsupported_sheet');
const reply={kind:'reply',id:'consumer',issue:'D1',text:'Confirm the upper hole.',attachments:[],
  author:'Engineer',trade:'Steel',at:'2026-05-13T09:00:00Z'};
const returned=await exportBCF(append(drawing,reply),active);
const result=await compareBCF(before.report,returned.bytes);
assert.deepEqual(result.withheld,[]);
assert.equal(result.offers.length,1);
const checked=openReview(await receiveReply(drawing,result.offers[0],true),active);
assert.equal(checked.history('D1')[1].text,reply.text);
assert.equal(checked.decision('D1').code,'revision_mismatch');
assert.equal(checked.original('D1').source,'bracket-C');
"""
        run("node", "--input-type=module", "-e", script, cwd=target)
        digest = hashlib.sha256(tarball.read_bytes()).hexdigest()
        shutil.copyfile(tarball, DIST / tarball.name)
        print(f"Verified {len(ALLOW)} allowed files using the installed CLI and API")
        print(f"{tarball.name} · {tarball.stat().st_size} bytes · sha256 {digest}")


if __name__ == "__main__":
    main()
