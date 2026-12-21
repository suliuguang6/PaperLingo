<p align="center"><img src="src/book.svg" width="72" height="72" alt="PaperLingo"/></p>

# PaperLingo · Zotero 论文翻译

在 Zotero 中选中一篇或多篇论文，右键开始翻译，生成左右对照、双语交替页或仅译文 PDF。支持英译中、中译英、全局术语表和翻译耗时统计，原始 PDF 保留。

**Windows x64 · Zotero 10.x · 无需预装 Python · [AGPL-3.0-only](LICENSE)**

[**下载 PaperLingo 3.1.0（XPI）**](https://github.com/suliuguang6/PaperLingo/releases/download/v3.1.0/PaperLingo-3.1.0.xpi)　|　[使用指南](docs/guide.md)　|　[故障排查](docs/guide.md#故障排查)　|　[版本说明](https://github.com/suliuguang6/PaperLingo/releases/tag/v3.1.0)

## 第一次安装

只需下载上面的 **XPI 文件**，无需解压。首次配置需要联网，推荐先用 MT3 1.8B 翻译一页。

### 1. 在 Zotero 中安装插件

打开 [Zotero](https://www.zotero.org/download/)，点 **工具 → 插件 → 齿轮 → 从文件安装插件**，选中 `PaperLingo-3.1.0.xpi`。

### 2. 点「一键配置运行环境」

打开 **工具 → PaperLingo 设置…**，点 **一键配置运行环境**。也可以右键已下载的 PDF，选择 **PaperLingo 论文翻译…**，首次打开会进入设置。插件会下载独立的 Python 3.12、安装排版组件并准备字体。看到「独立运行环境已就绪」即可继续。

电脑上没装 Python 或已装其他版本都可以。插件不会修改系统 Python、全局环境变量或已有项目。已有可用环境时可跳过这一步。

### 3. 选择模型，点「下载并安装」

在 **模型 → 一键安装本地模型** 中选择模型，点 **下载并安装**。

| 选择 | 模型大小 | 建议内存 | 建议显存 | 适合谁 |
|---|---:|---:|---:|---|
| **混元 MT3 1.8B · Q8_0** | 1.91 GB | 8 GB | 4 GB | 默认推荐，日常阅读 |
| 混元 MT3 7B · Q4_K_M | 5.15 GB | 16 GB | 8 GB | 内存充足，希望比较复杂句的译法 |
| 混元 MT3 1.8B · Q4_K_M | 1.35 GB | 8 GB | 3 GB | 磁盘空间有限 |
| 混元 MT3 7B · Q8_0 | 8.73 GB | 24 GB | 12 GB | 高内存设备 |

表中为下载大小，运行时还需额外内存。插件会准备推理程序（约 31 MB）、校验模型并试译短句。成功后会选中新模型。

### 4. 翻译论文

在文库里右键原文 PDF，选 **PaperLingo 论文翻译…**。如果已从翻译窗口进入设置，点 **返回翻译** 即可。

- **开始翻译** 默认处理整篇论文。也可指定页码，例如 `2-6`。
- **试译首页** 只处理第 1 页，不改变下次打开时的翻译范围。
- **跳过参考文献** 默认开启。识别到独立章节标题时，译文中保留该节原文。需要翻译文献列表时取消勾选。
- 右上角 **设置** 可管理模型、运行环境和全局术语表。在 **常规** 中可开启翻译完成后自动打开译文。

> 想把模型和推理程序装到 D 盘？下载前展开「安装位置与下载选项」，点「更改目录」。中途取消后，选回同一模型和目录，重新点击安装即可尝试续传。遇到下载或硬件问题，请看[常见问题](docs/guide.md#故障排查)。

## 批量翻译和后台进度

在 Zotero 文库里按住 Ctrl 或 Shift 选中多篇论文或 PDF，右键选择 **PaperLingo 论文翻译…**。核对列表和共用设置，点 **开始翻译**。每篇完成后立即保存，已完成的条目可直接打开译文。

进度窗口显示当前论文的百分比、段落数、用时、预计剩余时间和推理设备。点 **暂停** 可暂缓后续翻译，点 **继续** 恢复。点 **后台运行** 可收起窗口，点击右下角进度条或 **工具 → PaperLingo 查看翻译队列…** 重新展开。运行期间请保持 Zotero 打开。

[队列行为、估时与取消说明](docs/guide.md#批量翻译和后台运行)

## 从旧版升级

已有可用翻译环境的用户只需下载 [XPI 安装包](https://github.com/suliuguang6/PaperLingo/releases/download/v3.1.0/PaperLingo-3.1.0.xpi)，从 Zotero 插件管理器覆盖安装。已有模型、术语和环境设置会保留。已安装的 MT2 可继续使用，升级插件不会自动下载或替换模型。需要 MT3 时在设置中手动安装。希望切换到插件管理的 Python 时，请在「运行环境」中点「重新配置独立运行环境」。原环境会保留。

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

[版本记录](CHANGELOG.md) · [开发与测试](CONTRIBUTING.md) · [反馈问题](https://github.com/suliuguang6/PaperLingo/issues)
