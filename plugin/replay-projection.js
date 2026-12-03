/**
 * The `replayGraph` projection unit.
 *
 * A synchronous fold over committed Session events that produces the node list
 * the Replay view draws as a flow graph:
 *
 *   turn (container) → step (container) → user/context/system/developer input,
 *   model request, assistant output, tool call, tool result, retry, compaction,
 *   model selection.
 *
 * Design rules inherited from the projection seam:
 * - `apply` returns the SAME state reference for events the unit ignores, so the
 *   registry's identity gates suppress downstream work.
 * - Every node is bounded: previews and detail payloads are clipped, so the wire
 *   value stays small enough to push on every committed event.
 * - The state is plain JSON (checkpointable) with `stateVersion` bumped whenever
 *   fields or fold semantics change.
 *
 * Phase 0 is strictly read-only: no session append, no model call, no tool run.
 */

/** Hard cap on retained nodes; beyond it the fold stops growing and flags truncation. */
const MAX_NODES = 8000

/** Every bounded field the fold writes. */
const LIMITS = Object.freeze({
  assistantText: 1800,
  reasoning: 700,
  userText: 1400,
  contextText: 240,
  systemText: 600,
  developerText: 300,
  argsPreview: 400,
  argsDetail: 4000,
  resultPreview: 1600,
  resultDetail: 6000,
  errorText: 600,
  toolNames: 60,
  modelText: 200,
  metaDetail: 2000,
  blockDetail: 600,
})

/** Frozen initial state; `apply` replaces it, never mutates it. */
const EMPTY_STATE = Object.freeze({
  nodes: Object.freeze([]),
  openTurn: null,
  openStep: null,
  compactionId: null,
  truncated: false,
})

/**
 * Loose runtime schema. The projection registry only calls `parse`, so a full
 * schema library is unnecessary for a private reading aid; this validates the
 * shape that the client dereferences and rejects values a checkpoint could not
 * have produced.
 */
const STATE_SCHEMA = {
  parse(value) {
    if (value === null || typeof value !== 'object') throw new Error('replayGraph: state must be an object')
    if (!Array.isArray(value.nodes)) throw new Error('replayGraph: state.nodes must be an array')
    return value
  },
}

const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : null)

/** Clip one display line: collapse whitespace, then truncate with an ellipsis. */
function clip(value, limit) {
  const text = typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > limit ? `${flat.slice(0, Math.max(0, limit - 1)).trimEnd()}…` : flat
}

/** Parse a tool-call argument string when it is valid JSON, so the inspector shows structure. */
function parseJsonText(text) {
  if (typeof text !== 'string' || text.length === 0 || text.length > LIMITS.argsDetail * 4) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Clip a raw JSON-ish payload for the inspector, keeping line structure. */
function clipRaw(value, limit) {
  if (value === undefined) return undefined
  let text
  if (typeof value === 'string') text = value
  else {
    try {
      text = JSON.stringify(value, null, 2)
    } catch {
      text = String(value)
    }
  }
  return text.length > limit ? `${text.slice(0, limit)}\n… truncated (${text.length} chars)` : text
}

/** Space-joined text blocks of one content array. */
function textOf(content) {
  if (!Array.isArray(content)) return ''
  let out = ''
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string') {
      out += out === '' ? block.text : ` ${block.text}`
    }
  }
  return out
}

/** Joined reasoning blocks of one content array. */
function reasoningOf(content) {
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block && block.type === 'reasoning' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
}

/** Distinct content-block type names, for a compact inspector summary. */
function blockTypes(content) {
  if (!Array.isArray(content)) return []
  const seen = new Set()
  for (const block of content) {
    if (block && typeof block.type === 'string') seen.add(block.type)
  }
  return [...seen]
}

/** Tool-call blocks of one assistant content array. */
function toolCallsOf(content) {
  if (!Array.isArray(content)) return []
  return content
    .filter(block => block && block.type === 'tool-call')
    .map(block => ({
      id: typeof block.id === 'string' ? block.id : '',
      name: typeof block.name === 'string' ? block.name : '',
      args: parseJsonText(block.arguments) === undefined ? clipRaw(block.arguments, LIMITS.blockDetail) : parseJsonText(block.arguments),
    }))
}

