import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const base = await mkdtemp(path.join(tmpdir(), 'dshr-adopt-'))
process.env.DSHR_RUN_ROOT = path.join(base, 'runs')
process.env.DSHR_SANDBOX_ROOT = path.join(base, 'sandboxes')
const { __testing } = await import('../runs.js')
const { hashTree } = __testing
const runs = await import('../runs.js')

let pass = 0
function ok(condition, label) {
  if (!condition) throw new Error(`FAILED: ${label}`)
  pass += 1
  console.log(`ok ${pass} - ${label}`)
}

const workspace = path.join(base, 'workspace')
const sandbox = path.join(base, 'shadow')
await mkdir(workspace, { recursive: true })
await mkdir(sandbox, { recursive: true })
await writeFile(path.join(workspace, 'mod.txt'), 'old\n')
await writeFile(path.join(sandbox, 'mod.txt'), 'new\n')
await writeFile(path.join(workspace, 'keep.txt'), 'keep\n')
await writeFile(path.join(sandbox, 'keep.txt'), 'keep\n')
await writeFile(path.join(sandbox, 'added.txt'), 'added\n')
await writeFile(path.join(workspace, 'deleted.txt'), 'gone\n')
await mkdir(path.join(workspace, 'sub'), { recursive: true })
await writeFile(path.join(workspace, 'sub', 'nested.txt'), 'nested old\n')
await mkdir(path.join(sandbox, 'sub'), { recursive: true })
await writeFile(path.join(sandbox, 'sub', 'nested.txt'), 'nested new\n')

const runId = 'test-run'
const runDir = path.join(process.env.DSHR_RUN_ROOT, runId)
await mkdir(runDir, { recursive: true })
const baseline = Object.fromEntries(await hashTree(workspace))
const meta = {
  runId, sourceSessionId: 's1', branchSessionId: 'b1', status: 'done', mode: 'regenerate', targetTurn: 2,
  workspaceCwd: workspace, sandboxPath: sandbox, sandboxMode: 'worktree', createdAt: Date.now(), updatedAt: Date.now(),
  snapshots: [], adopted: false, adoptedFiles: [], baseline,
}
await writeFile(path.join(runDir, 'meta.json'), JSON.stringify(meta), 'utf8')

try {
  const diff = await runs.diffRun({ runId })
  const kinds = new Map(diff.files.map(entry => [entry.path, entry.kind]))
  ok(kinds.get('mod.txt') === 'modified', 'diff marks modified file')
  ok(kinds.get('added.txt') === 'added', 'diff marks added file')
  ok(kinds.get('deleted.txt') === 'deleted', 'diff marks deleted file')
  ok(kinds.get('keep.txt') === undefined, 'diff omits unchanged file')
  const modEntry = diff.files.find(entry => entry.path === 'mod.txt')
  ok(modEntry && modEntry.preview.trim() === 'new', 'diff includes a text preview for modified files')
  ok(diff.files.find(entry => entry.path === 'deleted.txt').preview.trim() === 'gone', 'diff previews the workspace content for deleted files')

  let traversal = false
  try { await runs.adoptRun({}, { runId, files: ['../escape.txt'] }) } catch { traversal = true }
  ok(traversal, 'adopt rejects path traversal')

  const partial = await runs.adoptRun({}, { runId, files: ['mod.txt', 'added.txt'] })
  ok(partial.adopted.length === 2, 'partial adopt applies only the selected files')
  ok((await readFile(path.join(workspace, 'mod.txt'), 'utf8')) === 'new\n', 'adopt overwrites modified file')
  ok((await readFile(path.join(workspace, 'added.txt'), 'utf8')) === 'added\n', 'adopt creates added file')
  ok(existsSync(path.join(workspace, 'deleted.txt')), 'unselected deleted file is left alone')
  ok(existsSync(path.join(workspace, 'keep.txt')), 'unchanged file is untouched')
  ok(existsSync(path.join(runDir, 'pre-adopt', 'mod.txt')), 'pre-adopt backup stored')

  const reloaded = JSON.parse(await readFile(path.join(runDir, 'meta.json'), 'utf8'))
  ok(reloaded.adopted === true, 'meta records the adoption')

  const fakeCtx = { workspaceRegistry: { archiveSession: async () => {} } }
  const reverted = await runs.revertRun(fakeCtx, { runId })
  ok(reverted.run.status === 'reverted', 'revert marks the run reverted')
  ok((await readFile(path.join(workspace, 'mod.txt'), 'utf8')) === 'old\n', 'revert restores the overwritten file')
  ok(!existsSync(path.join(workspace, 'added.txt')), 'revert deletes the adopted new file')
  ok(!existsSync(sandbox), 'revert removes the sandbox')
  ok(reverted.warnings.length === 0, 'clean revert reports no warnings')

  const second = await runs.revertRun(fakeCtx, { runId })
  ok(second.run.status === 'reverted', 'revert is idempotent')

  // drift: change a file after the baseline was recorded
  await writeFile(path.join(workspace, 'keep.txt'), 'changed after baseline\n')
  const drift = await runs.driftRun({ runId })
  ok(drift.count >= 1, 'drift detects workspace changes')
  ok(drift.changed.includes('keep.txt'), 'drift reports the changed file')
} finally {
  await rm(base, { recursive: true, force: true })
}

console.log(`\nADOPT_OK (${pass} assertions)`)
