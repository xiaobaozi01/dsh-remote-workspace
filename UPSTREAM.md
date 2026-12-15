# Upstream

本仓库是 [Deepseek-harness-SSH-toolkit](https://github.com/MaiwulanjiangMaiming/Deepseek-harness-SSH-toolkit) 的分叉。

| 项 | 值 |
|---|---|
| 上游 tag | `v1.4.6` |
| 上游 commit | `006b757577b0617e5b9ef46c9ead68db61484fa0` |
| 上游发布日期 | 2026-11-04 |
| 许可证 | MIT（见 `LICENSE`、`CREDITS.md`） |

## 本分叉相对上游的改动

1. **包标识**：`dsh-ssh-toolkit` → `@xiaobaozi01/dsh-remote-workspace`；版本从 `1.4.6` 改为 `0.1.0`。
2. **客户端 loader id**：`client.js` 的 `window.__ModuleLoader__.load({ id })` 改为
   `@xiaobaozi01/dsh-remote-workspace`（必须与包名一致）。
3. **Typert 标识**：`src/remote/contract.js` 的 `REMOTE_PACKAGE` 与 `client.js` 内联 descriptor
   统一为 `dsh-remote-workspace`（**不带 scope**）：descriptor id 形如
   `<package>#<namespace>/<method>`，scope 会额外引入一个 `/`。
4. **版本门**：`engines.dsh` 改为 `>=0.2.2-rc.5 <0.4.0`，`engines.node` 改为 `>=24.9`；
   peerDependencies 同步到 `>=0.2.2-rc.5`。
5. **更新检查**：`src/remote/service.js` 的 `UPDATE_CHECK_ENABLED = false`；设置页只显示当前版本，
   不访问 GitHub。将来建立发布仓库后把它打开并改 `UPDATE_REPO`。
6. **显示资源**：新增 `locale/en.json`、`locale/zh.json`、`icon.svg`、`docs/DETAIL.md`。
7. **测试**：把包名/标识相关的断言同步为新值；更新检查测试显式打开
   `svc.updateCheckEnabled = true`，仍覆盖原实现。

## 合并上游新版本

1. `git fetch` 上游对应 tag，或在临时目录展开新 tag 的源码。
2. 以上游文件为基准，重新应用本文件列出的 1–7 项改动；不要直接覆盖 `client.js`，它包含本分叉的
   loader id 与 Typert 标识。
3. 运行：

   ```bash
   ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --test test/*.test.js
   ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/client-selfcheck.mjs
   ```

4. 在 DSH 0.2.2-rc.5 和 0.3.x 上重装插件，按 `docs/DETAIL.md` 的步骤做一次冒烟。

## 未采用的上游内容

- `.github/`（上游 CI 面向其自身的发布流程）
- `TODO.md`（上游路线图）
