/**
 * dsh-replay — Host half.
 *
 * Registers:
 * - the `replayGraph` session projection (the trace read model the Replay view draws), and
 * - the `replay-titles` human command, which asks the session's selected model to
 *   label the phases of one turn. The Client invokes it through the shipped
 *   `commands.execute` Remote and receives the titles in `CommandResult.text`.
 *
 * Phase 0 is read-only with respect to the session: no append, no tool run. The
 * title command is an explicit user action and performs one plain model request.
 */

import { replayGraphDefinition } from './replay-projection.js'
import { adoptRun, cancelRun, createRun, diffRun, driftRun, getRun, listRunsFor, recoverInterrupted, revertRun, rewindRun } from './runs.js'

/** Cordis plugin name. */
export const name = 'replay'

/**
 * The projection registry is the plugin's whole purpose. The command registry and
 * the LLM service back the optional "AI titles" action; both are mounted in the
 * shipped profiles, and declaring them makes `ctx.commands` / `ctx.llm` readable.
 */
export const inject = ['sessionProjections', 'commands', 'llm', 'sessionController', 'sessionQuery', 'workingDirectory', 'workspaceRegistry']

/** Slash command used by the Replay view to label phases with the session model. */
export const TITLE_COMMAND = 'replay-titles'

/** Slash command backing the Phase 1 sandboxed runs (JSON payload). */
export const RUN_COMMAND = 'replay-run'

/**
 * Register the projection unit and (when the command registry is mounted) the
 * title command. The command handler resolves `ctx` services at call time so a
 * late-mounted `llm` still works.
 * @param ctx - registrant context.
 */
export async function apply(ctx) {
  await ctx.sessionProjections.register(replayGraphDefinition)
  const commands = ctx.commands || (typeof ctx.get === 'function' ? ctx.get('commands') : undefined)
  if (!commands || typeof commands.register !== 'function') return
  commands.register({
    name: TITLE_COMMAND,
    description: 'Label the phases of one replayed turn with the selected model',
    handler: invocation => generateTitles(ctx, invocation),
  })
  commands.register({
    name: RUN_COMMAND,
    description: 'Phase 1 replay runs: sandboxed fork-continuation, diff, adopt, revert, drift, rewind',
    handler: invocation => executeRunAction(ctx, invocation),
  })
  recoverInterrupted(ctx).catch(() => {})
  // A crashed Host cannot recover while it is down; once the plugin is active,
  // sweep active runs periodically so a still-idle branch is marked done and a
  // run whose branch never started is marked interrupted without waiting for
  // the next plugin reload.
  const timer = setInterval(() => { recoverInterrupted(ctx).catch(() => {}) }, 60_000)
  if (timer && typeof timer.unref === 'function') timer.unref()
  if (typeof ctx.effect === 'function') {
    try {
      ctx.effect(() => () => clearInterval(timer), 'dsh-replay:recovery-timer')
    } catch {
      // the timer is unref'd; cleanup is best-effort on old Cordis contexts
    }
  }
}

/** Locale-specific prompt for the title request. */
const PROMPTS = {
  zh: {
    system: [
      '你是一个对话回放界面的标题助手。用户会给你一次 agent 执行的分段信息（JSON）。',
      '请为每一个分段生成一个简短、面向普通用户的中文标题（不超过 12 个汉字），概括这一段在做什么。',
      '只输出一个 JSON 数组，元素是按顺序排列的字符串，不要输出任何其它内容。',
    ].join(''),
  },
  en: {
    system: [
      'You label phases of one agent turn for a replay UI. The user sends JSON describing the phases.',
      'Write one short, plain-language title per phase (at most 6 words), in the same order.',
      'Reply with a JSON array of strings only. No other text.',
    ].join(''),
  },
}

/** Pull the first JSON array out of a model reply. */
function parseTitles(text) {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start < 0 || end <= start) return undefined
  try {
    const parsed = JSON.parse(text.slice(start, end + 1))
    if (!Array.isArray(parsed)) return undefined
    const titles = parsed.filter(value => typeof value === 'string' && value.trim() !== '').map(value => value.trim())
    return titles.length > 0 ? titles : undefined
  } catch {
    return undefined
  }
}

