<p align="center"><img src="src/book.svg" width="72" height="72" alt="PaperLingo"/></p>

# PaperLingo · Zotero 论文翻译

在 Zotero 文库里选中一篇论文，用本地 GGUF 模型或 Codex 翻译，将译文另存为 PDF 附件。支持英译中、中译英、全局术语表和指定页码。可以选择左右对照、双语交替页或仅译文。

**Windows x64 · Zotero 10.x · Python 3.12 · [AGPL-3.0-only](LICENSE)**

[安装与试译](#安装与试译) · [模型和术语](docs/guide.md) · [故障排查](docs/guide.md#故障排查) · [开发与测试](CONTRIBUTING.md) · [版本记录](CHANGELOG.md)

## 先选择翻译方式

| | 本地 GGUF | Codex |
|---|---|---|
| 需要准备 | llama.cpp Windows 运行库和一个模型 | Windows 版 Codex 客户端，已用 ChatGPT 账号登录 |
| 论文数据 | 在本机推理和排版，资源就绪后可离线使用 | 待译文本和匹配的术语发送给 OpenAI，使用账号额度 |
| 硬件 | 可选择自动分配、优先 GPU 或仅 CPU | 无需在本机加载语言模型 |
| 在插件中验证 | 点击「测试模型」 | 点击「检查登录」 |

两种模式都使用本机 Python 和 BabelDOC 解析、排版 PDF。XPI 不包含运行环境、权重或 API 密钥。当前不支持 macOS、Linux 或 Zotero 7–9。

## 安装与试译

### 1. 准备排版环境

**已有可用 PaperLingo 环境**的用户，直接在 GitHub 仓库的 **Releases** 中下载新版 `.xpi`，按第 2 步覆盖安装。无需解压 XPI，也无需卸载旧版本。

**首次安装**请先安装 [Zotero](https://www.zotero.org/download/) 和 [Python 3.12 x64](https://www.python.org/downloads/windows/)。在 Releases 中下载 `PaperLingo-版本号-source.zip` 并解压到长期保留的本地目录。也可以从仓库的 **Code → Download ZIP** 获取源码。

进入包含 `setup_env.py` 的文件夹，在该文件夹打开 PowerShell，运行

```powershell
py -3.12 setup_env.py
```

如果系统没有 `py` 命令且已配置 Python 3.12，可运行 `python setup_env.py`。脚本会在当前项目内创建 `.venv`，联网安装依赖、预热字体和排版资源，并在 `dist` 目录生成 XPI。完成后会打印安装包和 Python 解释器的完整路径。请保留该文件夹。

### 2. 安装插件

1. 打开 Zotero，进入 **工具 → 插件 → 齿轮 → 从文件安装插件**，选择下载的或 `dist` 中的 `PaperLingo-版本号.xpi`。
2. 在文库中选中已下载的原文 PDF，右键选择 **PaperLingo 论文翻译…**。也可在「工具」菜单中找到同名命令。
3. 展开 **运行环境**，选择第 1 步生成的 `.venv\Scripts\python.exe`。已有环境可选择对应的解释器。

### 3. 选择模型

**本地 GGUF**

1. 从 [llama.cpp 发布页](https://github.com/ggml-org/llama.cpp/releases/tag/b13364) 下载与硬件匹配的 Windows x64 运行库，解压后保留配套 DLL。在「运行环境」中选择 `llama-server.exe`。开发时使用 b13364。
2. 准备适合中英文翻译的 GGUF 文本模型，例如 [Hy-MT2 1.8B](https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF) 或 [Hy-MT2 7B](https://huggingface.co/tencent/Hy-MT2-7B-GGUF)。请核对模型授权与内存需求。
3. 点击 **＋ 导入 GGUF**，在「翻译方式」中选中模型，点击 **测试模型**。可以一次导入多个文件。插件只记录路径，不复制权重。

**Codex**

跳过 llama.cpp 和模型下载。在 Windows 版 Codex 中完成 ChatGPT 账号登录，回到插件，在「翻译方式」中选 **Codex · 自动 → 检查登录**。仅在允许向外部服务提交论文内容时使用此模式。

### 4. 试译一页

选择 **仅首页 · 试译** 和 **左右对照**，点击「试译首页」。完成后点击「打开译文」，检查段落、公式和专业词汇。原 PDF 保留，译文作为新附件保存。要翻译全文，请重新选中原文，将范围改为「整篇论文」。

> 本地模型测试只翻译短句。成功生成首页 PDF 才能同时验证模型、字体和排版环境。

## 日常使用

- **统一术语**　在「全局术语偏好」每行填写一组，例如 `thermal conductivity = 导热系数`。保存后当前 Zotero 配置的所有文库共用，支持反向匹配。
- **只翻一部分**　指定页码 `2-6` 会处理 PDF 的第 2 至第 6 页。扫描件请先做 OCR。
- **查看统计**　右下角显示总耗时、平均每页耗时、模型调用耗时、处理页数、去重段落和批次。
- **更换模型**　展开「本地模型管理」修改名称或设备。移除条目不会删除模型文件。

## 隐私与限制

本地模式启动临时的本机回环服务，结束后停止。失败时不会自动切换到云端。Zotero 附件同步由用户自己的 Zotero 设置决定。设置和术语以本机偏好保存，请勿在术语中填写密钥。对模型、运行程序和论文文件，请使用可信来源。

复杂公式、表格、跨页文字可能遗漏或错位。正式引用前请对照原文核实。遇到问题请先阅读[使用指南](docs/guide.md)，反馈时请移除个人路径、账号信息和论文原文。

## 许可与致谢

PaperLingo 以 [GNU AGPL v3，仅第 3 版](LICENSE) 发布，按现状提供，不附带担保。项目使用 [BabelDOC](https://github.com/funstory-ai/BabelDOC) 排版，本地推理由 [llama.cpp](https://github.com/ggml-org/llama.cpp) 提供。工作流受到 [zotero-pdf2zh](https://github.com/guaguastandup/zotero-pdf2zh) 启发。第三方软件和模型各有授权，详见[第三方说明](THIRD_PARTY.md)。

[参与开发](CONTRIBUTING.md) · [构建与发布](docs/releasing.md)
