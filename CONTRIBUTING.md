# 参与开发

建议使用 Windows x64、Python 3.12 和 Node.js 24。插件源码在 `src/`，测试在 `tests/`。无需安装 Node.js 依赖包。

| 文件 | 职责 |
| --- | --- |
| `src/bootstrap.js` | Zotero 菜单、偏好、模型列表、子进程与附件 |
| `src/panel.xhtml` | 翻译设置、进度和完成统计 |
| `src/settings.xhtml` | 模型管理、运行环境、全局术语表和常规设置 |
| `src/models.json` | 模型显示名称、上游仓库、量化方式、文件大小和 SHA-256 |
| `src/worker.py` | 本地推理、Codex、术语匹配和版面处理 |
| `src/windows-312.lock` | 独立环境的 Windows x64 依赖下载地址和 SHA-256 |
| `src/warmup.py` | 按 BabelDOC 清单下载并校验排版资源 |
| `src/provision.py` | 运行库、模型下载、校验、续传和解压 |
| `Install-Windows.cmd` | 调用环境准备脚本的 Windows 入口 |
| `src/manifest.json` | 插件 ID、版本、Zotero 兼容范围 |
| `setup_env.py` | 创建独立环境，安装运行依赖，预热排版资源 |
| `requirements.txt` 和 `constraints.txt` | 直接依赖与 Windows x64 测试环境中的间接依赖版本 |
| `build.py` | 检查资源，构建 XPI 和源码包，生成摘要 |

在仓库根目录用 PowerShell 运行下列命令。若已有运行环境，可以跳过前两行。轻量测试只需 PyMuPDF 和 Node.js，不调用模型或云端服务。

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install PyMuPDF==1.25.2
node --check src/bootstrap.js
node tests/test_registry.js
node tests/test_runtime.js
python tests/test_provision.py
# 安装完整依赖后可运行以下测试
.\.venv\Scripts\python.exe tests/test_warmup.py
.\.venv\Scripts\python.exe tests/test_models.py
.\.venv\Scripts\python.exe tests/test_terms.py
.\.venv\Scripts\python.exe tests/test_summary.py
.\.venv\Scripts\python.exe build.py
.\.venv\Scripts\python.exe tests/test_release.py
```

增加发行文件时更新 `build.py` 中的清单。修改翻译流程后，请用多篇 PDF 检查队列结果与原文的对应关系，验证暂停后计时停止、恢复与取消、后台展开、单篇失败后继续及本地模型复用。请使用独立 Zotero 测试配置和可分享的样例验证模型导入、指定页码、取消任务、译文附件和统计。切换模型时应保持术语表，离线失败时不得自动转发论文到云端。

提交问题请提供 Windows、Zotero、插件、Python 和 llama.cpp 版本，说明模型格式、操作步骤、预期与实际结果。请先移除论文正文、用户名、绝对路径、术语表、密钥和登录信息。涉及敏感信息的问题请先联系维护者，不要将敏感材料贴到公开 Issue。

提交补丁前，请确保有权在本项目的 [AGPL-3.0-only](LICENSE) 条款下提供相关修改。

## 更新独立环境

使用 Windows x64 的 CPython 3.12 和 pip 执行下列命令生成解析报告与锁文件。核对来源、版本、校验值和 Git 差异后重新构建。报告只用于本地生成，不提交到仓库。

```powershell
python -m pip --isolated install --dry-run --ignore-installed --only-binary=:all: --report dist/report.json -r requirements.txt
python build.py --lock dist/report.json
```

更新解释器时核对上游发行附件，更新 `src/bootstrap.js` 中的下载地址、字节数、SHA-256 和版本断言。使用独立 Zotero 配置测试首次安装、取消、重开识别和 PDF 排版，避免用日常文库做测试。
