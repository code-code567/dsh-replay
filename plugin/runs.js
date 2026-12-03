/**
 * Phase 1 core: sandboxed fork-continuation runs.
 *
 * A Run is stored under ~/.dsh/storages/dsh-replay/runs/<runId>/:
 *   meta.json        run metadata (source session, branch session, sandbox path, status)
 *   sandbox/         isolated copy of the source workspace
 *   snapshots/       workspace snapshots (baseline / final)
 *   pre-adopt/       backups of workspace files overwritten by an adoption
 */

import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile, readdir, stat, rm, copyFile, lstat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const RUN_ROOT = process.env.DSHR_RUN_ROOT || path.join(homedir(), '.dsh', 'storages', 'dsh-replay', 'runs')
const SANDBOX_ROOT = process.env.DSHR_SANDBOX_ROOT || path.join(homedir(), '.dsh', 'storages', 'dsh-replay', 'sandboxes')
const IGNORED_SEGMENTS = new Set([
  '.git', 'node_modules', '.next', 'dist', 'build', 'coverage', '.turbo', '.cache',
  '.gradle', 'target', '.venv', 'venv', '__pycache__', '.pnpm-store', '.DS_Store',
])
const MAX_HASH_FILES = 8000
const MAX_FILE_BYTES = 8 * 1024 * 1024
const TERMINAL = new Set(['done', 'error', 'reverted', 'adopted', 'cancelled', 'input-required'])
const ACTIVE = new Set(['preparing', 'continuing'])
/** Runs owned by this Host process; a periodic recovery sweep must not race them. */
const LIVE = new Set()

function now() {
  return Date.now()
}

function isRunId(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

function runDirOf(runId) {
  return path.join(RUN_ROOT, runId)
}

function metaPath(runId) {
  return path.join(runDirOf(runId), 'meta.json')
}

async function loadRun(runId) {
  const text = await readFile(metaPath(runId), 'utf8')
  return JSON.parse(text)
}

async function saveRun(meta) {
  meta.updatedAt = now()
  await mkdir(runDirOf(meta.runId), { recursive: true })
  await writeFile(metaPath(meta.runId), JSON.stringify(meta, null, 2), 'utf8')
  return meta
}

async function listRunIds() {
  try {
    const entries = await readdir(RUN_ROOT, { withFileTypes: true })
    return entries.filter(entry => entry.isDirectory()).map(entry => entry.name)
  } catch (error) {
    if (error && error.code === 'ENOENT') return []
    throw error
  }
}

async function listRuns() {
  const ids = await listRunIds()
  const runs = []
  for (const id of ids) {
    try {
      runs.push(await loadRun(id))
    } catch {
      // ignore half-written runs
    }
  }
  return runs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
}

function isIgnored(rel) {
  const segments = rel.split(path.sep)
  return segments.some(segment => IGNORED_SEGMENTS.has(segment))
}

function safeRel(rel) {
  const normalized = path.normalize(rel)
  if (normalized.startsWith('..') || path.isAbsolute(normalized)) throw new Error(`unsafe path: ${rel}`)
  return normalized
}

async function walkFiles(root, collected = new Map(), relBase = '') {
  let entries
  try {
    entries = await readdir(path.join(root, relBase), { withFileTypes: true })
  } catch {
    return collected
  }
  for (const entry of entries) {
    const rel = relBase === '' ? entry.name : path.join(relBase, entry.name)
    if (isIgnored(rel)) continue
    if (entry.isDirectory()) {
      await walkFiles(root, collected, rel)
      continue
    }
    if (!entry.isFile()) continue
    if (collected.size >= MAX_HASH_FILES) return collected
    collected.set(rel, null)
  }
  return collected
}

async function hashFile(filePath) {
  const info = await stat(filePath)
  if (info.size > MAX_FILE_BYTES) return `size:${info.size}`
  const hash = createHash('sha1')
  hash.update(await readFile(filePath))
  return hash.digest('hex')
}

async function hashTree(root) {
  const rels = [...(await walkFiles(root)).keys()]
  const map = new Map()
  for (const rel of rels) {
    try {
      map.set(rel, await hashFile(path.join(root, rel)))
    } catch {
      // vanished while walking
    }
  }
  return map
}

async function copyTree(source, target) {
  await mkdir(target, { recursive: true })
  const rels = [...(await walkFiles(source)).keys()]
  for (const rel of rels) {
    const from = path.join(source, rel)
    const to = path.join(target, rel)
    try {
      const info = await lstat(from)
      if (info.isFile()) {
        await mkdir(path.dirname(to), { recursive: true })
        await copyFile(from, to)
      }
    } catch {
      // skip unreadable files
    }
  }
}

async function snapshot(run, name) {
  const target = path.join(runDirOf(run.runId), 'snapshots', name)
  await rm(target, { recursive: true, force: true })
  await copyTree(run.sandboxPath, target)
  run.snapshots = [...(run.snapshots || []), { name, at: now() }]
  return target
}

function runProcess(command, args, input) {
  return new Promise(resolve => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => {
      stdout += chunk
      if (stdout.length > 64 * 1024 * 1024) child.kill()
    })
    child.stderr.on('data', chunk => {
      stderr += chunk
    })
    child.on('error', error => resolve({ ok: false, stdout, stderr: String(error) }))
    child.on('close', code => resolve({ ok: code === 0, stdout, stderr }))
    // always close stdin: some git commands block on an open pipe
    if (typeof input === 'string' && input !== '') child.stdin.end(input)
    else child.stdin.end()
  })
}

