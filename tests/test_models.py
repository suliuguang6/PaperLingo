# SPDX-License-Identifier: AGPL-3.0-only
"""Model validation tests on Windows. Do not launch llama.cpp or use real weights."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import worker

def fails(job):
    try:
        worker.local_config(job)
    except worker.Failure:
        return
    raise AssertionError("invalid config was accepted")

with TemporaryDirectory() as folder:
    root=Path(folder)
    model=root/"中文 试译.GGUF"
    server=root/"llama-server.exe"
    # Paths only. No binary is executed.
    entry=dict(name="翻译",path=str(model),device="auto",id="gguf-a")
    job=dict(model=entry,server=str(server))
    fails(job)
    server.touch()
    fails(job)
    model.write_bytes(b"bad"*32)
    fails(job)
    model.write_bytes(b"GGUF"+bytes(20))
    assert worker.local_config(job)==(model,server,"auto",1)
    assert worker.backend_options("auto")==[]
    assert worker.backend_options("cpu")==["-dev","none","-ngl","0"]
    assert worker.backend_options("gpu")==["-ngl","all"]
    for name,slots in [("hy7",3),("hy18",4)]:
        entry.update(id=name,device="auto")
        assert worker.local_config(job)[-1]==slots
        entry.update(device="cpu")
        assert worker.local_config(job)[-1]==1
    entry.update(device="bad")
    fails(job)
    entry.update(device="auto",path="relative.gguf")
    fails(job)
    entry.update(path=str(server))
    fails(job)
    entry.update(path=str(model))
    job["server"]=str(model)
    fails(job)
print("Model configuration checks passed")