/** Collect the assistant text deltas of one model stream. */
async function collectText(stream) {
  let text = ''
  let failure
  for await (const chunk of stream) {
    if (chunk.type === 'text-delta') text += chunk.text
    if (chunk.type === 'finish' && chunk.reason && chunk.reason.kind !== 'stop') {
      failure = chunk.reason.failure || chunk.reason
    }
  }
  return { text, failure }
}

/**
 * Command handler: one plain model request that labels the given phases.
 * @param ctx - plugin context (resolves `llm` at call time).
 * @param invocation - command invocation with the current Agent.
 * @returns success with `{titles}` JSON in `text`, or a readable error.
 */
export async function generateTitles(ctx, invocation) {
  let payload
  try {
    payload = JSON.parse(String(invocation.rawInput || '').trim())
  } catch {
    return { kind: 'error', text: 'replay-titles: input is not valid JSON' }
  }
  if (!payload || !Array.isArray(payload.phases) || payload.phases.length === 0) {
    return { kind: 'error', text: 'replay-titles: no phases to label' }
  }
  if (payload.phases.length > 24) {
    return { kind: 'error', text: 'replay-titles: too many phases' }
  }

  const agent = invocation.agent
  const selection = agent && agent.model && typeof agent.model.current === 'function' ? agent.model.current() : undefined
  if (!selection || typeof selection.provider !== 'string' || typeof selection.model !== 'string') {
    return { kind: 'error', text: 'replay-titles: the session has no selected model yet' }
  }
  const llm = ctx.llm || (typeof ctx.get === 'function' ? ctx.get('llm') : undefined)
  if (!llm || typeof llm.stream !== 'function') {
    return { kind: 'error', text: 'replay-titles: the llm service is unavailable' }
  }

  const locale = payload.locale === 'en' ? 'en' : 'zh'
  const prompt = PROMPTS[locale]
  const body = JSON.stringify({ prompt: payload.prompt ?? '', phases: payload.phases })
  try {
    const stream = llm.stream({
      provider: selection.provider,
      model: selection.model,
      reasoningEffort: selection.reasoningEffort,
      system: prompt.system,
      messages: [{ role: 'user', content: [{ type: 'text', text: body }] }],
      maxTokens: 600,
      signal: invocation.signal,
    })
    const { text, failure } = await collectText(stream)
    if (failure && typeof failure === 'object' && failure.message) {
      return { kind: 'error', text: `replay-titles: ${failure.message}` }
    }
    const titles = parseTitles(text)
    if (!titles) return { kind: 'error', text: 'replay-titles: the model returned no JSON title array' }
    return { kind: 'success', text: JSON.stringify({ titles }) }
  } catch (error) {
    const message = error && error.message ? error.message : String(error)
    return { kind: 'error', text: `replay-titles: ${message}` }
  }
}


/**
 * Command handler for `replay-run`. The payload is JSON with an `action` field:
 * create | status | list | diff | adopt | revert | drift | cancel | rewind.
 * @param ctx - plugin context.
 * @param invocation - command invocation; the agent is the source session.
 * @returns JSON payload in `text`, or a readable error.
 */
export async function executeRunAction(ctx, invocation) {
  let payload
  try {
    payload = JSON.parse(String(invocation.rawInput || '').trim())
  } catch {
    return { kind: 'error', text: 'replay-run: input is not valid JSON' }
  }
  const action = payload && payload.action
  try {
    let value
    switch (action) {
      case 'create':
        value = await createRun(ctx, invocation, payload)
        break
      case 'status':
        value = await getRun(ctx, payload)
        break
      case 'list':
        value = await listRunsFor(ctx, invocation)
        break
      case 'diff':
        value = await diffRun(payload)
        break
      case 'adopt':
        value = await adoptRun(ctx, payload)
        break
      case 'revert':
        value = await revertRun(ctx, payload)
        break
      case 'drift':
        value = await driftRun(payload)
        break
      case 'cancel':
        value = await cancelRun(ctx, payload)
        break
      case 'rewind':
        value = await rewindRun(ctx, invocation, payload)
        break
      default:
        return { kind: 'error', text: `replay-run: unknown action ${String(action)}` }
    }
    return { kind: 'success', text: JSON.stringify(value) }
  } catch (error) {
    const message = error && error.message ? error.message : String(error)
    return { kind: 'error', text: `replay-run: ${message}` }
  }
}
