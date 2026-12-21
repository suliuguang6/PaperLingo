# SPDX-License-Identifier: AGPL-3.0-only
"""Build the Zotero extension and a matching, allow-listed source archive."""
from hashlib import sha256
import argparse
import json
import re
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DIST = ROOT / "dist"
VERSION = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))["version"]
NAME = "PaperLingo-" + VERSION
RUNTIME = ("models.json", "manifest.json", "bootstrap.js", "worker.py", "panel.xhtml", "settings.xhtml", "book.svg", "provision.py", "warmup.py", "windows-312.lock")
NOTICES = ("LICENSE", "THIRD_PARTY.md")
SOURCES = (
    *("src/" + s for s in RUNTIME), *NOTICES,
    "README.md", "CHANGELOG.md", "CONTRIBUTING.md", "docs/guide.md",
    "Install-Windows.cmd", "tests/test_provision.py", "requirements.txt", "constraints.txt", "build.py", "setup_env.py", ".gitignore", ".gitattributes",
    ".github/workflows/check.yml", "tests/test_models.py", "tests/test_registry.js", "tests/test_runtime.js", "tests/test_warmup.py",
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
    for name in ("panel.xhtml", "settings.xhtml", "book.svg"):
        ElementTree.parse(SRC / name)
    for script in ("worker.py", "provision.py", "warmup.py"):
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


def generate_lock(report):
    """Pin the wheel URLs and digests from a clean Windows pip resolution."""
    data = json.loads(report.read_bytes())
    env = data["environment"]
    if (env["sys_platform"], env["python_version"], env["platform_machine"].lower()) != ("win32","3.12","amd64"):
        raise ValueError("Generate the report with Windows x64 CPython 3.12")
    rows = []
    for item in data["install"]:
        info = item["download_info"]
        url = info["url"]
        digest = info["archive_info"]["hashes"]["sha256"]
        if not (re.fullmatch(r"https://files\.pythonhosted\.org/packages/[\w./%+-]+\.whl", url)
                and re.fullmatch(r"[0-9a-f]{64}", digest)):
            raise ValueError("Unexpected wheel source or digest")
        rows.append(url + " --hash=sha256:" + digest)
    if not rows or len(set(rows)) != len(rows):
        raise ValueError("Incomplete pip report")
    rows.sort(key=lambda row: row.split("/")[-1].lower())
    (SRC / "windows-312.lock").write_text(
        "# Windows x64 / CPython 3.12. Generated from the pip report for requirements.txt.\n"
        + "\n".join(rows) + "\n", encoding="ascii", newline="\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--lock", type=Path, help="Regenerate the Windows lock from a pip report")
    args = parser.parse_args()
    if args.lock:
        generate_lock(args.lock)
    build()
