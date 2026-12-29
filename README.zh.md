# SSH 远程工作区

[中文](./README.zh.md) · [English](./README.md)

**在本机的 DeepSeek Harness Desktop 中打开服务器上的项目目录。** 你和智能体可以在同一个远端目录里工作。本地会话仍使用本机文件。

- **管理 SSH 连接。** 添加主机或从 `~/.ssh/config` 导入现有连接，按文件夹整理并测试连接。
- **管理远端文件。** 在右侧栏按名称或内容搜索，编辑文本、预览文件、修改权限，以及上传或下载文件和文件夹。
- **在远端目录打开终端。** 从工作区根目录启动终端，或右键文件夹打开该目录的终端。远程会话中，智能体的文件操作、搜索、Shell 命令和后台任务也在远端运行。
- **在对话中引用文件。** 输入 `@` 查找当前工作区的文件，或右键文件或文件夹，选择「在对话中引用」。

## 环境要求

- **本机**：使用 DSH Desktop `0.2.2-rc.5` 及以上、低于 `0.4.0` 的版本。macOS 和 Windows 均可作为本机，Desktop 自带运行时。
- **远端**：运行 SSH 服务的 Linux 或 macOS。建议启用 SFTP，用于文件管理和传输。

## 从 npm 安装

如果已启用 `dsh-ssh-toolkit`，请先停用它，再启用 SSH 远程工作区。

**在 DSH Desktop 里安装**：打开左侧「插件 → 添加插件」，输入 `@xiaobaozi01/dsh-remote-workspace` 并安装。安装完成后，点击「立即启用」。

**通过命令行安装**：先启动一次 DSH Desktop 初始化配置，再完全退出。使用 Desktop 自带的 CLI 运行以下命令，完成后重新打开 DSH。

```sh
dsh plugin --profile desktop add @xiaobaozi01/dsh-remote-workspace
```

可以在「插件」页查看已安装的版本和启用状态。启用后，左侧栏会出现「SSH 连接」。

### 从本地目录或安装包安装

在「插件 → 添加插件」中输入本地仓库的绝对路径。要用安装包，在仓库根目录运行 `pnpm pack`，然后在插件管理器的本地安装包选择器中选中生成的 `.tgz` 文件。

<details>
<summary>安装时出现 <code>ERR_PNPM_IGNORED_BUILDS</code></summary>

编辑 Desktop 配置中的 `pnpm-workspace.yaml`。macOS 默认路径为 `~/.dsh/profiles/desktop/pnpm-workspace.yaml`，Windows 默认路径为 `%USERPROFILE%\.dsh\profiles\desktop\pnpm-workspace.yaml`。如果设置了 `DSH_HOME`，请在其下的 `profiles/desktop` 中查找。

如果日志列出了 `ssh2` 或 `cpu-features`，在 `allowBuilds` 下把对应条目设为 `false`。如果没有这个区块，请先添加。已有条目带版本号时，保留键名，只修改它的值。下面是日志同时列出两个包时的示例：

```yaml
allowBuilds:
  ssh2: false
  cpu-features: false
```

保留其他条目，然后重试安装。插件可以在跳过这些可选原生构建步骤的情况下运行。

</details>

## 快速开始

1. 打开左侧「SSH 连接」，添加或导入主机，点击「测试连接」。首次连接时，核对服务器的主机指纹再确认信任。
2. 新建会话，选择 SSH 主机，再选择远端目录作为工作区。目录栏可以直接输入绝对路径或 `~/` 路径后按 Enter；「主目录」仍会回到服务器上的主目录。
3. 从右侧栏的「+」菜单打开「工作区文件」，或点击会话标题栏的「终端」。想让智能体查看日志时，输入 `@logs/app.log` 并选中该文件。

启用 Better Sidebar 时，右侧入口显示为「文件」。它的底部工作台也可以浏览远程工作区。

![DSH 中的远端文件树与 Markdown 预览](./docs/screenshots/01-remote-files-and-preview.png)

<details>
<summary>更多截图</summary>

![在对话输入框中用 @ 选择远端日志文件](./docs/screenshots/02-remote-file-reference.png)

![在远端子目录中打开终端并运行 pwd](./docs/screenshots/03-remote-directory-terminal.png)

</details>

## 兼容性与使用限制

- 支持预览文本、Markdown、图片、PDF 和 CSV/TSV 表格。预览 Word、Excel 和 PowerPoint 需要 DSH 的 Office 转换引擎。
- 远端具备相应工具时，可从右键菜单选择「浏览归档」查看受支持的压缩包内容。普通预览页会为不支持的格式提供下载入口。
- 对话中的文件引用限定在当前会话的工作区内。工作区之外的绝对路径可能按本机路径处理。
- 保存的 SSH 口令以未加密的形式存放在本机 DSH 配置中，建议使用 SSH 密钥。服务器主机密钥变化时，连接会被拒绝。

更多操作说明和限制见[插件详情](./docs/DETAIL.md)。

## 开发

从本地仓库开发或测试插件时，请使用 Node.js 24.9 或更高版本。

```sh
pnpm install
pnpm test
pnpm selfcheck
pnpm pack
```

## 许可证与致谢

采用 MIT 许可证，基于 [DeepSeek Harness SSH Toolkit v1.4.6](https://github.com/MaiwulanjiangMaiming/Deepseek-harness-SSH-toolkit)。详见[许可证](./LICENSE)、[署名](./CREDITS.md)和[上游说明](./UPSTREAM.md)。
