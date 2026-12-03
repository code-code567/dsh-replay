# dsh-replay

**English** | [简体中文](README.md)

A trace replay and sandboxed continuation plugin for **DeepSeek Harness (DSH)**.

It turns one conversation into a readable canvas: your input → agent phases → final answer, with a
step-level drill-down, file-change annotations, zero-side-effect playback, and the ability to fork a
conversation from a chosen step into an isolated sandbox and continue it for real.

> Not affiliated with DeepSeek. Built as a local DSH bundle for the Desktop build
> `@deepseek-ai/dsh 0.2.2-rc.5`.

## Features

- **Zero-side-effect replay** — reads the recorded session log; no model request, no tool execution,
  no workspace writes. Playback can be accelerated (1×/2×/4×/8×).
- **Two-layer canvas** — a turn overview (phase cards + health bar) and a step-level drill-down with
  parallel tool fan-out, agent-loop container, minimap and keyboard navigation.
- **Phase labels** — deterministic labels by default; optional "AI titles" uses the session's model
  once when you explicitly click it.
- **File changes** — write/edit/apply_patch (and recognizable shell writes) are marked on phase cards,
  tool rows, the health bar and a per-turn file list, with natural-language summaries.
- **Input history** — search, filters, date grouping, mini-timeline, badges, keyboard nav and an
  "all conversations" drawer.
- **Sandboxed continuation** — from a step/tool card, fork at that point into a copy/worktree sandbox;
  the branch continues as a new Trace. Real model/tool execution happens in the sandbox only.
- **Diff, adopt, revert** — preview changed files, adopt selected/all (with `pre-adopt` backups),
  check drift, revert and remove the sandbox, or retry from the run's baseline snapshot.
- **Run bookkeeping** — every continuation attempt is a *Run* stored under
  `~/.dsh/storages/dsh-replay/runs/<runId>/`, with snapshots, branch id, status and a history list.
- **Crash-recovery sweep** — periodic best-effort recovery of runs left active by a crashed Host.

## Requirements

- DeepSeek Harness Desktop (tested with `@deepseek-ai/dsh` **0.2.2-rc.5**, profile `desktop`).
- Node.js 22+ for development/tests. The DSH Desktop runtime already provides Node.
- No build step: the client half is a hand-written DSH client bundle.

Other DSH versions may work, but the plugin reads the session projection and command APIs of the
0.2.2 line; treat other versions as unsupported until tested.

## Install

The plugin bundle lives in [`plugin/`](plugin). It is a DSH **bundle** (`dsh.bundle.patch`), not a
standalone app.

### Option A — DSH Plugins → Add plugin (recommended)

The Add plugin dialog accepts a package name, a Git address, a tarball, or an absolute local path.
For this repository:

**Local directory (works)** — point at the **plugin directory**, not the repo root:

```
/absolute/path/to/dsh-replay/plugin
```

The directory must contain `package.json`, `cordis.patch.yml` and `client.js`.

**GitHub release tarball (recommended GitHub form)** — paste the release asset URL:

```
https://github.com/code-code567/dsh-replay/releases/download/v0.1.0/dsh-replay-0.1.0.tgz
```

**Plain GitHub repository URL (currently not supported)** — the repository root has no
`package.json`; the package lives in `plugin/`. Use the local directory or the tarball above.
Making the plain repo URL work would require moving the package to the repository root or adding a
root `package.json` wrapper.

After installation enable `dsh-replay` and reload/restart DSH. The **回放 / Replay** tab appears
beside Chat and Trajectory in a conversation.

### Option B — profile link (development)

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

Then install the profile dependencies (the Desktop build ships pnpm) and reload DSH:

```bash
cd ~/.dsh/profiles/desktop
pnpm install
```

## Usage

1. Open a conversation (live or historical) and select the **回放 / Replay** tab.
2. Browse the input history at the top; the canvas shows that turn's phases.
3. Click a phase card to inspect it; click **展开细节** to drill into its steps.
4. Use **播放** to reveal the recorded trace; toggle **详细视图** for the raw event list.
5. From a step/tool card, click **⧉ 续跑** to open the sandbox continuation panel:
   - fill a continuation instruction (required);
   - optionally choose provider/model/reasoning effort;
   - the branch is seeded with everything before that card and continues as a new Trace;
   - after it finishes, inspect the diff, adopt files, check drift, or revert.
6. Previous attempts appear under **历史运行**. A finished Run can be retried from its baseline
   snapshot with **回退到本次 Run 起点**.

See [`plugin/docs/DETAIL.md`](plugin/docs/DETAIL.md) for the full Chinese user guide.

## Important limitations

- **Not a time machine.** Continuation forks at a chosen step using the *current* workspace copied
  into a sandbox. "Rewind to Turn N" for arbitrary N is not implemented; only a Run's baseline
  snapshot can be restored. True Turn-N rewind needs per-turn workspace snapshots, which are not
  recorded yet.
- **Phase 1.5 is not implemented**: editing a tool call's arguments and re-driving the preceding
  steps (Runner) is future work.
- **No recorded/live overlay** on the same canvas; a continuation lives in a separate branch session.
  Branch sessions are auto-titled `【回放分支】…` but must be opened manually.
- **The first turn cannot be forked** before its first event.
- **External side effects** (network, `git push`, messaging, shell commands) cannot be undone by the
  plugin; the sandbox is a workspace copy, not an OS-level sandbox.
- **Byte-exact replay** is not guaranteed: DSH records the logical session, not provider wire bytes,
  attachment bytes or external environment state.
- The plugin was developed and verified on the DSH Desktop 0.2.2-rc.5 build only.

## Development

```bash
cd plugin
npm test          # 6 test files, no runtime dependencies
node --check client.js
```

Repository layout:

```
plugin/                 the DSH bundle
  index.js              Host half: projection + commands
  client.js             Client half: canvas, player, run panel
  replay-projection.js  event → replayGraph projection
  runs.js               sandbox, fork, adopt/revert, snapshots, runs
  cordis.patch.yml      bundle patch
  locale/               plugin manager metadata (zh/en)
  docs/DETAIL.md        user guide
  test/                 Node test files
README.md
LICENSE
```

The root `docs/` directory (requirements and implementation log) is intentionally **not** part of the
public repository: it contains internal development notes and screenshots of real conversations.

## License

[MIT](LICENSE)
