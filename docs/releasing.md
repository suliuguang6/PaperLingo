# 维护者发布指南

## 首次公开仓库

在 GitHub 创建一个空仓库。建议命名为 `PaperLingo`，简介可用「为 Zotero 10 提供本地 GGUF 与 Codex 论文翻译，支持双语 PDF、全局术语和耗时统计」。本地目录已经包含 README、许可和忽略规则，新建远端时这三项留空。

只发布包含 `src/`、`tests/` 和 `LICENSE` 的项目根目录。可用 GitHub Desktop 添加本地仓库、检查文件、提交并发布。通过命令行操作时，请在该项目目录运行以下命令。已有本地 Git 仓库可跳过初始化。先核对 Git 提交身份和邮箱是否适合公开。

```powershell
git init -b main
git add .github .gitattributes .gitignore src docs tests *.md LICENSE requirements.txt constraints.txt build.py setup_env.py
git diff --cached --stat
git diff --cached --check
```

核对暂存内容中没有文库、模型权重、账号数据和本机配置。确认可公开后提交。将下方的 `OWNER` 和 `PaperLingo` 替换为实际的 GitHub 用户名及仓库名。

```powershell
git commit -m "Prepare PaperLingo 2.4.1 for public release"
git remote add origin https://github.com/OWNER/PaperLingo.git
git push -u origin main
```

## 发布版本

1. 保持插件 ID 稳定。更新 `src/manifest.json` 的版本号及 [CHANGELOG](../CHANGELOG.md)。首次发布此包可直接用 `2.4.1`。
2. 按[开发指南](../CONTRIBUTING.md)执行测试和 `python build.py`，确认 `python tests/test_release.py` 通过。工作流会在 Windows 上执行轻量检查并保存构建结果，不会自动推送或发布。
3. 在 GitHub 的 **Releases → Draft a new release** 中为通过测试的提交新建标签 `v2.4.1`，标题为 `PaperLingo 2.4.1`。列出平台要求、依赖变化和升级方法。
4. 从同一次构建的 `dist/` 中上传下列三个文件，并检查它们可供下载。发布 XPI 时一同提供该版对应的完整源码、构建说明和许可。后续版本相应修改版本号。

| 文件 | 给谁使用 |
|---|---|
| `PaperLingo-2.4.1-source.zip` | 新用户和开发者，内含环境准备脚本与完整源码 |
| `PaperLingo-2.4.1.xpi` | 已配置 Python 和推理程序的用户 |
| `SHA256SUMS.txt` | 校验这两个下载文件 |

在 PowerShell 中可运行 `Get-FileHash .\dist\PaperLingo-2.4.1.xpi -Algorithm SHA256`，对照摘要文件。压缩包请从同一构建结果中取用，避免混合不同提交的文件。

## 更新与许可证

目前采用手动更新。为满足 Zotero 对清单字段的要求，`update_url` 使用保留的 `.invalid` 域名。当前版本不会从 GitHub 自动安装更新。维护者若要提供自动更新，请先准备由自己控制的 HTTPS 更新清单和下载地址，对照 [Zotero 开发文档](https://www.zotero.org/support/dev/zotero_7_for_developers)验证，再发布包含新地址的版本。请勿填写不受自己控制的更新地址。

维护时请保留 [AGPL-3.0-only](../LICENSE) 和[第三方说明](../THIRD_PARTY.md)。第三方程序、模型与缓存均不随项目发布。如果以后改为向用户提供修改版的网络服务，请核对 AGPL 第 13 条关于向远程交互用户提供对应源码的要求。
