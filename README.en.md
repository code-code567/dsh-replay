# dsh-replay

**English** | [简体中文](README.md)

A trace replay and sandboxed continuation plugin for **DeepSeek Harness (DSH)**.

It turns one conversation into a readable canvas: your input → agent phases → final answer, with a step-level drill-down, file-change annotations, zero-side-effect playback, and the ability to fork a conversation from a chosen step into an isolated sandbox and continue it for real.

![Phase overview](assets/screenshot-overview.png)

![Step details and continuation](assets/screenshot-detail.png)

## Features

- **Zero-side-effect replay** — reads the recorded session log; no model request, no tool execution, no workspace writes. Playback can be accelerated (1×/2×/4×/8×).
- **Two-layer canvas** — a turn overview (phase cards + health bar) and a step-level drill-down with parallel tool fan-out, agent-loop container, minimap and keyboard navigation.
- **Phase labels** — deterministic labels by default; optional "AI titles" uses the session's model once when you explicitly click it.
- **File changes** — write/edit/apply_patch (and recognizable shell writes) are marked on phase cards, tool rows, the health bar and a per-turn file list, with natural-language summaries.
- **Input history** — search, filters, date grouping, mini-timeline, badges, keyboard nav and an "all conversations" drawer.
- **Sandboxed continuation** — from a step/tool card, fork at that point into a copy/worktree sandbox; the branch continues as a new Trace. Real model/tool execution happens in the sandbox only.
- **Diff, adopt, revert** — preview changed files, adopt selected/all (with `pre-adopt` backups), check drift, revert and remove the sandbox, or retry from the run's baseline snapshot.
- **Run bookkeeping** — every continuation attempt is a *Run* stored under `~/.dsh/storages/dsh-replay/runs/<runId>/`, with snapshots, branch id, status and a history list.
- **Crash-recovery sweep** — periodic best-effort recovery of runs left active by a crashed Host.

## Environment

DeepSeek Harness Desktop (verified with `@deepseek-ai/dsh 0.2.2-rc.5`, profile `desktop`).

## Install

The plugin bundle lives in [`plugin/`](plugin). It is a DSH **bundle** (`dsh.bundle.patch`), not a standalone app.

### Option A — GitHub Release tarball (recommended, GitHub link)

In **Plugins → Add plugin**, paste the release asset URL:

```
https://github.com/code-code567/dsh-replay/releases/download/v0.1.0/dsh-replay-0.1.0.tgz
```

After installation enable `dsh-replay` and reload/restart DSH.

### Option B — local directory

In Add plugin, enter the absolute path to the **plugin directory**, not the repository root:

```
/absolute/path/to/dsh-replay/plugin
```

The directory must contain `package.json`, `cordis.patch.yml` and `client.js`.

### Option C — profile link (development)

Register the local bundle in `~/.dsh/profiles/<profile>/package.json`:

```jsonc
{
  "dependencies": {
    "dsh-replay": "link:/absolute/path/to/dsh-replay/plugin"
  },
  "dsh": {
    "profile": {
      "bundles": [
        // ...your existing bundles...
        "dsh-replay"
      ]
    }
  }
}
```

Then install the profile dependencies and reload DSH:

```bash
cd ~/.dsh/profiles/desktop
pnpm install
```

The **回放 / Replay** tab appears beside Chat and Trajectory in a conversation.

## Usage

1. Open a conversation (live or historical) and select the **回放 / Replay** tab.
2. Browse the input history at the top; the canvas shows that turn's phases.
3. Click a phase card to inspect it; click **展开细节** to drill into its steps.
4. Use **播放** to reveal the recorded trace; toggle **详细视图** for the raw event list.
5. From a step/tool card, click **⧉ 续跑** to open the sandbox continuation panel: fill an instruction, optionally choose provider/model/reasoning effort, and run it in the sandbox.
6. Previous attempts appear under **历史运行**; a finished Run can be retried from its baseline snapshot with **回退到本次 Run 起点**.

See [`plugin/docs/DETAIL.md`](plugin/docs/DETAIL.md) for the full user guide.

## Development

```bash
cd plugin
npm test
node --check client.js
```

Repository layout:

```
plugin/                 DSH bundle
  index.js              Host half: projection + commands
  client.js             Client half: canvas, player, run panel
  replay-projection.js  event → replayGraph projection
  runs.js               sandbox, fork, adopt/revert, snapshots, runs
  cordis.patch.yml      bundle patch
  locale/               plugin manager metadata (zh/en)
  docs/DETAIL.md        user guide
  test/                 Node tests
assets/                 README screenshots
README.md               Chinese README
README.en.md            this file
LICENSE
```

## License

[MIT](LICENSE)
