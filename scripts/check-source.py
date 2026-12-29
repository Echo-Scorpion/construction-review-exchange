"""Rebuild the app from explicit sources with a fresh, offline dependency tree."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import json
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
NPM = shutil.which("npm.cmd" if os.name == "nt" else "npm")
PACKAGE = json.loads((ROOT / "package.json").read_bytes())
TESTS = [name for name in PACKAGE["scripts"]["test"].split() if name.startswith("tests/")]
SOURCES = (
    "package.json", "package-lock.json", "cli.mjs", "demo.mjs", "verify.py", "SPEC.md",
    "LICENSE", "NOTICE", "src/*.mjs", "ui/*.mjs", "ui/*.css", "tests/annex.mjs",
    "pilot/fixtures.mjs", "pilot/sleeve.jpg", "scripts/build.mjs",
    *TESTS,
    *(path for path in PACKAGE["files"]
      if path.startswith(("examples/", "expected/"))),
)
GENERATED = ("review.html", "review.schema.json", "pilot-sources.json", "THIRD-PARTY-NOTICES.txt",
             "examples/room.review.json", "examples/bracket.review.json", "examples/field.review.json")


def main():
    if not TESTS:
        raise ValueError("Expected named test files")
    if not NPM:
        raise RuntimeError("npm is required")
    with TemporaryDirectory(prefix="clean review sources ") as folder:
        target = Path(folder)

        def run(*args):
            subprocess.run(args, cwd=target, check=True, timeout=420,
                           env={**os.environ, "PYTHONUTF8": "1", "npm_config_offline": "true"})

        for pattern in SOURCES:
            files = sorted(ROOT.glob(pattern))
            if not files:
                raise FileNotFoundError(pattern)
            for source in files:
                if source.is_symlink() or not source.is_file() or not source.resolve().is_relative_to(ROOT):
                    raise ValueError("Expected a file from this project")
                dest = target / source.relative_to(ROOT)
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, dest)
        run(NPM, "ci", "--offline", "--ignore-scripts", "--no-audit", "--no-fund")
        run("node", "scripts/build.mjs")
        for filename in GENERATED:
            result = (target / "dist" / filename).read_bytes()
            if result != (ROOT / "dist" / filename).read_bytes():
                raise ValueError("Non-reproducible output " + filename)
        run(sys.executable, "-B", "verify.py", "--run", "node", "cli.mjs")
        run("node", "demo.mjs")
        run(NPM, "test")
        print(f"Clean build matched all {len(GENERATED)} outputs byte for byte.")


if __name__ == "__main__":
    main()