async function git(cwd, args, input) {
  return runProcess('git', ['-C', cwd, ...args], input)
}

async function walkUntracked(cwd) {
  const result = await git(cwd, ['ls-files', '--others', '--exclude-standard', '-z'])
  if (!result.ok) return []
  return result.stdout.split('\0').filter(Boolean)
}

async function createSandbox(cwd, sandboxPath) {
  const inside = await git(cwd, ['rev-parse', '--is-inside-work-tree'])
  if (inside.ok && inside.stdout.trim() === 'true') {
    const worktree = await git(cwd, ['worktree', 'add', '--detach', sandboxPath, 'HEAD'])
    if (worktree.ok) {
      const diff = await git(cwd, ['diff', '--binary', 'HEAD'])
      if (diff.ok && diff.stdout !== '') {
        await git(sandboxPath, ['apply', '--binary', '-'], diff.stdout)
      }
      for (const rel of await walkUntracked(cwd)) {
        const from = path.join(cwd, safeRel(rel))
        const to = path.join(sandboxPath, safeRel(rel))
        try {
          await mkdir(path.dirname(to), { recursive: true })
          await copyFile(from, to)
        } catch {
          // skip unreadable
        }
      }
      return { mode: 'worktree' }
    }
  }
  await copyTree(cwd, sandboxPath)
  return { mode: 'copy' }
}

function textOfContent(content) {
  if (!Array.isArray(content)) return ''
  return content
    .map(block => (block && block.type === 'text' && typeof block.text === 'string' ? block.text : ''))
    .filter(Boolean)
    .join('\n')
}

/** Cheap append-only fingerprint of the source log; data is never rewritten in place. */
function digestEvents(events) {
  const hash = createHash('sha256')
  for (const event of events) hash.update(`${event.seq}:${event.type}:${event.time || 0}\n`)
  return hash.digest('hex')
}

/** True for the actual typed prompt, false for harness-injected context reminders. */
function isHumanText(text) {
  const flat = text.trimStart()
  if (flat === '') return false
  return !(
    flat.startsWith('<system-reminder>')
    || flat.startsWith('Time sampled while preparing')
    || flat.startsWith('The working directory changed')
    || flat.startsWith('Background subagent')
    || flat.startsWith('A skill is')
    || flat.startsWith('This session is a continuation')
  )
}

