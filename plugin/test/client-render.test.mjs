import { readFileSync } from 'node:fs'

// ---- minimal React renderer to execute the component tree and surface errors ----
const NOOP = () => {}
function makeReact() {
  const hooks = { list: [], index: 0 }
  const reset = () => { hooks.index = 0 }
  const next = () => hooks.index++
  const React = {
    createElement(type, props, ...children) {
      const flat = []
      for (const child of children) {
        if (Array.isArray(child)) flat.push(...child)
        else flat.push(child)
      }
      return { $$el: true, type, props: props || {}, children: flat }
    },
    useState(initial) { const i = next(); if (hooks.list[i] === undefined) hooks.list[i] = typeof initial === 'function' ? initial() : initial; return [hooks.list[i], NOOP] },
    useRef(initial) { const i = next(); if (!hooks.list[i]) hooks.list[i] = { current: initial }; return hooks.list[i] },
    useMemo(fn) { next(); return fn() },
    useCallback(fn) { next(); return fn },
    useEffect() { next(); return undefined },
    useLayoutEffect() { next(); return undefined },
  }
  const render = (element, depth = 0) => {
    if (element === null || element === undefined || element === false) return
    if (typeof element === 'string' || typeof element === 'number') return
    if (Array.isArray(element)) { for (const child of element) render(child, depth); return }
    if (!element.$$el) return
    const { type, props, children } = element
    if (typeof type === 'function') {
      const saved = hooks.index
      hooks.index = 0
      try {
        const out = type({ ...props, children: children.length <= 1 ? children[0] : children })
        hooks.index = saved
        render(out, depth + 1)
      } catch (error) {
        console.error('RENDER THROW in component:', type.name || type)
        throw error
      }
      return
    }
    for (const child of children) render(child, depth + 1)
  }
  return { React, render, hooks, reset }
}

// ---- load the plugin client bundle through a fake module loader ----
let factory = null
globalThis.window = {
  __ModuleLoader__: { load(entry) { factory = entry.factory } },
  addEventListener: NOOP,
  innerHeight: 900,
}
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
// The bundle assigns to window.__ModuleLoader__.load(...); evaluate it in this scope.
new Function('window', source)(globalThis.window)
if (!factory) throw new Error('bundle did not register a factory')

const { React, render } = makeReact()
const api = factory(name => {
  if (name === 'react') return React
  throw new Error('unexpected require: ' + name)
})
if (typeof api.apply !== 'function') throw new Error('no apply')

let captured = null
const ctx = {
  effect: fn => { fn(); return NOOP },
  locale: {
    register: () => NOOP,
    bind: () => (key) => key,
  },
  slots: {
    inject: (key, callback) => { callback(); return NOOP },
    register: (options, component) => { captured = { options, component }; return NOOP },
  },
}
api.apply(ctx)
if (!captured) throw new Error('no slot registration')

// The stage starts a pan on pointerdown. In-stage controls must opt out, or
// their trailing click is swallowed (the "从这里续跑" button looked dead).
const testing = api.__testing
if (!testing || typeof testing.shouldIgnorePan !== 'function') throw new Error('missing pan-ignore test surface')
if (!testing.PAN_IGNORE_SELECTOR.includes('.dshr-continue-float')) throw new Error('continue button missing from pan-ignore selector')
const continueButton = { closest: selector => selector.includes('.dshr-continue-float') ? continueButton : null }
if (!testing.shouldIgnorePan(continueButton)) throw new Error('continue button must not start a pan')
if (testing.shouldIgnorePan({ closest: () => null })) throw new Error('plain canvas target should still pan')
console.log('PAN_IGNORE_OK')

// ---- synthetic replayGraph projection value ----
function makeNodes(rounds) {
  const nodes = [{ id: 't1', kind: 'turn', turn: 1, step: null, seq: 0, time: 1000, endTime: 9000, title: 'Turn 1', status: 'ok', preview: '帮我修一个 bug', detail: null }]
  nodes.push({ id: 'e1', kind: 'user', turn: 1, step: null, seq: 1, time: 1000, title: 'User', status: 'ok', preview: '帮我修一个 bug', detail: { source: 'user', blocks: ['text'] } })
  let seq = 2
  for (let index = 0; index < rounds; index += 1) {
    nodes.push({ id: `e${seq}`, kind: 'assistant', turn: 1, step: index + 1, seq: seq++, time: 1100 + index * 100, endTime: 1180 + index * 100, title: 'Assistant', status: 'ok', preview: `第 ${index + 1} 轮说明文字，检查一下当前实现。`, detail: { reasoning: '思考中…', usage: { inputTokens: 100, outputTokens: 20 }, blocks: ['text', 'tool-call'] } })
    nodes.push({ id: `e${seq}`, kind: 'tool-call', turn: 1, step: index + 1, seq: seq++, time: 1185 + index * 100, title: index % 2 === 0 ? 'bash' : 'read', status: 'ok', preview: '{"command":"ls"}', detail: { callId: `c${index}`, args: index % 2 === 0 ? { command: 'ls -la /tmp' } : { file_path: '/tmp/a.ts' } } })
    nodes.push({ id: `e${seq}`, kind: 'tool-result', turn: 1, step: index + 1, seq: seq++, time: 1190 + index * 100, endTime: 1190 + index * 100, title: 'Tool result', status: index === 3 ? 'error' : 'ok', preview: index === 3 ? 'Error: not found' : 'ok', detail: { callId: `c${index}`, isError: index === 3, text: 'result', error: index === 3 ? { name: 'ENOENT', code: 'ENOENT', reason: 'not found' } : null } })
  }
  return nodes
}

const component = captured.component
const t = key => key
for (const count of [1, 6, 9, 20]) {
  const graph = { nodes: makeNodes(count), openTurn: 1, openStep: count, compactionId: null, truncated: false }
  const props = { t, sessionId: 's1', useProjection: (key) => key === 'replayGraph' ? graph : undefined }
  try {
    render(React.createElement(component, props))
    console.log(`render OK for ${count} rounds`)
  } catch (error) {
    console.error(`render FAILED for ${count} rounds:`, error && error.stack ? error.stack.split('\n').slice(0, 8).join('\n') : error)
    process.exitCode = 1
    break
  }
}
