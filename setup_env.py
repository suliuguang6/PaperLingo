# SPDX-License-Identifier: AGPL-3.0-only
"""Prepare a local Python environment. Never changes the Zotero profile."""
import argparse
import os
from pathlib import Path
import subprocess
import sys

from build import ROOT, build_xpi


def main():
    # Redirected output on Windows can default to a non-Unicode code page.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="在项目内准备 PaperLingo 的独立 Python 环境和 XPI。")
    parser.add_argument("--skip-warmup", action="store_true", help="仅在已缓存排版资源时跳过预热")
    parser.add_argument("--quick", action="store_true", help="把环境放在插件可识别的当前用户专用目录")
    args = parser.parse_args()
    if sys.platform != "win32" or sys.maxsize < 2**32 or sys.version_info[:2] != (3, 12):
        raise SystemExit("请在 Windows x64 上使用 Python 3.12（64 位）运行。")
    env_dir = ROOT / ".venv"
    if args.quick:
        local = Path(os.environ.get("LOCALAPPDATA", ""))
        if not local.is_absolute():
            raise SystemExit("无法定位本地应用目录，请使用手动安装方式。")
        env_dir = local / "PaperLingo" / "python312"
    python = env_dir / "Scripts/python.exe"
    env = dict(os.environ, PYTHONUTF8="1", PIP_DISABLE_PIP_VERSION_CHECK="1")

    def run(*cmd):
        subprocess.run(cmd, cwd=ROOT, env=env, check=True)

    if not env_dir.exists():
        print("正在创建独立环境…", flush=True)
        run(sys.executable, "-I", "-m", "venv", env_dir)
    if not python.is_file() or not (env_dir / "pyvenv.cfg").is_file():
        raise SystemExit("已有 .venv 目录不完整。请在新的目录解压项目后重试。")
    run(python, "-I", "-c", "import sys; assert sys.prefix != sys.base_prefix and sys.version_info[:2] == (3, 12)")
    print("正在安装排版依赖…", flush=True)
    run(python, "-I", "-m", "pip", "install", "--prefer-binary", "-r", ROOT / "requirements.txt")
    run(python, "-I", "-m", "pip", "check")
    print("正在验证排版组件，首次加载可能需要几分钟…", flush=True)
    run(python, "-I", "-c", "import pymupdf, httpx, joblib; from babeldoc.format.pdf.high_level import async_translate")
    if not args.skip_warmup:
        print("正在下载并校验排版资源…", flush=True)
        run(env_dir / "Scripts/babeldoc.exe", "--warmup")
    xpi = build_xpi()
    if args.quick:
        (env_dir / "paperlingo.ready").write_text("PaperLingo 3.12", encoding="utf-8")
        print(f"\n环境已准备好。打开 Zotero → 工具 → 插件 → 齿轮 → 从文件安装插件。"
              f"\n请选择 {xpi}\n右键论文 PDF → PaperLingo 论文翻译 → 下载并安装。无需填写运行路径。")
        return
    print(f"\n请在 Zotero 中安装 {xpi}\n在「运行环境」中选择 {python}\n请保留此目录。")


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as exc:
        raise SystemExit(f"准备失败（退出码 {exc.returncode}）。请检查上方错误，修复后可重新运行。")
    except OSError as exc:
        raise SystemExit(f"无法准备运行环境。{exc}")