/** Collect turn boundaries and the user text of each turn from the source session log. */
async function readTurnIndex(ctx, sessionId) {
  const snapshot = await ctx.sessionQuery.readSession(sessionId)
  const events = Array.isArray(snapshot.events) ? snapshot.events : []
  const turns = new Map()
  let current = null
  for (const event of events) {
    if (event.type === 'turn/start') {
      current = { turn: event.data.turn, startSeq: event.seq, endSeq: null, userText: '', endReason: null }
      turns.set(event.data.turn, current)
    }
    if (!current) continue
    if (event.type === 'user/message') {
      const text = textOfContent((event.data && event.data.content) || (event.data && event.data.message && event.data.message.content))
      if (text && current.userText === '') current.userText = text
      if (text && isHumanText(text)) current.userText = text
    }
    if (event.type === 'turn/end') {
      current.endSeq = event.seq
      current.endReason = event.data && event.data.reason ? event.data.reason.kind : null
      current = null
    }
  }
  const lastSeq = events.length > 0 ? events[events.length - 1].seq : 0
  return { snapshot, events, turns, lastSeq }
}

async function resolveModelSelection(turnIndex, targetTurn) {
  const order = [...turnIndex.turns.keys()].sort((a, b) => a - b)
  const selected = []
  for (const event of turnIndex.events) {
    if (event.type === 'model/selection') selected.push(event.data)
  }
  // model/selection events carry provider/model/reasoningEffort
  if (selected.length > 0) return selected[selected.length - 1]
  return null
}

async function continueRun(ctx, meta) {
  try {
    const turnIndex = await readTurnIndex(ctx, meta.sourceSessionId)
    const turns = turnIndex.turns
    const targetTurn = meta.targetTurn
    const turn = turns.get(targetTurn)
    if (!turn) throw new Error(`turn ${targetTurn} not found`)
    const promptText = meta.promptText || turn.userText
    if (!promptText) throw new Error('this turn has no user message to replay')

    const signal = new AbortController().signal
    const agentResult = await ctx.sessionController.resolveAgent(meta.branchSessionId)
    if (!agentResult || !agentResult.agent) {
      throw new Error(agentResult && agentResult.error ? JSON.stringify(agentResult.error) : 'branch agent unavailable')
    }
    const agent = agentResult.agent
    await ctx.workingDirectory.set(agent, meta.sandboxPath)
    if (meta.model && meta.model.provider && meta.model.model) {
      await ctx.sessionController.selectModel({
        sessionId: meta.branchSessionId,
        provider: meta.model.provider,
        model: meta.model.model,
        ...(meta.model.reasoningEffort ? { reasoningEffort: meta.model.reasoningEffort } : {}),
      })
    }

    meta.status = 'continuing'
    meta.startedAt = now()
    await saveRun(meta)
    const before = await ctx.sessionController.state({ sessionId: meta.branchSessionId }, signal)
    const startCursor = before && typeof before.cursor === 'number' ? before.cursor : 0
    await ctx.sessionController.prompt({
      requestId: `replay-${meta.runId}-${now()}`,
      sessionId: meta.branchSessionId,
      mode: 'queue',
      content: [{ type: 'text', text: promptText }],
    }, signal)

    // The branch may still look idle before the queued turn starts; wait for it
    // to actually begin so we never mark the run done prematurely.
    let started = false
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const state = await ctx.sessionController.state({ sessionId: meta.branchSessionId }, signal)
      if (state && (state.running || state.cursor > startCursor || (state.queue && state.queue.length > 0))) {
        started = true
        break
      }
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    if (!started) throw new Error('branch session did not start the queued turn')

    let lastCursor = startCursor
    for (let round = 0; round < 40; round += 1) {
      const waited = await ctx.sessionController.wait({
        sessionId: meta.branchSessionId,
        timeoutMs: 120000,
        afterSeq: lastCursor,
        maxMessages: 2000,
      }, signal)
      lastCursor = waited && waited.state ? waited.state.cursor : lastCursor
      if (!waited) break
      if (waited.reason === 'idle') {
        meta.status = 'done'
        break
      }
      if (waited.reason === 'input-required') {
        meta.status = 'input-required'
        break
      }
      if (waited.reason === 'timeout') {
        if (!waited.state || (!waited.state.running && (!waited.state.queue || waited.state.queue.length === 0))) {
          meta.status = 'done'
          break
        }
        continue
      }
    }
    if (ACTIVE.has(meta.status)) meta.status = 'done'
    meta.finishedAt = now()
    const finalSnapshot = await snapshot(meta, `final-${now()}`)
    meta.finalSnapshot = finalSnapshot
    try {
      const after = await readTurnIndex(ctx, meta.sourceSessionId)
      meta.sourceLogIntact = digestEvents(after.events) === meta.sourceLog.digest
      meta.sourceLogAfter = {
        count: after.events.length,
        lastSeq: after.events.length > 0 ? after.events[after.events.length - 1].seq : null,
      }
    } catch {
      meta.sourceLogIntact = null
    }
    await saveRun(meta)
  } catch (error) {
    try {
      const meta2 = await loadRun(meta.runId)
      meta2.status = 'error'
      meta2.error = error && error.message ? error.message : String(error)
      meta2.finishedAt = now()
      await saveRun(meta2)
    } catch {
      // ignore
    }
  }
}

