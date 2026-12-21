# SPDX-License-Identifier: AGPL-3.0-only
"""User-initiated, resumable setup of pinned Windows GGUF and llama.cpp assets."""
from contextlib import contextmanager
from hashlib import sha256
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
import time
from typing import NamedTuple
from urllib.error import URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import ZipFile, BadZipFile


class SetupError(Exception):
    pass


class Asset(NamedTuple):
    filename: str
    size: int
    digest: str
    url: str


# The plugin copies its bundled catalog to the private setup directory.
def load_catalog():
    folder = Path(__file__).parent if "__file__" in globals() else Path.cwd()
    catalog = json.loads((folder / "models.json").read_text(encoding="utf-8"))
    models = {}
    for key, entry in catalog.items():
        repo, quant = entry["repo"], entry["quant"]
        if not (re.fullmatch(r"Hy-MT[23]-(1[.]8|7)B", repo)
                and re.fullmatch(r"Q8_0|Q4_K_M", quant)
                and re.fullmatch("[0-9a-f]{64}", entry["sha256"])
                and isinstance(entry["size"], int) and entry["size"] > 0):
            raise SetupError("模型清单无效。")
        filename = f"{repo}-{quant}.gguf"
        url = f"https://huggingface.co/tencent/{repo}-GGUF/resolve/main/{filename}"
        models[key] = Asset(filename, entry["size"], entry["sha256"], url)
    return models


MODELS = load_catalog()
BUILD = "b13364"
RUNTIMES = {}
for backend, size, digest in (
    ("cpu", 27446687, "312da3f8225d9626c19f3acfac6954a5efa2efff5e6cf8c506ae420b2a77e655"),
    ("vulkan", 30695494, "c4fcba215dbe23009d10d10db5622606cf757021ba3448855db5880b5f230c3c"),
):
    filename = f"llama-{BUILD}-bin-win-{backend}-x64.zip"
    RUNTIMES[backend] = Asset(filename, size, digest,
        f"https://github.com/ggml-org/llama.cpp/releases/download/{BUILD}/{filename}")


def emit(**event):
    print(json.dumps(event, ensure_ascii=True), flush=True)


class TLSRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, url):
        if not url.lower().startswith("https://"):
            raise SetupError("下载地址未使用 HTTPS，已停止。")
        return super().redirect_request(req, fp, code, msg, headers, url)


def fingerprint(stream):
    h = sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b""):
        h.update(block)
    return h.hexdigest()


def matches(path, asset):
    if not path.is_file() or path.stat().st_size != asset.size:
        return False
    with path.open("rb") as f:
        return fingerprint(f) == asset.digest


def require_space(root, needed):
    if shutil.disk_usage(root).free < needed + 64 * 1024**2:
        raise SetupError(f"可用空间不足，请至少留出 {needed/1e9+0.1:.1f} GB 或选择其他磁盘。")


def receive(asset, partial, label, opener):
    offset = partial.stat().st_size if partial.exists() else 0
    headers = {"User-Agent":"PaperLingo/3.0", "Accept-Encoding":"identity"}
    if offset:
        headers["Range"] = f"bytes={offset}-"
    req = Request(asset.url, headers=headers)
    with opener.open(req, timeout=45) as response:
        if response.status == 206:
            span = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", response.headers.get("Content-Range", ""))
            if not span or int(span[1]) != offset or int(span[3]) != asset.size or int(span[2]) >= asset.size:
                raise SetupError("下载服务器返回了错误的文件范围，请更换下载源。")
        elif response.status == 200:
            offset = 0  # Server ignored Range. Never append a complete file to a partial.
            require_space(partial.parent, asset.size - (partial.stat().st_size if partial.exists() else 0))
        else:
            raise SetupError("下载服务器返回异常，请稍后重试。")
        length = response.headers.get("Content-Length")
        if length and (not length.isdecimal() or int(length) != asset.size - offset):
            raise SetupError("远程文件大小与发布记录不一致，已停止下载。")
        last = 0
        with partial.open("ab" if offset else "wb") as out:
            while offset < asset.size:
                chunk = response.read(min(1024*512, asset.size-offset))
                if not chunk:
                    raise ConnectionError("download interrupted")
                out.write(chunk)
                offset += len(chunk)
                now = time.monotonic()
                if now-last > .35 or offset == asset.size:
                    last = now
                    emit(label=f"正在下载{label} · {offset/1e6:.0f} / {asset.size/1e6:.0f} MB",
                         progress=int(100*offset/asset.size))


