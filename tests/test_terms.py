# SPDX-License-Identifier: AGPL-3.0-only
"""Offline glossary tests, independent of Zotero and inference engines."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from worker import glossary, matches, Batches

terms = "thermal conductivity = 热导率\nthermal conductivity = 导热系数\nAI = 人工智能\n任务分配 → task allocation\n私有词条 = private term\ninvalid"
zh = glossary(dict(terms=terms,lang="zh"))
en = glossary(dict(terms=terms,lang="en"))
assert matches(zh,"Thermal\nconductivity",550)==["thermal conductivity 翻译成 导热系数"]
assert matches(zh,"tasks in brain tissue",550)==[]
assert matches(zh,"a task allocation algorithm",550)==["task allocation 翻译成 任务分配"]
assert matches(en,"通过任务分配提升效率",550)==["任务分配 翻译成 task allocation"]
assert matches(en,"样品的导热系数",550)==["导热系数 翻译成 thermal conductivity"]
assert matches(en,"人工智能",1)==[]
assert glossary({"lang":"en"})==[]

class Mock:
    def translate(self,rows,instruction):
        self.prompt=instruction
        return rows
client=Mock()
batch=Batches(client,"translate",zh)
batch.submit(["AI algorithms"])
assert "人工智能" in client.prompt and "私有词条" not in client.prompt
batch.submit(["Not related"])
assert client.prompt=="translate"
print("Glossary checks passed",file=sys.stderr)