async function findSessionCwd(ctx, sessionId) {
  try {
    const snapshot = await ctx.sessionQuery.readSession(sessionId)
    if (snapshot && snapshot.session && snapshot.session.cwd) return snapshot.session.cwd
  } catch {
    // fall through to registry
  }
  try {
    const listed = await ctx.sessionController.list({})
    const item = (listed.items || []).find(entry => entry.sessionId === sessionId)
    if (item && item.cwd) return item.cwd
  } catch {
    // fall through
  }
  return null
}

function publicRun(meta) {
  return {
    runId: meta.runId,
    sourceSessionId: meta.sourceSessionId,
    branchSessionId: meta.branchSessionId,
    status: meta.status,
    mode: meta.mode,
    targetTurn: meta.targetTurn,
    sourceRound: meta.sourceRound || null,
    atSeq: meta.atSeq,
    workspaceCwd: meta.workspaceCwd,
    sandboxPath: meta.sandboxPath,
    sandboxMode: meta.sandboxMode,
    error: meta.error || null,
    adopted: Boolean(meta.adopted),
    adoptedFiles: meta.adoptedFiles || [],
    restoredFrom: meta.restoredFrom || null,
    sourceLogIntact: meta.sourceLogIntact,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    snapshots: (meta.snapshots || []).map(item => item.name),
  }
}

/** Cosmetic branch title so the new Session is recognizable in the sidebar. */
function branchTitle(meta) {
  const mode = meta.mode === 'turn' ? 'Turn' : meta.mode === 'insert' ? 'Insert' : 'Regenerate'
  return `【回放分支】${mode} · T${meta.targetTurn} · ${String(meta.runId).slice(0, 8)}`
}