def download(asset, folder, label, opener=None):
    folder.mkdir(parents=True, exist_ok=True)
    dest = folder / asset.filename
    partial = dest.with_name(dest.name + ".part")
    if dest.exists():
        emit(label=f"正在核对已有{label}…")
        if matches(dest, asset):
            return dest
        raise SetupError(f"已有同名文件与预期不符，未覆盖。请选择其他安装位置或移走 {dest.name}。")
    if partial.is_symlink() or (partial.exists() and
            (not partial.is_file() or partial.stat().st_nlink != 1 or partial.stat().st_size > asset.size)):
        raise SetupError("未完成的下载文件异常，请选择新的安装位置。")
    require_space(folder, asset.size - (partial.stat().st_size if partial.exists() else 0))
    opener = opener or build_opener(TLSRedirect())
    for attempt in range(4):
        if partial.exists() and partial.stat().st_size == asset.size:
            break
        try:
            emit(label=f"正在连接{label}下载源…")
            receive(asset, partial, label, opener)
            break
        except (URLError, http.client.HTTPException, OSError) as exc:
            if attempt == 3:
                hint = "，也可切换模型下载源" if asset.filename.endswith(".gguf") else "，请检查 GitHub 连接"
                raise SetupError(f"{label}下载中断（{getattr(exc,'code',None) or type(exc).__name__}）。请重试续传{hint}。") from exc
            emit(label=f"连接中断，正在重试（{attempt+1}/3）…")
            time.sleep(2 ** attempt)
    emit(label=f"正在校验{label}的 SHA-256…")
    if not matches(partial, asset):
        partial.unlink(missing_ok=True)
        raise SetupError(f"{label}校验失败。已丢弃损坏的临时下载，请重新安装。")
    partial.rename(dest)
    return dest


def unpack(archive, target):
    # Only called with a package verified against its pinned SHA-256.
    with ZipFile(archive) as z:
        members = z.infolist()
        names = {i.filename.casefold() for i in members}
        if len(names) != len(members) or "llama-server.exe" not in names or any(
                not re.fullmatch(r"[a-zA-Z0-9_+.-]+", i.filename) or i.filename in (".", "..")
                for i in members):
            raise SetupError("运行库目录结构与预期不符。")
        if target.exists():
            if {p.name.casefold() for p in target.iterdir()} != names:
                raise SetupError("安装目录包含其他文件，请更换安装位置。")
            for info in members:
                path = target / info.filename
                with z.open(info) as source, path.open("rb") as existing:
                    if fingerprint(source) != fingerprint(existing):
                        raise SetupError("运行库文件已变化，请更换安装位置。")
        else:
            require_space(target.parent, sum(i.file_size for i in members))
            with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
                stage = Path(tmp) / "runtime"
                stage.mkdir()
                for info in members:
                    with z.open(info) as source, (stage / info.filename).open("xb") as out:
                        shutil.copyfileobj(source, out)
                stage.rename(target)
    return target / "llama-server.exe"


@contextmanager
def exclusive(root):
    import msvcrt
    root.mkdir(parents=True, exist_ok=True)
    with (root / ".install.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            raise SetupError("该目录正在安装中，请等待当前安装完成。") from exc
        yield  # Windows releases the lock when the handle closes, including cancellation.


def checked_path(value):
    path = Path(value)
    if not path.is_absolute() or not re.fullmatch(r"[a-zA-Z]:", path.drive):
        raise SetupError("请选择本地磁盘上的目录。")
    return path


def install(job):
    root = checked_path(job["root"])
    model = MODELS[job["preset"]]
    if job.get("mirror"):
        model = model._replace(url=model.url.replace("huggingface.co/", "hf-mirror.com/"))
    with exclusive(root):
        weights = None
        for value in job.get("known", []):
            path = checked_path(value)
            if path.suffix.lower() != ".gguf":
                continue
            try:
                if path.is_file() and path.stat().st_size == model.size:
                    emit(label="正在验证已导入的模型…")
                    if matches(path, model):
                        weights = path
                        break
            except OSError:
                continue
        server = checked_path(job["server"]) if job.get("server") else None
        if server and (server.name.lower() != "llama-server.exe" or not server.is_file()):
            server = None
        if not server or job.get("cpu"):
            has_vulkan = (Path(os.environ["SystemRoot"]) / "System32/vulkan-1.dll").is_file()
            backend = "vulkan" if has_vulkan and not job.get("cpu") else "cpu"
            package = download(RUNTIMES[backend], root/"packages", "运行库")
            emit(label="正在准备本地推理程序…")
            server = unpack(package, root/f"{BUILD}-{backend}")
        if not weights:
            weights = download(model, root/"models", "模型")
        emit(done=True, server=str(server), path=str(weights))


if __name__ == "__main__":
    try:
        install(json.loads(sys.stdin.buffer.readline()))
    except SetupError as exc:
        emit(error=str(exc))
    except (OSError, BadZipFile) as exc:
        emit(error=f"安装目录读写失败（{type(exc).__name__}）。请检查权限和可用空间。")
    except Exception as exc:
        emit(error=f"安装失败（{type(exc).__name__}）。请检查安装位置和网络。")
