# SPDX-License-Identifier: AGPL-3.0-only
"""Build the Zotero extension and a matching, allow-listed source archive."""
from hashlib import sha256
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DIST = ROOT / "dist"
VERSION = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))["version"]
NAME = "PaperLingo-" + VERSION
RUNTIME = ("manifest.json", "bootstrap.js", "worker.py", "panel.xhtml", "book.svg", "provision.py")
NOTICES = ("LICENSE", "THIRD_PARTY.md")
SOURCES = (
    *("src/" + s for s in RUNTIME), *NOTICES,
    "README.md", "CHANGELOG.md", "CONTRIBUTING.md", "docs/guide.md", "docs/releasing.md",
    "Install-Windows.cmd", "tests/test_provision.py", "requirements.txt", "constraints.txt", "build.py", "setup_env.py", ".gitignore", ".gitattributes",
    ".github/workflows/check.yml", "tests/test_models.py", "tests/test_registry.js",
    "tests/test_summary.py", "tests/test_terms.py", "tests/test_release.py",
)


def pack(target, entries):
    with ZipFile(target, "w") as z:
        for name, path in entries:
            # Normalize checkout newlines and metadata for reproducible builds.
            data = path.read_bytes().replace(b"\r\n", b"\n")
            if name.endswith(".cmd"):
                data = data.replace(b"\n", b"\r\n")
            info = ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(target) as z:
        if z.testzip() is not None:
            raise RuntimeError(f"Invalid archive: {target}")
    print(target)


def build_xpi():
    DIST.mkdir(exist_ok=True)
    for name in ("panel.xhtml", "book.svg"):
        ElementTree.parse(SRC / name)
    for script in ("worker.py", "provision.py"):
        compile((SRC / script).read_bytes(), script, "exec")
    target = DIST / (NAME + ".xpi")
    pack(target, [(s, SRC / s) for s in RUNTIME] + [(s, ROOT / s) for s in NOTICES])
    return target


def build():
    xpi = build_xpi()
    source = DIST / (NAME + "-Windows.zip")
    pack(source, [(f"PaperLingo/{s}", ROOT / s) for s in SOURCES])
    (DIST / "SHA256SUMS.txt").write_text(
        "".join(f"{sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in (xpi, source)),
        encoding="ascii", newline="\n",
    )


if __name__ == "__main__":
    build()