export async function createRun(ctx, invocation, payload) {
  const sourceSessionId = (payload && typeof payload.sourceSessionId === 'string' && payload.sourceSessionId !== '')
    ? payload.sourceSessionId
    : invocation.agent.id
  const explicitAtSeq = payload && Number.isInteger(payload.atSeq) ? payload.atSeq : null
  const targetTurn = payload && Number.isInteger(payload.targetTurn) ? payload.targetTurn : NaN
  if (explicitAtSeq === null && (!Number.isInteger(targetTurn) || targetTurn < 1)) {
    throw new Error('targetTurn must be >= 1 (or pass an explicit atSeq)')
  }
  const mode = explicitAtSeq !== null ? 'turn' : (payload.mode === 'insert' ? 'insert' : 'regenerate')
  try {
    const sourceState = await ctx.sessionController.state({ sessionId: sourceSessionId }, new AbortController().signal)
    if (sourceState && sourceState.running) {
      throw new Error('the source session is running; wait for the current turn to finish before starting a replay run')
    }
  } catch (error) {
    if (error && error.message && error.message.includes('source session is running')) throw error
    // a state read failure is not fatal: fork will surface the real error
  }
  const cwd = await findSessionCwd(ctx, sourceSessionId)
  if (!cwd) throw new Error('cannot resolve the session working directory')
  if (mode === 'regenerate' && targetTurn === 1) {
    throw new Error('fork cannot branch before the first trace; choose a later trace')
  }
  const turnIndex = await readTurnIndex(ctx, sourceSessionId)
  let turn
  let atSeq
  if (mode === 'turn') {
    if (!turnIndex.events.some(event => event.seq === explicitAtSeq)) {
      throw new Error(`event seq ${explicitAtSeq} does not exist in this session`)
    }
    // attribute the explicit boundary to the trace (projection turn) that owns it
    for (const candidate of turnIndex.turns.values()) {
      if (candidate.startSeq <= explicitAtSeq && (candidate.endSeq === null || explicitAtSeq <= candidate.endSeq)) {
        turn = candidate
        break
      }
    }
    if (!turn) {
      // fall back to the last started trace
      turn = [...turnIndex.turns.values()].sort((a, b) => b.startSeq - a.startSeq)[0]
    }
    atSeq = explicitAtSeq
  } else {
    turn = turnIndex.turns.get(targetTurn)
    if (!turn) throw new Error(`turn ${targetTurn} not found`)
  }
  if (mode === 'insert') {
    atSeq = typeof turn.endSeq === 'number' ? turn.endSeq : turnIndex.lastSeq
  } else if (mode === 'regenerate') {
    // Fork after the previous turn ended (clean turn boundary), which is more
    // reliable than startSeq - 1 when the log contains gap events between turns.
    const previous = turnIndex.turns.get(targetTurn - 1)
    atSeq = previous && typeof previous.endSeq === 'number' ? previous.endSeq : turn.startSeq - 1
    if (atSeq < 0) throw new Error('cannot branch before the first event of the session')
  }
  const promptText = mode === 'turn'
    ? (typeof payload.message === 'string' ? payload.message.trim() : '')
    : (mode === 'insert'
      ? (typeof payload.message === 'string' && payload.message.trim() !== '' ? payload.message.trim() : turn.userText)
      : (typeof payload.message === 'string' && payload.message.trim() !== '' ? payload.message.trim() : turn.userText))
  if (!promptText) {
    const known = [...turnIndex.turns.keys()].sort((a, b) => a - b).slice(0, 40)
    throw new Error(`no prompt text to send (target ${String(targetTurn)}; turns ${known.join(',')})`)
  }

  const runId = randomUUID()
  const runDir = runDirOf(runId)
  const sandboxPath = path.join(SANDBOX_ROOT, runId)
  await mkdir(runDir, { recursive: true })
  await mkdir(SANDBOX_ROOT, { recursive: true })

  let restore = null
  if (payload && typeof payload.restoreFromRunId === 'string' && payload.restoreFromRunId !== '') {
    if (!isRunId(payload.restoreFromRunId)) throw new Error('restoreFromRunId must be a run id')
    const previous = await loadRun(payload.restoreFromRunId).catch(() => null)
    if (!previous) throw new Error(`run ${payload.restoreFromRunId} not found`)
    const hasBaseline = (previous.snapshots || []).some(item => item.name === 'baseline')
    const snapshotDir = path.join(runDirOf(previous.runId), 'snapshots', 'baseline')
    if (!hasBaseline || !existsSync(snapshotDir)) throw new Error(`run ${previous.runId} has no baseline snapshot to restore`)
    restore = { runId: previous.runId, dir: snapshotDir }
  }

  const meta = {
    runId,
    sourceSessionId,
    branchSessionId: null,
    status: 'preparing',
    mode,
    targetTurn: turn ? turn.turn : targetTurn,
    sourceRound: Number.isInteger(payload.roundNumber) ? payload.roundNumber : null,
    atSeq,
    promptText,
    workspaceCwd: cwd,
    sandboxPath,
    sandboxMode: null,
    model: payload.model || null,
    createdAt: now(),
    updatedAt: now(),
    snapshots: [],
    adopted: false,
    adoptedFiles: [],
    baseline: null,
    restoredFrom: restore ? restore.runId : null,
    sourceLog: {
      count: turnIndex.events.length,
      lastSeq: turnIndex.events.length > 0 ? turnIndex.events[turnIndex.events.length - 1].seq : null,
      digest: digestEvents(turnIndex.events),
    },
    sourceLogIntact: null,
  }

  try {
    meta.baseline = Object.fromEntries(await hashTree(cwd))
    if (restore) {
      await rm(sandboxPath, { recursive: true, force: true })
      await copyTree(restore.dir, sandboxPath)
      meta.sandboxMode = 'restore'
    } else {
      meta.sandboxMode = (await createSandbox(cwd, sandboxPath)).mode
    }
    await snapshot(meta, 'baseline')

    const forked = await ctx.sessionController.fork({
      sessionId: sourceSessionId,
      atSeq,
      allowMigration: true,
    })
    meta.branchSessionId = forked.sessionId
    try {
      if (typeof ctx.sessionController.rename === 'function') {
        await ctx.sessionController.rename({ sessionId: forked.sessionId, title: branchTitle(meta) })
      }
    } catch {
      // the title is cosmetic; never fail a run because of it
    }
    await saveRun(meta)

    // Start the background continuation, but return a frozen view so the 2.5s
    // status polling cannot observe a half-mutated status.
    meta.status = 'continuing'
    meta.startedAt = now()
    await saveRun(meta)
    const view = JSON.parse(JSON.stringify(publicRun(meta)))
    LIVE.add(meta.runId)
    continueRun(ctx, meta).finally(() => { LIVE.delete(meta.runId) }).catch(() => {})
    return { ok: true, run: view }
  } catch (error) {
    meta.status = 'error'
    meta.error = error && error.message ? error.message : String(error)
    try {
      await saveRun(meta)
    } catch {
      // ignore
    }
    throw error
  }
}

