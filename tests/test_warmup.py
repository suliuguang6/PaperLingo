# SPDX-License-Identifier: AGPL-3.0-only
"""Verify cold setup, retries and cache reuse without external requests."""
import asyncio
import hashlib
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import warmup


async def check(folder):
    target = folder / "sample.ttf"
    payload = b"sample validated font"
    entry = dict(name=target.name, sha3_256=hashlib.sha3_256(payload).hexdigest())
    hosts = []

    def respond(request):
        hosts.append(request.url.host)
        if len(hosts) == 1:
            return httpx.Response(503)
        if len(hosts) == 2:
            return httpx.Response(200, content=b"broken")
        return httpx.Response(200, content=payload)

    with (patch.object(warmup.assets, "get_cache_file_path", return_value=target),
          patch.object(asyncio, "sleep")):
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            await warmup.fetch(client, "fonts", entry)
            assert target.read_bytes() == payload and len(set(hosts)) == 3
            await warmup.fetch(client, "fonts", entry)
            assert len(hosts) == 3
            try:
                await warmup.fetch(client, "fonts", dict(entry, sha3_256="0"*64))
            except ValueError:
                pass
            else:
                raise AssertionError("invalid digest accepted")
            assert target.read_bytes() == payload and list(folder.iterdir()) == [target]

    for group, entries in warmup.assets.generate_all_assets_file_list().items():
        assert entries
        for item in entries:
            assert all(url.startswith("https://") for url in warmup.sources(group, item["name"]))


with TemporaryDirectory() as tmp:
    asyncio.run(check(Path(tmp)))
print("Layout asset retry and integrity checks passed")
