# 第三方组件和授权

PaperLingo 的插件代码、项目脚本、配套图标和文档以 [AGPL-3.0-only](LICENSE) 发布。下表中的软件由用户另行安装，或在用户启动配置时下载。XPI 和源码压缩包均不包含这些第三方程序、模型权重或论文。

| 项目 | 用途 | 授权或使用条款 |
| --- | --- | --- |
| [Zotero](https://github.com/zotero/zotero) | 插件宿主与文件选择接口 | 参见上游各组件的许可声明 |
| [BabelDOC 0.6.2](https://pypi.org/project/BabelDOC/0.6.2/) | 版面分析与 PDF 排版 | AGPL v3 |
| [PyMuPDF 1.25.2](https://pypi.org/project/PyMuPDF/1.25.2/) | PDF 读取和选页 | 开源版 AGPL v3，另有商业许可 |
| [HTTPX](https://github.com/encode/httpx/blob/master/LICENSE.md) | 与本机推理进程通信 | BSD-3-Clause |
| [joblib](https://github.com/joblib/joblib/blob/main/LICENSE.txt) | 并行运行环境配置 | BSD-3-Clause |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) | 本地文本推理 | MIT，配套库另见上游说明 |
| [Codex](https://openai.com/codex/) | 可选的云端翻译方式 | 通过用户已安装的客户端调用，账号和服务适用各自条款 |

模型、字体和排版资源由各自的提供者授权。README 中列出的模型只是可选示例。若将这些资源与插件一起再分发，请逐项核实对应版本的授权、署名和再分发条件。Python 间接依赖可在已安装环境中通过 `python -m pip list` 查看。

本项目的 Zotero 论文翻译工作流受到 [guaguastandup/zotero-pdf2zh](https://github.com/guaguastandup/zotero-pdf2zh) 启发。PaperLingo 是独立项目。

## 一键安装使用的外部文件

点击「一键配置运行环境」时，从 [Astral 的 python-build-standalone 20261215](https://github.com/astral-sh/python-build-standalone/releases/tag/20261215) 获取 CPython 3.12.16 的 Windows x64 独立发行包。许可与第三方声明见该发行包和 [CPython 许可说明](https://docs.python.org/3.12/license.html)。Python 压缩包的 SHA-256 固定在 [bootstrap.js](src/bootstrap.js) 中。依赖的 PyPI 下载地址及 SHA-256 见 [windows-312.lock](src/windows-312.lock)。[排版资源准备脚本](src/warmup.py) 使用 BabelDOC 随包提供的 SHA3-256 清单，从 GitHub、Hugging Face、ModelScope 获取字体、字符映射和版面分析模型，从 OpenAI 公共存储获取分词表。下载时无需登录，不会发送论文。

点击「下载并安装」后，程序按需获取下列上游文件。发行包不包含模型和第三方二进制文件。

- [llama.cpp b13364](https://github.com/ggml-org/llama.cpp/releases/tag/b13364) 的 Windows x64 Vulkan 或 CPU 压缩包。
- 腾讯混元 [Hy-MT3-1.8B-GGUF](https://huggingface.co/tencent/Hy-MT3-1.8B-GGUF/tree/main) 和 [Hy-MT3-7B-GGUF](https://huggingface.co/tencent/Hy-MT3-7B-GGUF/tree/main) 的 Q8_0 与 Q4_K_M 版本。文件大小、量化方式和 SHA-256 见 [models.json](src/models.json)。
- 腾讯混元 [Hy-MT2-1.8B-Q8_0.gguf](https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF/blob/main/Hy-MT2-1.8B-Q8_0.gguf) 与 [Hy-MT2-7B-Q4_K_M.gguf](https://huggingface.co/tencent/Hy-MT2-7B-GGUF/blob/main/Hy-MT2-7B-Q4_K_M.gguf)，这两个模型仓库标注为 Apache-2.0。
- 默认模型下载源为 Hugging Face。用户可主动选择 [HF-Mirror](https://hf-mirror.com/) 第三方镜像。下载会向相应服务发出网络请求。两种来源均按 [模型清单](src/models.json) 中固定的上游文件大小和 SHA-256 校验。