export async function getRun(ctx, payload) {
  const meta = await loadRun(String(payload.runId || ''))
  // The background continuation owns the run status; polling must not race it.
  return { ok: true, run: publicRun(meta) }
}

export async function listRunsFor(ctx, invocation) {
  const runs = (await listRuns()).filter(meta => meta.sourceSessionId === invocation.agent.id)
  return { ok: true, runs: runs.map(publicRun) }
}

async function diffTrees(sandbox, workspace) {
  const left = await hashTree(sandbox)
  const right = await hashTree(workspace)
  const files = []
  const all = new Set([...left.keys(), ...right.keys()])
  for (const rel of [...all].sort()) {
    if (isIgnored(rel)) continue
    const inSandbox = left.has(rel)
    const inWorkspace = right.has(rel)
    if (inSandbox && inWorkspace) {
      if (left.get(rel) !== right.get(rel)) files.push({ path: rel, kind: 'modified', sandboxHash: left.get(rel), workspaceHash: right.get(rel) })
    } else if (inSandbox) {
      files.push({ path: rel, kind: 'added', sandboxHash: left.get(rel) })
    } else {
      files.push({ path: rel, kind: 'deleted', workspaceHash: right.get(rel) })
    }
    if (files.length >= 5000) break
  }
  return files
}

