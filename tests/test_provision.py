# SPDX-License-Identifier: AGPL-3.0-only
"""No external traffic or real models. Exercise resume and setup failure paths."""
import contextlib
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import provision as p


class Reply(BytesIO):
    def __init__(self, data, span=None):
        super().__init__(data)
        self.status = 206 if span else 200
        self.headers = {"Content-Range": span}


class MockServer:
    def __init__(self, *replies):
        self.replies = iter(replies)
        self.ranges = []

    def open(self, request, timeout):
        self.ranges.append(request.get_header("Range"))
        return next(self.replies)


class SetupTests(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.payload = b"GGUFabcdefgh"
        self.asset = p.Asset("demo.gguf", 12, sha256(self.payload).hexdigest(), "https://example.invalid/demo")
        self.dest = self.root / self.asset.filename
        self.part = self.root / (self.asset.filename+".part")
        for patcher in (patch.object(p, "emit"), patch.object(p.time, "sleep")):
            patcher.start()
            self.addCleanup(patcher.stop)

    def fetch(self, server):
        return p.download(self.asset, self.root, "model", server)

    def test_catalog(self):
        self.assertEqual(next(iter(p.MODELS)), "mt3-18")
        self.assertEqual(p.MODELS["mt3-7"].filename, "Hy-MT3-7B-Q4_K_M.gguf")
        self.assertEqual(len({m.digest for m in p.MODELS.values()}), len(p.MODELS))
        for key in ("hy18", "hy7", "mt3-small", "mt3-large"):
            self.assertIn(key, p.MODELS)

    def test_interruption_and_resume(self):
        server = MockServer(Reply(b"GGUF"), Reply(b"abcdefgh", "bytes 4-11/12"))
        self.assertEqual(self.fetch(server).read_bytes(), self.payload)
        self.assertEqual(server.ranges, [None, "bytes=4-"])
        self.assertFalse(self.part.exists())
        self.assertEqual(self.fetch(MockServer()), self.dest)

    def test_restart_after_cancel(self):
        self.part.write_bytes(b"GGUF")
        self.assertEqual(self.fetch(MockServer(Reply(self.payload))).read_bytes(), self.payload)
        self.dest.rename(self.part)
        self.assertEqual(self.fetch(MockServer()).read_bytes(), self.payload)

    def test_invalid_range_and_digest(self):
        self.part.write_bytes(b"GGUF")
        with self.assertRaises(p.SetupError):
            self.fetch(MockServer(Reply(b"abcdefgh", "bytes 1-8/12")))
        self.assertEqual(self.part.read_bytes(), b"GGUF")
        with self.assertRaises(p.SetupError):
            self.fetch(MockServer(Reply(b"x"*12)))
        self.assertFalse(self.part.exists())
        self.assertFalse(self.dest.exists())

    def test_do_not_replace_user_files(self):
        self.dest.write_bytes(b"personal")
        with self.assertRaises(p.SetupError):
            self.fetch(MockServer())
        self.assertEqual(self.dest.read_bytes(), b"personal")

    def test_insufficient_space(self):
        with patch.object(p.shutil,"disk_usage") as usage:
            usage.return_value.free = 0
            with self.assertRaises(p.SetupError):
                self.fetch(MockServer())

    def test_runtime_archive(self):
        archive = self.root / "test.zip"
        with ZipFile(archive, "w") as z:
            z.writestr("llama-server.exe", b"fixture")
            z.writestr("ggml.dll", b"fixture")
        target = self.root / "bin"
        for _ in range(2):
            self.assertEqual(p.unpack(archive, target), target / "llama-server.exe")
        (target / "ggml.dll").write_bytes(b"changed")
        with self.assertRaises(p.SetupError):
            p.unpack(archive, target)
        with ZipFile(archive, "a") as z:
            z.writestr("../bad.dll", b"fixture")
        with self.assertRaises(p.SetupError):
            p.unpack(archive, self.root / "bin2")
        self.assertFalse((self.root / "bad.dll").exists())

    def test_reuse_weights_and_server(self):
        self.dest.write_bytes(self.payload)
        server = self.root / "llama-server.exe"
        server.touch()
        job = dict(root=str(self.root),server=str(server),preset="hy18",known=[str(self.dest)])
        with patch.dict(p.MODELS,hy18=self.asset), patch.object(p, "exclusive", return_value=contextlib.nullcontext()), \
             patch.object(p, "download",side_effect=AssertionError("unexpected download")):
            p.install(job)
            p.emit.assert_called_with(done=True,server=str(server),path=str(self.dest))


if __name__ == "__main__":
    unittest.main()
