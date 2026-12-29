"""Build a portable offline ZIP and check the extracted app on synthetic data."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
FILES = {
    "START.md": ROOT / "docs" / "quickstart.md",
    **{name: ROOT / name for name in ("LICENSE", "NOTICE", "THIRD_PARTY.md")},
    **{name: DIST / name for name in (
        "review.html", "THIRD-PARTY-NOTICES.txt", "pilot-sources.json", "review.schema.json",
        "examples/room.review.json", "examples/bracket.review.json", "examples/field.review.json",
    )},
}


def main():
    version = json.loads((ROOT / "package.json").read_bytes())["version"]
    destination = DIST / f"review-offline-{version}.zip"
    with TemporaryDirectory(prefix="review offline ") as folder:
        target = Path(folder)
        candidate = target / destination.name
        with ZipFile(candidate, "x") as archive:
            for name, source in sorted(FILES.items()):
                if source.is_symlink() or source.resolve() != source:
                    raise ValueError(f"Unexpected ZIP input for {name}")
                entry = ZipInfo(name, (2000, 1, 1, 0, 0, 0))
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, source.read_bytes(), compress_type=ZIP_DEFLATED)

        with ZipFile(candidate) as archive:
            if sorted(archive.namelist()) != sorted(FILES) or archive.testzip():
                raise ValueError("Unexpected ZIP contents")
            for name, source in FILES.items():
                data = archive.read(name)
                if data != source.read_bytes():
                    raise ValueError(f"Unexpected ZIP bytes for {name}")
                output = target / "exchange" / name
                output.parent.mkdir(parents=True, exist_ok=True)
                output.write_bytes(data)

        # The app must work even when copied away from everything else.
        (target / "standalone.html").write_bytes((target / "exchange" / "review.html").read_bytes())
        subprocess.run(["node", "scripts/standalone.mjs", folder], cwd=ROOT, check=True, timeout=180)
        data = candidate.read_bytes()
        destination.write_bytes(data)
        print(f"{destination.name} · {len(FILES)} files · sha256 {sha256(data).hexdigest()}")


if __name__ == "__main__":
    main()