async function readPreview(filePath) {
  try {
    const info = await stat(filePath)
    if (!info.isFile() || info.size > 64 * 1024) return null
    const buffer = await readFile(filePath)
    if (buffer.includes(0)) return null
    const text = buffer.toString('utf8')
    const lines = text.split('\n')
    const clipped = lines.slice(0, 200).join('\n')
    return clipped + (lines.length > 200 ? '\n…' : '')
  } catch {
    return null
  }
}

export async function diffRun(payload) {
  const meta = await loadRun(String(payload.runId || ''))
  if (!meta.sandboxPath || !meta.workspaceCwd) throw new Error('run has no sandbox')
  const files = await diffTrees(meta.sandboxPath, meta.workspaceCwd)
  const withPreview = []
  for (const entry of files) {
    const previewPath = entry.kind === 'deleted'
      ? path.join(meta.workspaceCwd, entry.path)
      : path.join(meta.sandboxPath, entry.path)
    withPreview.push({ ...entry, preview: withPreview.length < 30 ? await readPreview(previewPath) : null })
  }
  return { ok: true, run: publicRun(meta), files: withPreview, total: withPreview.length }
}

export async function adoptRun(ctx, payload) {
  const meta = await loadRun(String(payload.runId || ''))
  if (meta.status === 'reverted' || meta.status === 'cancelled') throw new Error('run is not adoptable')
  if (!meta.sandboxPath || !meta.workspaceCwd) throw new Error('run has no sandbox')
  const all = await diffTrees(meta.sandboxPath, meta.workspaceCwd)
  const wanted = Array.isArray(payload.files) && payload.files.length > 0
    ? new Set(payload.files.map(safeRel))
    : null
  const files = wanted ? all.filter(entry => wanted.has(entry.path)) : all
  if (files.length === 0) return { ok: true, adopted: [], run: publicRun(meta) }

  const backupDir = path.join(runDirOf(meta.runId), 'pre-adopt')
  await rm(backupDir, { recursive: true, force: true })
  await mkdir(backupDir, { recursive: true })
  const manifest = []
  for (const entry of files) {
    const workspaceFile = path.join(meta.workspaceCwd, entry.path)
    const existed = existsSync(workspaceFile)
    if (existed) {
      const backupFile = path.join(backupDir, entry.path)
      await mkdir(path.dirname(backupFile), { recursive: true })
      await copyFile(workspaceFile, backupFile)
    }
    manifest.push({ path: entry.path, kind: entry.kind, existed })
  }
  await writeFile(path.join(runDirOf(meta.runId), 'pre-adopt.json'), JSON.stringify(manifest, null, 2), 'utf8')

  const applied = []
  for (const entry of files) {
    const target = path.join(meta.workspaceCwd, entry.path)
    if (entry.kind === 'deleted') {
      await rm(target, { force: true })
      applied.push(entry.path)
      continue
    }
    const source = path.join(meta.sandboxPath, entry.path)
    await mkdir(path.dirname(target), { recursive: true })
    await copyFile(source, target)
    applied.push(entry.path)
  }
  meta.adopted = true
  meta.adoptedAt = now()
  meta.adoptedFiles = [...new Set([...(meta.adoptedFiles || []), ...applied])]
  await saveRun(meta)
  return { ok: true, adopted: applied, run: publicRun(meta) }
}

export async function revertRun(ctx, payload) {
  const meta = await loadRun(String(payload.runId || ''))
  if (meta.status === 'reverted') return { ok: true, run: publicRun(meta), warnings: [] }
  const warnings = []
  if (meta.adopted) {
    try {
      const manifest = JSON.parse(await readFile(path.join(runDirOf(meta.runId), 'pre-adopt.json'), 'utf8'))
      const backupDir = path.join(runDirOf(meta.runId), 'pre-adopt')
      for (const entry of manifest) {
        const target = path.join(meta.workspaceCwd, entry.path)
        if (entry.existed) {
          const source = path.join(backupDir, entry.path)
          await mkdir(path.dirname(target), { recursive: true })
          await copyFile(source, target)
        } else {
          await rm(target, { force: true })
        }
      }
    } catch (error) {
      warnings.push(`restore failed: ${error && error.message ? error.message : String(error)}`)
    }
  }
  try {
    if (meta.branchSessionId) await ctx.workspaceRegistry.archiveSession(meta.branchSessionId, { stopActivity: true })
  } catch (error) {
    warnings.push(`archive failed: ${error && error.message ? error.message : String(error)}`)
  }
  try {
    await rm(meta.sandboxPath, { recursive: true, force: true })
  } catch (error) {
    warnings.push(`sandbox cleanup failed: ${error && error.message ? error.message : String(error)}`)
  }
  meta.status = 'reverted'
  meta.revertedAt = now()
  meta.adopted = false
  await saveRun(meta)
  return { ok: true, run: publicRun(meta), warnings }
}

