import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const base = await mkdtemp(path.join(tmpdir(), 'dshr-flow-'))
process.env.DSHR_RUN_ROOT = path.join(base, 'runs')
process.env.DSHR_SANDBOX_ROOT = path.join(base, 'sandboxes')
const runs = await import('../runs.js')

let pass = 0
function ok(condition, label) {
  if (!condition) throw new Error(`FAILED: ${label}`)
  pass += 1
  console.log(`ok ${pass} - ${label}`)
}

const cwd = path.join(base, 'workspace')
await mkdir(cwd, { recursive: true })
await writeFile(path.join(cwd, 'app.txt'), 'hello\n')

const events = [
  { type: 'turn/start', seq: 0, data: { turn: 1 } },
  { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: 'first request' }] } },
  { type: 'turn/end', seq: 2, data: { reason: { kind: 'completed' } } },
  { type: 'turn/start', seq: 3, data: { turn: 2 } },
  { type: 'user/message', seq: 4, data: { content: [{ type: 'text', text: 'The working directory changed from /a to /b' }] } },
  { type: 'user/message', seq: 5, data: { content: [{ type: 'text', text: 'second request' }] } },
  { type: 'turn/end', seq: 6, data: { reason: { kind: 'completed' } } },
]
const session = {
  session: { cwd },
  inheritedEventCount: 0,
  events,
}
const calls = { fork: [], prompt: [], setCwd: [], selectModel: [], rename: [], wait: 0 }
let stateCalls = 0
let runningUntil = 0
const ctx = {
  sessionQuery: { readSession: async () => session },
  sessionController: {
    fork: async request => { calls.fork.push(request); return { sessionId: 'branch-1' } },
    rename: async request => { calls.rename.push(request); return { title: request.title, seq: 1 } },
    resolveAgent: async () => ({ agent: { id: 'branch-1' } }),
    selectModel: async request => { calls.selectModel.push(request); return { selected: request } },
    prompt: async request => { calls.prompt.push(request); runningUntil = stateCalls + 2; return { accepted: true } },
    state: async () => {
      stateCalls += 1
      if (runningUntil > 0) {
        runningUntil -= 1
        return { cursor: 7 + stateCalls, running: true, active: true, queue: [], pendingInput: [] }
      }
      return { cursor: 8 + stateCalls, running: false, active: true, queue: [], pendingInput: [] }
    },
    wait: async () => { calls.wait += 1; runningUntil = 0; return { reason: 'idle', state: { running: false, active: true, queue: [] }, output: { records: [], truncated: false } } },
  },
  workingDirectory: { set: async (agent, directory) => { calls.setCwd.push({ agent, directory }); return directory } },
  workspaceRegistry: { archiveSession: async () => {} },
}
const invocation = { agent: { id: 'source-session' } }

