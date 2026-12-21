# SPDX-License-Identifier: AGPL-3.0-only
"""Offline checks. Requires the same Python environment as the plugin."""
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace as NS
import asyncio
import os
import sys
import time
from xml.etree import ElementTree
import pymupdf

src = Path(__file__).resolve().parents[1] / "src"
sys.path.insert(0, str(src))
import worker

panel = ElementTree.parse(src / "panel.xhtml")
settings = ElementTree.parse(src / "settings.xhtml")
for field in ("pickModel","management","device","server","python","addPath","installModel","installDir","modelSource","cpuOnly","preset"):
    assert settings.find(f".//*[@id='{field}']") is not None
assert panel.find(".//*[@id='summary']").get("hidden") == "hidden"
try:
    asyncio.run(worker.run({"engine":"web"}))
except worker.Failure:
    pass
else:
    raise AssertionError("This engine has been removed")

cwd=Path.cwd()
with TemporaryDirectory() as tmp:
    try:
        os.chdir(tmp)
        with pymupdf.open() as doc:
            for i in range(5):
                doc.new_page()
            doc.save("source.pdf")
        for selection,expected in [("",5),("1",1),("2-4",3),("5",1)]:
            path,count=worker.prepare({"pages":selection})
            with pymupdf.open(path) as doc:
                assert count==len(doc)==expected
        for invalid in ("6","0","4-2"):
            try:
                worker.prepare({"pages":invalid})
            except worker.Failure:
                continue
            raise AssertionError(invalid)
    finally:
        os.chdir(cwd)

class Fake:
    limit=4
    def translate(self,rows,instruction):
        time.sleep(0.03)
        return rows

batch=worker.Batches(Fake(),"")
assert batch.submit(["hello","hello","there"])==["hello","hello","there"]
assert batch.calls==2 and len(batch.cache)==2 and batch.translation_seconds>=0.055
baseline=batch.translation_seconds
assert batch.submit(["there"])==["there"]
assert batch.calls==2 and batch.translation_seconds==baseline
print("Summary checks passed")

ids = [node.get("id") for tree in (panel,settings) for node in tree.iter() if node.get("id")]
assert len(ids)==len(set(ids))
for field in ("go","trial","settingsButton","engine","skipRefs","useTerms","back"):
    assert panel.find(f".//*[@id='{field}']") is not None
scope = list(panel.find(".//*[@id='scope']"))
assert [option.get("value") for option in scope] == ["", "range"]
assert scope[0].get("selected") == "selected"

def page(*lines):
    return NS(pdf_paragraph=[NS(unicode=t,layout_label="text") for t in lines])

for heading in ("References","6. REFERENCES","VI. Bibliography","参考文献：","參考文獻"):
    docs = NS(page=[page("References ..... 12","Many references are used.",heading,"[1] Smith"),
                    page("[2] Doe","Appendix A. Proofs","Last section")])
    assert [p.unicode for p in worker.reference_blocks(docs)] == [heading, "[1] Smith", "[2] Doe"]
    stats = {"skipped":0}
    original = [p.pdf_paragraph for p in docs.page]
    class Dummy:
        def translate(self, doc):
            assert [len(p.pdf_paragraph) for p in doc.page] == [2,2]
            return "ok"
    assert worker.with_reference_filter(Dummy,stats)().translate(docs)=="ok"
    assert stats["skipped"]==3 and all(p.pdf_paragraph is x for p,x in zip(docs.page, original))

    class Cancelled:
        def translate(self, doc):
            raise InterruptedError

    try:
        worker.with_reference_filter(Cancelled,stats)().translate(docs)
    except InterruptedError:
        assert all(p.pdf_paragraph is x for p,x in zip(docs.page, original))
    else:
        raise AssertionError("interruption swallowed")

print("Panel and reference section checks passed")
