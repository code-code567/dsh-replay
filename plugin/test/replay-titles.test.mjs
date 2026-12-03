import { generateTitles } from '../index.js'

function fakeCtx(reply) {
  return {
    get(name) {
      if (name !== 'llm') return undefined
      return {
        async *stream() {
          for (const piece of reply) yield { type: 'text-delta', index: 0, text: piece }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
}
const invocation = {
  rawInput: JSON.stringify({ locale: 'zh', prompt: '修复 bug', phases: [{ steps: 3 }, { steps: 2 }] }),
  agent: { model: { current: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) } },
  signal: undefined,
}
const ok = await generateTitles(fakeCtx(['这是', '["修复问题", "验证结果"]']), invocation)
console.log('success case:', ok.kind, ok.text)
if (ok.kind !== 'success') process.exit(1)
const titles = JSON.parse(ok.text).titles
if (titles.length !== 2) throw new Error('expected 2 titles')

const bad = await generateTitles(fakeCtx(['no json here']), invocation)
console.log('failure case:', bad.kind, bad.text)
if (bad.kind !== 'error') process.exit(1)

const noModel = await generateTitles(fakeCtx(['[]']), { rawInput: '{}', agent: { model: { current: () => undefined } } })
console.log('no model case:', noModel.kind)
if (noModel.kind !== 'error') process.exit(1)
console.log('TITLES_OK')
