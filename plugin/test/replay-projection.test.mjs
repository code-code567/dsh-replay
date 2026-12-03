import { replayGraphDefinition as def } from '../replay-projection.js'

const events = [
  ['turn/start', { turn: 1 }],
  ['step/start', { turn: 1, step: 1 }],
  ['system/message', { turn: 1, step: 1, message: { role: 'system', content: [{ type: 'text', text: 'You are a helpful agent.' }] } }],
  ['user/message', { role: 'user', content: [{ type: 'text', text: '帮我修一个 bug' }], source: { kind: 'user' } }],
  ['request/header', { header: { config: { provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'high' }, tools: [{ name: 'read' }, { name: 'edit' }] }, reason: 'initial' }],
  ['assistant/message', { turn: 1, step: 1, message: { role: 'assistant', content: [{ type: 'reasoning', text: '先看看文件' }, { type: 'text', text: '我来检查一下。' }, { type: 'tool-call', id: 'call_1', name: 'read', arguments: '{"path":"a.ts"}' }] }, stream: [], usage: { inputTokens: 120, outputTokens: 30 } }],
  ['tool/call', { turn: 1, step: 1, callId: 'call_1', name: 'read', arguments: '{"path":"a.ts"}' }],
  ['tool/result', { turn: 1, step: 1, message: { role: 'tool', content: [{ type: 'text', text: 'const a = 1' }], toolCallId: 'call_1' } }],
  ['step/end', { turn: 1, step: 1 }],
  ['step/start', { turn: 1, step: 2 }],
  ['assistant/message', { turn: 1, step: 2, message: { role: 'assistant', content: [{ type: 'text', text: '已找到问题。' }] }, stream: [], usage: { inputTokens: 200, outputTokens: 10 } }],
  ['step/end', { turn: 1, step: 2 }],
  ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
  ['turn/start', { turn: 2 }],
  ['step/start', { turn: 2, step: 1 }],
  ['user/message', { role: 'user', content: [{ type: 'text', text: '再跑一下测试' }], source: { kind: 'user' } }],
  ['model/selection', { provider: 'deepseek', model: 'deepseek-reasoner', reasoningEffort: 'max' }],
  ['llm/retry', { provider: 'deepseek', mode: 'normal', failure: { code: 'RATE_LIMIT', message: 'rate limited' }, delayMs: 500 }],
  ['turn/end', { turn: 2, reason: { kind: 'aborted', reason: { kind: 'user', reason: 'stop' } } }],
  ['compaction/start', {}],
  ['compaction/end', {}],
  ['unknown/event', { x: 1 }],
]

let state = def.init({}, 0)
let seq = 0
const result = def.apply(state, events[0] && (() => { state = def.init({}, 0); return state })())
state = def.init({}, 0)
for (const [type, data] of events) {
  const next = def.apply(state, { type, seq: seq++, time: 1000000 + seq * 1000, data })
  if (next === state && !['unknown/event'].includes(type)) {
    console.log('NO-CHANGE for', type)
  }
  state = next
}
const view = def.wire.view(state)
def.wire.viewSchema.parse(view)
console.log('nodes:', view.nodes.length, 'truncated:', view.truncated, 'compactionId:', view.compactionId)
for (const node of view.nodes) {
  console.log([node.kind.padEnd(11), String(node.turn ?? '-').padStart(2), String(node.seq).padStart(2), (node.status || '').padEnd(7), (node.title || '').slice(0, 18).padEnd(18), (node.preview || '').slice(0, 46)].join(' | '))
}
const turn1 = view.nodes.find(n => n.kind === 'turn' && n.turn === 1)
const step1 = view.nodes.find(n => n.kind === 'step' && n.step === 1)
console.log('turn1 duration:', turn1.endTime - turn1.time, 'status:', turn1.status, 'preview:', turn1.preview)
console.log('step1 duration:', step1.endTime - step1.time)
console.log('state identity for ignored event:', def.apply(state, { type: 'unknown/event', seq: 99, time: 1, data: {} }) === state)
