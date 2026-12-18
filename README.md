<p align="center"><img src="src/book.svg" width="72" height="72" alt="PaperLingo"/></p>

# PaperLingo · Zotero 论文翻译

在 Zotero 中右键点一篇论文，生成左右对照、双语交替页或仅译文 PDF。支持英译中、中译英、全局术语表和翻译耗时统计，原始 PDF 保留。

**Windows x64 · Zotero 10.x · Python 3.12（64 位） · [AGPL-3.0-only](LICENSE)**

[首次安装 · Windows 快速安装包](https://github.com/suliuguang6/PaperLingo/releases/download/v2.5.0/PaperLingo-2.5.0-Windows.zip)　|　[已有环境 · 仅更新插件](https://github.com/suliuguang6/PaperLingo/releases/download/v2.5.0/PaperLingo-2.5.0.xpi)　|　[使用指南](docs/guide.md)　|　[故障排查](docs/guide.md#故障排查)

## 第一次安装

准备好 [Zotero](https://www.zotero.org/download/) 和 [Python 3.12（Windows 64 位）](https://www.python.org/downloads/release/python-31210/)。如果还没安装 Python，在下载页的 **Files** 中选择 **Windows installer (64-bit)**。已有 64 位 Python 3.12 的用户可以直接开始。

### 1. 双击安装脚本

下载上方 **Windows 快速安装包**，右键选择「全部解压」，打开 `PaperLingo` 文件夹，双击 **`Install-Windows.cmd`**。首次运行需要联网，安装依赖、下载字体和排版资源可能需要几分钟。看到「环境已准备好」后，打开同一文件夹里的 `dist`。

### 2. 把插件装进 Zotero

在 Zotero 里点 **工具 → 插件 → 齿轮 → 从文件安装插件**，选中 `dist` 里的 **`PaperLingo-2.5.0.xpi`**。XPI 直接安装，无需解压。插件会识别第 1 步准备的环境。

### 3. 点「下载并安装」

选中文库里一份已下载的论文 PDF，右键 → **PaperLingo 论文翻译… → 一键安装本地模型**。保留默认的 **轻量版**，点 **下载并安装**。

| 选择 | 权重大小 | 适合谁 |
|---|---:|---|
| **轻量版 · 混元 1.8B** | 约 1.91 GB | 第一次使用、日常阅读或电脑内存有限 |
| 精翻版 · 混元 7B | 约 4.62 GB | 内存充足，愿意多等一会儿比较复杂句译法 |

插件会准备推理程序（约 31 MB）、校验模型、填写路径并试译短句。**看到「试译成功」后，点「试译首页」即可生成第一份双语 PDF。** 想翻译全文时，回到原文，把「翻译范围」改为「整篇论文」。

> 想装到 D 盘？下载前展开「安装位置与下载选项」，点「更改目录」。中途取消后，选回同一模型和目录，重新点击安装即可尝试续传。遇到下载或硬件问题，请看[常见问题](docs/guide.md#故障排查)。

## 从旧版升级

已有可用翻译环境的用户只需下载 [XPI 安装包](https://github.com/suliuguang6/PaperLingo/releases/download/v2.5.0/PaperLingo-2.5.0.xpi)，从 Zotero 插件管理器覆盖安装。已有模型、术语和环境设置会保留。可以直接翻译，或展开「一键安装本地模型」添加另一款模型。

## 还有哪些选择？

- **自己的模型**　点击「＋ 导入 GGUF」添加适合中英文翻译的文本模型。已有推理程序的用户可在「运行环境」中指定 `llama-server.exe`。也可使用一键安装准备的运行库。
- **Codex**　完成第 1、2 步后，使用 Windows 版 Codex 登录 ChatGPT 账号。在插件中选择「Codex · 自动」，点「检查登录」。无需下载本地语言模型。
- **专业术语**　在「全局术语偏好」中每行输入一组，例如 `thermal conductivity = 导热系数`。所有文库共用，支持反向匹配。
- **阅读和校对**　指定 `2-6` 可只翻译第 2 至第 6 页。完成面板显示总耗时、平均每页耗时、模型调用耗时、页数、去重段落和批次。

## 数据和使用限制

安装时需要联网获取依赖、排版资源和所选模型。资源就绪后本地模式可以离线运行，论文在本机翻译和排版，失败时不会自动转发云端。Codex 模式会将待译文本和相关术语发送给 OpenAI 并使用账号额度。请确认文档可提交给相应服务。译文附件遵循 Zotero 的同步设置。

当前支持 Windows x64 与 Zotero 10.x。扫描件请先 OCR。复杂公式、表格、跨页文字可能遗漏或错位，引用前请核对原文。模型和运行程序由上游提供，下载前请核对[组件来源与许可](THIRD_PARTY.md)。

## 开源与致谢

PaperLingo 采用 [GNU AGPL v3，仅第 3 版](LICENSE)，按现状提供，不附带担保。项目使用 [BabelDOC](https://github.com/funstory-ai/BabelDOC) 进行排版，通过 [llama.cpp](https://github.com/ggml-org/llama.cpp) 运行本地模型，工作流受到 [zotero-pdf2zh](https://github.com/guaguastandup/zotero-pdf2zh) 启发。

[版本记录](CHANGELOG.md) · [开发与测试](CONTRIBUTING.md) · [构建与发布](docs/releasing.md) · [反馈问题](https://github.com/suliuguang6/PaperLingo/issues)
