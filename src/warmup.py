# SPDX-License-Identifier: AGPL-3.0-only
"""Warm BabelDOC's cache with bounded concurrency and per-file retries."""
import asyncio
import hashlib
import os
from pathlib import Path
from uuid import uuid4

import httpx
from babeldoc.assets import assets


def sources(group, name):
    if group == "tiktoken":
        return ["https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken"]
    if group == "models":
        return [assets.DOC_LAYOUT_ONNX_MODEL_URL[key] for key in ("huggingface", "modelscope")]
    urls = {"fonts": assets.FONT_URL_BY_UPSTREAM, "cmap": assets.CMAP_URL_BY_UPSTREAM}[group]
    return [urls[key](name) for key in ("github", "huggingface", "modelscope")]


async def fetch(client, group, entry):
    name, digest = entry["name"], entry["sha3_256"]
    target = assets.get_cache_file_path(name, group)
    if assets.verify_file(target, digest):
        return
    urls = sources(group, name)
    for attempt in range(6):
        tmp = target.with_name(".paperlingo-" + uuid4().hex + ".part")
        try:
            sha = hashlib.sha3_256()
            async with client.stream("GET", urls[attempt % len(urls)]) as response:
                response.raise_for_status()
                with tmp.open("xb") as out:
                    async for chunk in response.aiter_bytes(256 * 1024):
                        out.write(chunk)
                        sha.update(chunk)
            if sha.hexdigest() != digest:
                raise ValueError("Invalid asset checksum")
            os.replace(tmp, target)
            return
        except (httpx.HTTPError, ValueError):
            if attempt == 5:
                raise
        finally:
            tmp.unlink(missing_ok=True)
        await asyncio.sleep(min(2 ** attempt, 5))


async def prepare():
    manifest = assets.generate_all_assets_file_list()
    jobs = [(group, entry) for group in ("models", "tiktoken", "fonts", "cmap")
            for entry in manifest[group]]
    limit = asyncio.Semaphore(5)
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        async def run(group, entry):
            async with limit:
                await fetch(client, group, entry)
        tasks = [run(*job) for job in jobs]
        for count, task in enumerate(asyncio.as_completed(tasks), 1):
            await task
            print(f"asset {count}/{len(tasks)}", flush=True)


if __name__ == "__main__":
    asyncio.run(prepare())
    # Check the prepared cache with BabelDOC itself before enabling the runtime.
    assets.warmup()