export async function driftRun(payload) {
  const meta = await loadRun(String(payload.runId || ''))
  const baseline = meta.baseline || {}
  const current = Object.fromEntries(await hashTree(meta.workspaceCwd))
  const changed = []
  for (const rel of new Set([...Object.keys(baseline), ...Object.keys(current)])) {
    if (baseline[rel] !== current[rel]) changed.push(rel)
    if (changed.length >= 200) break
  }
  return { ok: true, run: publicRun(meta), changed, count: changed.length }
}

export async function cancelRun(ctx, payload) {
  const meta = await loadRun(String(payload.runId || ''))
  try {
    if (meta.branchSessionId) await ctx.sessionController.cancel({ sessionId: meta.branchSessionId })
  } catch {
    // ignore
  }
  meta.status = 'cancelled'
  meta.finishedAt = now()
  await saveRun(meta)
  return { ok: true, run: publicRun(meta) }
}

export async function rewindRun(ctx, invocation, payload) {
  const runId = payload && typeof payload.runId === 'string' ? payload.runId : ''
  if (!runId) throw new Error('rewind requires the runId of a previous run')
  if (!isRunId(runId)) throw new Error('runId must be a run id')
  const previous = await loadRun(runId).catch(() => null)
  if (!previous) throw new Error(`run ${runId} not found`)
  if (ACTIVE.has(previous.status)) throw new Error('this run is still active; wait for it to finish before rewinding')
  const hasBaseline = (previous.snapshots || []).some(item => item.name === 'baseline')
  if (!hasBaseline) throw new Error('this run has no baseline snapshot to rewind to')
  const request = {
    sourceSessionId: previous.sourceSessionId,
    restoreFromRunId: previous.runId,
    message: payload.message || previous.promptText,
    model: payload.model || previous.model,
  }
  if (previous.mode === 'turn') request.atSeq = previous.atSeq
  else {
    request.targetTurn = previous.targetTurn
    request.mode = previous.mode
  }
  return createRun(ctx, invocation, request)
}

/** Pure helpers exposed for tests (no ctx required). */
export const __testing = { createSandbox, hashTree, copyTree, diffTrees, safeRel, textOfContent, walkFiles, isIgnored }

/** Mark runs left active by a crashed process as interrupted when their branch is idle. */
export async function recoverInterrupted(ctx) {
  const runs = await listRuns()
  for (const meta of runs) {
    if (!ACTIVE.has(meta.status)) continue
    if (LIVE.has(meta.runId)) continue
    try {
      if (!meta.branchSessionId) {
        meta.status = 'interrupted'
        meta.error = 'plugin restarted before the branch session was created'
        await saveRun(meta)
        continue
      }
      const state = await ctx.sessionController.state({ sessionId: meta.branchSessionId }, new AbortController().signal)
      if (!state || (!state.running && (!state.queue || state.queue.length === 0))) {
        meta.status = 'done'
        meta.finishedAt = now()
        try {
          meta.finalSnapshot = await snapshot(meta, `final-${now()}`)
        } catch {
          // ignore
        }
        await saveRun(meta)
      }
    } catch {
      // ignore
    }
  }
}
