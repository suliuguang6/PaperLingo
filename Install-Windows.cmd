@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
title PaperLingo
echo PaperLingo - Windows
echo 正在检查 Python 3.12，请保持窗口打开。
py -3.12 -c "import sys;sys.exit(sys.maxsize < 2**32)" >nul 2>&1
if not errorlevel 1 goto launcher
python -c "import sys;sys.exit(sys.version_info[:2] != (3,12) or sys.maxsize < 2**32)" >nul 2>&1
if not errorlevel 1 goto direct
echo 未检测到 64 位 Python 3.12，请先安装 Python 3.12 后再双击本文件。
echo https://www.python.org/downloads/windows/
goto failed
:launcher
py -3.12 -X utf8 setup_env.py --quick
goto result
:direct
python -X utf8 setup_env.py --quick
:result
if errorlevel 1 goto failed
echo 安装包位于 dist 文件夹，请从 Zotero 中选择 XPI 安装。
pause
exit /b 0
:failed
echo 准备未完成，请根据上方提示重试。详情见 README.md。
pause
exit /b 1
