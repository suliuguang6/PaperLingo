# SPDX-License-Identifier: AGPL-3.0-only
"""Run from a source checkout after python build.py."""
from hashlib import sha256
from pathlib import Path
import json
import re
import sys
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from build import DIST, NAME, SOURCES, VERSION, RUNTIME, NOTICES

xpi, src = DIST / (NAME + ".xpi"), DIST / (NAME + "-Windows.zip")
with ZipFile(xpi) as plugin, ZipFile(src) as code:
    assert plugin.testzip() is None and code.testzip() is None
    assert sorted(plugin.namelist()) == sorted(RUNTIME + NOTICES)
    assert sorted(code.namelist()) == sorted("PaperLingo/" + s for s in SOURCES)
    for p in plugin.namelist():
        assert plugin.read(p) == code.read("PaperLingo/" + ("" if p in NOTICES else "src/") + p)
    deps = {}
    for line in plugin.read("windows-312.lock").decode("ascii").splitlines():
        if not line or line.startswith("#"):
            continue
        match = re.fullmatch(r"https://files\.pythonhosted\.org/packages/[\w/]+/([^-]+)-([^-]+)-[\w.+-]+\.whl --hash=sha256:[0-9a-f]{64}",line)
        assert match, line
        name = match[1].lower().replace("_","-").replace(".","-")
        assert name not in deps
        deps[name] = match[2]
    for f in ("requirements.txt","constraints.txt"):
        for name,version in re.findall(r"^([\w.-]+)==([\w.]+)",code.read("PaperLingo/"+f).decode(),re.M):
            assert deps.get(name.lower().replace("_","-").replace(".","-")) == version, name
    launcher = code.read("PaperLingo/Install-Windows.cmd")
    assert b"setup_env.py --quick" in launcher and b"\r\n" in launcher
    assert b"provision.py" in plugin.read("bootstrap.js")
    assert VERSION in plugin.read("settings.xhtml").decode("utf-8")
    assert all(name.encode() in plugin.read("bootstrap.js")
               for name in ("models.json","panel.xhtml","settings.xhtml"))
    catalog = json.loads(plugin.read("models.json"))
    assert catalog["mt3-18"]["size"] == 1908528448
    assert catalog["mt3-7"]["size"] == 5145531232
    assert b"GNU AFFERO GENERAL PUBLIC LICENSE" in plugin.read("LICENSE")
    assert b"testPanel" not in plugin.read("bootstrap.js")
    assert b"codex.exe" in plugin.read("worker.py")
    for p in code.namelist():
        assert not re.search(rb"[A-Za-z]:[\\/]+Users[\\/]+",code.read(p),re.I), p
        assert not p.lower().endswith((".pdf",".gguf",".sqlite",".xpi",".exe",".dll"))
    for path in (root / s for s in SOURCES if s.endswith(".md")):
        for ref in re.findall(r"\]\(([^)\s]+)\)",path.read_text(encoding="utf-8")):
            if not ref.startswith(("https://","#")):
                assert (path.parent/ref.split("#")[0]).is_file(), (path,ref)
    assert VERSION in (root / "CHANGELOG.md").read_text(encoding="utf-8")
checks = (DIST / "SHA256SUMS.txt").read_text(encoding="ascii").splitlines()
assert checks == [f"{sha256(p.read_bytes()).hexdigest()}  {p.name}" for p in (xpi,src)]
print("Release checks passed")
