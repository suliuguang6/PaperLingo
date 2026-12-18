# SPDX-License-Identifier: AGPL-3.0-only
"""Offline checks. Requires the same Python environment as the plugin."""
from pathlib import Path
from tempfile import TemporaryDirectory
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
for field in ("engine","pickModel","management","device","server","python","addPath","installModel","installDir","modelSource","cpuOnly","preset"):
    assert panel.find(f".//*[@id='{field}']") is not None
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