/** First and last recorded chunk timestamps of one compact assistant stream. */
function streamSpan(stream) {
  if (!Array.isArray(stream)) return { first: undefined, last: undefined }
  let first
  let last
  for (const record of stream) {
    if (!record || typeof record !== 'object') continue
    if (record.type === 'chunk') {
      if (typeof record.time !== 'number') continue
      if (first === undefined || record.time < first) first = record.time
      if (last === undefined || record.time > last) last = record.time
      continue
    }
    if (!Array.isArray(record.dt) || typeof record.time0 !== 'number') continue
    if (first === undefined || record.time0 < first) first = record.time0
    let time = record.time0
    for (const delta of record.dt) {
      if (typeof delta === 'number') time += delta
    }
    if (last === undefined || time > last) last = time
  }
  return { first, last }
}

/** Map a `turn/end` reason to a node status plus readable text. */
function turnEndOf(reason) {
  const kind = reason && typeof reason === 'object' && typeof reason.kind === 'string' ? reason.kind : 'unknown'
  const status = kind === 'aborted' ? 'aborted' : kind === 'error' || kind === 'blocked' ? 'error' : 'ok'
  let text = kind
  if (reason && typeof reason === 'object') {
    if (reason.error && typeof reason.error === 'object') {
      text += ` · ${clip(reason.error.message || reason.error.code || 'error', LIMITS.errorText)}`
    }
    if (reason.reason !== undefined) {
      const cause = typeof reason.reason === 'string' ? reason.reason : reason.reason && reason.reason.reason
      if (causedText(cause)) text += ` · ${clip(cause, LIMITS.errorText)}`
    }
  }
  return { status, text }
}

function causedText(cause) {
  return typeof cause === 'string' && cause.length > 0
}

/**
 * Append one node. When the cap is exceeded we keep the NEWEST nodes and drop whole
 * old turns (instead of refusing new events, which used to hide the latest inputs).
 */