async function waitForTerminal(runId, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  let meta = null
  while (Date.now() < deadline) {
    try {
      meta = JSON.parse(await readFile(path.join(process.env.DSHR_RUN_ROOT, runId, 'meta.json'), 'utf8'))
      if (['done', 'error', 'input-required', 'cancelled'].includes(meta.status)) return meta
    } catch {
      // not written yet
    }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  return meta
}

try {
  // 1. regenerate branches BEFORE the turn's first event and re-sends the original input
  const created = await runs.createRun(ctx, invocation, { targetTurn: 2, mode: 'regenerate' })
  ok(created.ok === true && created.run.status === 'continuing', 'create returns a continuing run')
  ok(calls.fork[0].atSeq === 2, 'regenerate forks after the previous turn end')
  const finished = await waitForTerminal(created.run.runId)
  ok(finished && finished.status === 'done', 'background continuation settles as done')
  ok(calls.setCwd[0] && calls.setCwd[0].directory === created.run.sandboxPath, 'branch cwd points at the sandbox')
  ok(calls.prompt[0].sessionId === 'branch-1', 'prompt is sent to the branch session')
  ok(calls.prompt[0].content[0].text === 'second request', 'regenerate re-sends the human input, skipping injected reminders')
  ok(existsSync(path.join(created.run.sandboxPath, 'app.txt')), 'sandbox contains the workspace copy')
  ok(existsSync(path.join(process.env.DSHR_RUN_ROOT, created.run.runId, 'snapshots', 'baseline')), 'baseline snapshot recorded')
  ok((finished.snapshots || []).some(entry => entry.name && entry.name.startsWith('final-')), 'final snapshot recorded after completion')
  ok(calls.rename[0] && calls.rename[0].title.startsWith('【回放分支】'), 'branch session gets a recognizable title')
  ok(finished.sourceLogIntact === true, 'source session log fingerprint is unchanged')

  // 2. insert branches at the end of the turn and sends the supplied message
  calls.fork.length = 0
  calls.prompt.length = 0
  const inserted = await runs.createRun(ctx, invocation, { targetTurn: 2, mode: 'insert', message: 'follow up' })
  ok(calls.fork[0].atSeq === 6, 'insert forks at turn/end seq')
  const insertedFinished = await waitForTerminal(inserted.run.runId)
  ok(calls.prompt[0].content[0].text === 'follow up', 'insert sends the supplied message')
  ok(insertedFinished && insertedFinished.status === 'done', 'insert run settles as done')

  // 3. model override reaches selectModel, and turn 1 regenerate is rejected early
  calls.selectModel.length = 0
  const modeled = await runs.createRun(ctx, invocation, {
    targetTurn: 2, mode: 'regenerate',
    model: { provider: 'deepseek', model: 'deepseek-reasoner', reasoningEffort: 'high' },
  })
  await waitForTerminal(modeled.run.runId)
  ok(calls.selectModel[0] && calls.selectModel[0].provider === 'deepseek', 'model override is selected on the branch')
  let rejected = false
  try { await runs.createRun(ctx, invocation, { targetTurn: 1, mode: 'regenerate' }) } catch { rejected = true }
  ok(rejected, 'regenerate on turn 1 is rejected with a clear error')

  // 4. turn-level continuation: fork at an explicit seq and send the user instruction
  calls.fork.length = 0
  calls.prompt.length = 0
  const turnRun = await runs.createRun(ctx, invocation, { atSeq: 5, message: 'continue from here', roundNumber: 1 })
  const turnFinished = await waitForTerminal(turnRun.run.runId)
  ok(calls.fork[0].atSeq === 5, 'turn continuation forks at the explicit seq')
  ok(calls.prompt[0].content[0].text === 'continue from here', 'turn continuation sends the instruction')
  ok(turnFinished && turnFinished.mode === 'turn' && turnFinished.status === 'done', 'turn continuation run settles as a turn-mode run')
  let missingMessage = false
  try { await runs.createRun(ctx, invocation, { atSeq: 5 }) } catch { missingMessage = true }
  ok(missingMessage, 'turn continuation requires an instruction')

  // 5. rewind restores the baseline snapshot into a new run instead of copying the current workspace
  const rewound = await runs.rewindRun(ctx, invocation, { runId: created.run.runId })
  const rewoundMeta = await waitForTerminal(rewound.run.runId)
  ok(rewound.run.restoredFrom === created.run.runId, 'rewind records the source run')
  ok(rewoundMeta && rewoundMeta.sandboxMode === 'restore', 'rewind restores a snapshot instead of creating a worktree')
  ok(existsSync(path.join(rewound.run.sandboxPath, 'app.txt')), 'rewind sandbox carries the baseline files')
  let rewindNeedsRun = false
  try { await runs.rewindRun(ctx, invocation, {}) } catch { rewindNeedsRun = true }
  ok(rewindNeedsRun, 'rewind requires a run id')

  // 6. crash recovery: an active run whose branch is already idle settles as done
  const orphanId = '11111111-1111-4111-8111-111111111111'
  const orphanSandbox = path.join(process.env.DSHR_SANDBOX_ROOT, orphanId)
  await mkdir(orphanSandbox, { recursive: true })
  await writeFile(path.join(orphanSandbox, 'app.txt'), 'recovered\n')
  const orphanDir = path.join(process.env.DSHR_RUN_ROOT, orphanId)
  await mkdir(orphanDir, { recursive: true })
  await writeFile(path.join(orphanDir, 'meta.json'), JSON.stringify({
    runId: orphanId,
    sourceSessionId: 'source-session',
    branchSessionId: 'branch-idle',
    status: 'continuing',
    sandboxPath: orphanSandbox,
    snapshots: [],
    createdAt: Date.now(),
  }))
  await runs.recoverInterrupted(ctx)
  const recovered = JSON.parse(await readFile(path.join(orphanDir, 'meta.json'), 'utf8'))
  ok(recovered.status === 'done', 'crash recovery settles an idle active run')
  ok((recovered.snapshots || []).some(entry => entry.name.startsWith('final-')), 'crash recovery writes a final snapshot')

  const listed = await runs.listRunsFor(ctx, invocation)
  ok(listed.runs.length >= 5, 'runs are persisted and listable')
} finally {
  await new Promise(resolve => setTimeout(resolve, 400))
  await rm(base, { recursive: true, force: true, maxRetries: 3 })
}

console.log(`\nFLOW_OK (${pass} assertions)`)
