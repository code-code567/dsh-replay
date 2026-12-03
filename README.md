# dsh-replay

**简体中文** | [English](README.en.md)

一个用于 **DeepSeek Harness（DSH）** 的轨迹回放与沙盒续跑插件。

它把一次对话画成一张可读的画布：你的输入 → agent 阶段 → 最终答复；支持步骤级下钻、文件改动标注、零副作用的回放，以及从某个步骤 fork 到隔离沙盒后真实续跑。

![阶段总览](assets/screenshot-overview.png)

![步骤细节与续跑](assets/screenshot-detail.png)

## 功能

- **零副作用回放**：只读会话日志，不请求模型、不执行工具、不写工作区；播放支持 1×/2×/4×/8×（默认 4×）。
- **两层画布**：轮次总览（阶段卡 + 体检条）+ 步骤级下钻；并行工具扇出、Agent 循环容器、小地图、键盘导航。
- **阶段标题**：默认规则标题；可选手动「AI 起标题」，只在点击时发一次请求。
- **文件改动**：`write` / `edit` / `apply_patch` 以及可识别的 shell 写入，会在阶段卡、工具行、体检条和本轮文件列表中标注，并生成自然语言摘要。
- **输入历史**：搜索、筛选、日期分组、迷你时间轴、状态角标、键盘导航、「全部会话」抽屉。
- **沙盒续跑**：从步骤/工具卡 fork 到沙盒；分支作为新 Trace 继续，真实模型/工具只在沙盒中执行。
- **差异 / 采纳 / 撤回**：预览变更文件，采纳所选或全部（有 `pre-adopt` 备份），检查漂移，撤回并删除沙盒，或从 Run 的 baseline 快照重试。
- **Run 记录**：每次续跑尝试是一个 Run，存放在 `~/.dsh/storages/dsh-replay/runs/<runId>/`，带快照、分支、状态和历史列表。
- **崩溃恢复**：插件启动时 + 每 60 秒扫描一次，尽力恢复被中断的 Run。

## 环境

DeepSeek Harness Desktop（验证版本 `@deepseek-ai/dsh 0.2.2-rc.5`，profile `desktop`）。

## 安装

插件包在仓库的 [`plugin/`](plugin) 目录，是一个 DSH **bundle**（`dsh.bundle.patch`），不是独立应用。

### 方式 A：GitHub Release tarball（推荐，GitHub 链接形式）

在 DSH 的 **Plugins → Add plugin** 中直接填 Release 资产的 tarball 地址：

```
https://github.com/code-code567/dsh-replay/releases/download/v0.1.0/dsh-replay-0.1.0.tgz
```

安装后 Enable `dsh-replay`，按提示重载/重启 DSH。

### 方式 B：本地目录

在 Add plugin 的地址栏填**插件目录**的绝对路径，而不是仓库根目录：

```
/absolute/path/to/dsh-replay/plugin
```

该目录里必须有 `package.json`、`cordis.patch.yml`、`client.js`。

### 方式 C：profile link（开发）

在 `~/.dsh/profiles/<profile>/package.json` 中登记本地 bundle：

```jsonc
{
  "dependencies": {
    "dsh-replay": "link:/absolute/path/to/dsh-replay/plugin"
  },
  "dsh": {
    "profile": {
      "bundles": [
        // ...已有 bundles...
        "dsh-replay"
      ]
    }
  }
}
```

然后在 profile 目录安装依赖并重载 DSH：

```bash
cd ~/.dsh/profiles/desktop
pnpm install
```

安装后「回放 / Replay」tab 会出现在会话的 Chat / Trajectory 旁边。

## 使用

1. 打开一个会话（实时或历史），选择顶部的 **回放 / Replay** tab。
2. 顶部输入历史切换轮次；画布显示该轮的阶段卡。
3. 点阶段卡看详情；点 **展开细节** 下钻到步骤。
4. 用 **播放** 逐卡揭示记录；切 **详细视图** 看原始事件列表。
5. 在步骤/工具卡右下角点 **⧉ 续跑**，填写续跑指令，可选 provider/model/effort；分支从该卡之后继续，结束后可查看差异、采纳、漂移检查或撤回。
6. **历史运行** 里可以重新载入之前的 Run；Run 结束后可 **回退到本次 Run 起点**。

详细说明见 [`plugin/docs/DETAIL.md`](plugin/docs/DETAIL.md)。

## 开发

```bash
cd plugin
npm test
node --check client.js
```

仓库结构：

```
plugin/                 DSH bundle
  index.js              Host 半：投影 + 命令
  client.js             Client 半：画布、播放器、运行面板
  replay-projection.js  事件 → replayGraph 投影
  runs.js               沙盒、fork、采纳/撤回、快照、Run
  cordis.patch.yml      bundle patch
  locale/               插件管理显示元数据（中/英）
  docs/DETAIL.md        用户指南
  test/                 Node 测试
assets/                 README 截图
README.md               本文件（中文）
README.en.md            English README
LICENSE
```

## 许可证

[MIT](LICENSE)