function appendNode(state, node) {
  const nodes = state.nodes.concat([node])
  if (nodes.length <= MAX_NODES) {
    return { ...state, nodes }
  }
  const keepBudget = Math.floor(MAX_NODES * 0.85)
  const counts = new Map()
  for (const item of nodes) {
    const key = typeof item.turn === 'number' ? item.turn : '__global__'
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  const turnKeys = [...counts.keys()].filter(key => typeof key === 'number').sort((a, b) => a - b)
  let remove = nodes.length - keepBudget
  let cutIndex = 0
  while (remove > 0 && cutIndex < turnKeys.length - 1) {
    remove -= counts.get(turnKeys[cutIndex])
    cutIndex += 1
  }
  const cutoffTurn = cutIndex > 0 ? turnKeys[cutIndex] : null
  const kept = cutoffTurn === null
    ? nodes.slice(-keepBudget)
    : nodes.filter(item => typeof item.turn !== 'number' || item.turn >= cutoffTurn)
  return { ...state, nodes: kept, truncated: true }
}

/** Insert or replace one node by id. */
function upsertNode(state, node) {
  const index = state.nodes.findIndex(candidate => candidate.id === node.id)
  if (index < 0) return appendNode(state, node)
  const previous = state.nodes[index]
  const nodes = state.nodes.slice()
  nodes[index] = { ...previous, ...node }
  return { ...state, nodes }
}

/** Patch one existing node; an absent id or an identical patch returns the same state. */
function patchNode(state, id, patch) {
  const index = state.nodes.findIndex(candidate => candidate.id === id)
  if (index < 0) return state
  const previous = state.nodes[index]
  let changed = false
  for (const key of Object.keys(patch)) {
    if (previous[key] !== patch[key]) {
      changed = true
      break
    }
  }
  if (!changed) return state
  const nodes = state.nodes.slice()
  nodes[index] = { ...previous, ...patch }
  return { ...state, nodes }
}

/** Counted item node; the event seq is stable and unique per item. */
function itemNode(event, fields) {
  return {
    id: `e${event.seq}`,
    seq: event.seq,
    time: event.time,
    endTime: null,
    turn: null,
    step: null,
    status: 'ok',
    preview: '',
    detail: null,
    ...fields,
  }
}

/** The fold. */
function apply(state, event) {
  const type = event && typeof event.type === 'string' ? event.type : ''
  const data = event && event.data && typeof event.data === 'object' ? event.data : {}
  // Several log events (request/header, model/selection, retries, compaction)
  // carry no turn/step of their own; they belong to the open turn/step.
  const turn = num(data.turn) === null ? state.openTurn : data.turn
  const step = num(data.step) === null ? state.openStep : data.step

  switch (type) {
    /* ---------------------------------------------------------------- turns */
    case 'turn/start': {
      const next = upsertNode(state, {
        id: `t${data.turn}`,
        kind: 'turn',
        turn,
        step: null,
        seq: event.seq,
        time: event.time,
        endTime: null,
        title: `Turn ${data.turn}`,
        status: 'running',
        preview: '',
        detail: null,
      })
      return { ...next, openTurn: turn, openStep: null }
    }

    case 'turn/end': {
      const end = turnEndOf(data.reason)
      let next = patchNode(state, `t${data.turn}`, {
        endTime: event.time,
        status: end.status,
        detail: { reason: end.text },
      })
      // A turn that ends while its step is still open (abort/error/crash closer)
      // leaves that step running forever unless we close it here.
      const openKey = state.openStep === null ? null : `s${state.openTurn}.${state.openStep}`
      if (openKey !== null) {
        next = patchNode(next, openKey, { endTime: event.time, status: end.status })
      }
      return { ...next, openTurn: null, openStep: null }
    }

    /* ---------------------------------------------------------------- steps */
    case 'step/start': {
      const next = upsertNode(state, {
        id: `s${data.turn}.${data.step}`,
        kind: 'step',
        turn,
        step,
        seq: event.seq,
        time: event.time,
        endTime: null,
        title: `Step ${data.step}`,
        status: 'running',
        preview: '',
        detail: null,
      })
      return { ...next, openTurn: turn, openStep: step }
    }

    case 'step/end': {
      const next = patchNode(state, `s${data.turn}.${data.step}`, {
        endTime: event.time,
        status: 'ok',
      })
      return state.openStep === step ? { ...next, openStep: null } : next
    }

    /* ---------------------------------------------------------------- input */
    case 'user/message': {
      const sourceKind = data.source && typeof data.source.kind === 'string' ? data.source.kind : 'user'
      const human = sourceKind === 'user'
      const text = textOf(data.content)
      const node = itemNode(event, {
        kind: human ? 'user' : 'context',
        turn,
        step,
        title: human ? 'User' : `Context · ${sourceKind}`,
        status: 'ok',
        preview: clip(text || blockTypes(data.content).join(', '), human ? LIMITS.userText : LIMITS.contextText),
        detail: {
          source: sourceKind,
          blocks: blockTypes(data.content),
          text: human ? clipRaw(text, LIMITS.resultDetail) : clipRaw(text, LIMITS.blockDetail),
        },
      })
      const next = appendNode(state, node)
      if (!human || !Number.isFinite(turn)) return next
      return patchNode(next, `t${turn}`, { preview: clip(text, LIMITS.userText) })
    }

    case 'system/message': {
      const content = data.message && data.message.content
      const text = textOf(content)
      return appendNode(state, itemNode(event, {
        kind: 'system',
        turn,
        step,
        title: 'System prompt',
        status: 'ok',
        preview: clip(text, LIMITS.systemText),
        detail: { blocks: blockTypes(content) },
      }))
    }

    case 'developer/message': {
      const content = data.message && data.message.content
      const text = textOf(content)
      return appendNode(state, itemNode(event, {
        kind: 'developer',
        turn,
        step,
        title: 'Tool change',
        status: 'ok',
        preview: clip(text || blockTypes(content).join(', '), LIMITS.developerText),
        detail: { blocks: blockTypes(content), text: clipRaw(text, LIMITS.blockDetail) },
      }))
    }

    /* ------------------------------------------------------------ assistant */
    case 'assistant/message': {
      const message = data.message && typeof data.message === 'object' ? data.message : {}
      const content = message.content
      const text = textOf(content)
      const reasoning = reasoningOf(content)
      const usage = data.usage && typeof data.usage === 'object' ? data.usage : null
      const span = streamSpan(data.stream)
      return appendNode(state, itemNode(event, {
        kind: 'assistant',
        turn,
        step,
        time: typeof span.first === 'number' ? span.first : event.time,
        endTime: typeof span.last === 'number' ? span.last : event.time,
        title: 'Assistant',
        status: data.interrupted === true ? 'aborted' : 'ok',
        preview: clip(text, LIMITS.assistantText),
        detail: {
          blocks: blockTypes(content),
          reasoning: clip(reasoning, LIMITS.reasoning),
          toolCalls: toolCallsOf(content),
          usage,
          interrupted: data.interrupted === true,
        },
      }))
    }

    case 'assistant/attempt': {
      const stream = Array.isArray(data.stream) ? data.stream : []
      return appendNode(state, itemNode(event, {
        kind: 'attempt',
        turn,
        step,
        title: 'Failed attempt',
        status: 'error',
        preview: 'Model attempt settled without a visible message',
        detail: { streamRecords: stream.length },
      }))
    }

    /* ---------------------------------------------------------------- tools */
    case 'tool/call': {
      const args = typeof data.arguments === 'string' ? data.arguments : ''
      return appendNode(state, itemNode(event, {
        kind: 'tool-call',
        turn,
        step,
        title: typeof data.name === 'string' ? data.name : 'tool',
        status: 'running',
        preview: clip(args, LIMITS.argsPreview),
        detail: {
          callId: data.callId,
          args: parseJsonText(args) === undefined ? clipRaw(args, LIMITS.argsDetail) : parseJsonText(args),
        },
      }))
    }

    case 'tool/result': {
      const message = data.message && typeof data.message === 'object' ? data.message : {}
      const text = textOf(message.content)
      const isError = message.isError === true
      const next = appendNode(state, itemNode(event, {
        kind: 'tool-result',
        turn,
        step,
        title: isError ? 'Tool error' : 'Tool result',
        status: isError ? 'error' : 'ok',
        preview: clip(text, LIMITS.resultPreview),
        detail: {
          callId: message.toolCallId,
          isError,
          blocks: blockTypes(message.content),
          text: clipRaw(text, LIMITS.resultDetail),
          error: data.error === undefined ? null : {
            name: data.error.name,
            code: data.error.code,
            reason: clip(data.error.reason || '', LIMITS.errorText),
          },
          meta: clipRaw(data.meta, LIMITS.metaDetail),
        },
      }))
      const callId = message.toolCallId
      if (typeof callId !== 'string') return next
      const callIndex = next.nodes.findIndex(candidate => candidate.kind === 'tool-call'
        && candidate.detail && candidate.detail.callId === callId && candidate.status === 'running')
      if (callIndex < 0) return next
      const nodes = next.nodes.slice()
      nodes[callIndex] = { ...nodes[callIndex], endTime: event.time, status: isError ? 'error' : 'ok' }
      return { ...next, nodes }
    }

    /* -------------------------------------------------------------- request */
    case 'request/header': {
      const header = data.header && typeof data.header === 'object' ? data.header : {}
      const config = header.config && typeof header.config === 'object' ? header.config : {}
      const tools = Array.isArray(header.tools) ? header.tools : []
      const toolNames = tools
        .map(tool => (tool && typeof tool.name === 'string' ? tool.name : ''))
        .filter(Boolean)
        .slice(0, LIMITS.toolNames)
      const route = `${config.provider || '?'} / ${config.model || '?'}`
      const effort = config.reasoningEffort
      return appendNode(state, itemNode(event, {
        kind: 'request',
        turn,
        step,
        title: 'Model request',
        status: 'ok',
        preview: clip(effort ? `${route} · ${effort}` : route, LIMITS.modelText),
        detail: {
          reason: typeof data.reason === 'string' ? data.reason : null,
          provider: config.provider || null,
          model: config.model || null,
          reasoningEffort: effort || null,
          maxTokens: config.maxTokens === undefined ? null : config.maxTokens,
          temperature: config.temperature === undefined ? null : config.temperature,
          toolCount: tools.length,
          toolNames,
          adapterDefaults: header.adapterDefaults === undefined ? null : header.adapterDefaults,
        },
      }))
    }

    case 'request/context': {
      const route = `${data.provider || '?'} / ${data.model || '?'}`
      return appendNode(state, itemNode(event, {
        kind: 'model',
        turn,
        step,
        title: 'Route',
        status: 'ok',
        preview: clip(route, LIMITS.modelText),
        detail: {
          provider: data.provider || null,
          model: data.model || null,
          contextWindow: data.contextWindow === undefined ? null : data.contextWindow,
          systemPromptUpdate: data.systemPromptUpdate === undefined ? null : data.systemPromptUpdate,
        },
      }))
    }

    case 'model/selection': {
      const selection = data.selection && typeof data.selection === 'object' ? data.selection : data
      const provider = selection && typeof selection.provider === 'string' ? selection.provider : null
      const model = selection && typeof selection.model === 'string' ? selection.model : null
      const effort = selection && selection.reasoningEffort ? selection.reasoningEffort : null
      return appendNode(state, itemNode(event, {
        kind: 'model',
        turn,
        step,
        title: 'Model selection',
        status: 'ok',
        preview: clip(`${provider || '?'} / ${model || '?'}${effort ? ` · ${effort}` : ''}`, LIMITS.modelText),
        detail: {
          provider,
          model,
          reasoningEffort: effort,
          changedBy: typeof data.changedBy === 'string' ? data.changedBy : null,
        },
      }))
    }

    /* --------------------------------------------------------------- retries */
    case 'llm/retry':
    case 'llm/retry-started': {
      const failure = data.failure && typeof data.failure === 'object' ? data.failure : {}
      const started = type === 'llm/retry-started'
      return appendNode(state, itemNode(event, {
        kind: 'retry',
        turn,
        step,
        title: started ? 'Retry started' : 'Retry scheduled',
        status: started ? 'running' : 'error',
        preview: clip(failure.message || failure.code || (data.mode ? `mode: ${data.mode}` : 'retry'), LIMITS.errorText),
        detail: {
          provider: data.provider || failure.provider || null,
          code: failure.code || null,
          delayMs: data.delayMs === undefined ? null : data.delayMs,
          mode: data.mode || null,
          attempt: data.attempt === undefined ? null : data.attempt,
        },
      }))
    }

    /* ------------------------------------------------------------- compaction */
    default: {
      if (type === 'compaction/start') {
        const node = itemNode(event, {
          kind: 'compaction',
          turn,
          step,
          title: 'Context compaction',
          status: 'running',
          preview: '',
          detail: null,
        })
        return { ...appendNode(state, node), compactionId: node.id }
      }
      if (type === 'compaction/end' && typeof state.compactionId === 'string') {
        const next = patchNode(state, state.compactionId, { endTime: event.time, status: 'ok' })
        return next === state ? state : { ...next, compactionId: null }
      }
      return state
    }
  }
}

/** The `replayGraph` unit registered on `ctx.sessionProjections`. */
export const replayGraphDefinition = {
  key: 'replayGraph',
  stateVersion: 1,
  stateSchema: STATE_SCHEMA,
  init: () => EMPTY_STATE,
  apply,
  wire: {
    viewSchema: STATE_SCHEMA,
    view: state => state,
    summary: false,
  },
}
