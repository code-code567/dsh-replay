import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { __testing } from '../runs.js'

const execFileAsync = promisify(execFile)
const { createSandbox, hashTree, copyTree, diffTrees, safeRel, textOfContent, isIgnored } = __testing

let pass = 0
function ok(condition, label) {
  if (!condition) throw new Error(`FAILED: ${label}`)
  pass += 1
  console.log(`ok ${pass} - ${label}`)
}

async function makeRepo(root) {
  await mkdir(root, { recursive: true })
  await execFileAsync('git', ['-C', root, 'init', '-q'])
  await execFileAsync('git', ['-C', root, 'config', 'user.email', 'test@example.com'])
  await execFileAsync('git', ['-C', root, 'config', 'user.name', 'Test'])
  await writeFile(path.join(root, 'tracked.txt'), 'one\n')
  await writeFile(path.join(root, 'delete-me.txt'), 'bye\n')
  await execFileAsync('git', ['-C', root, 'add', '.'])
  await execFileAsync('git', ['-C', root, 'commit', '-q', '-m', 'init'])
}

const base = await mkdtemp(path.join(tmpdir(), 'dshr-runs-'))
try {
  // 1. git sandbox carries committed + uncommitted + untracked content
  const repo = path.join(base, 'repo')
  await makeRepo(repo)
  await writeFile(path.join(repo, 'tracked.txt'), 'one\ntwo\n')
  await writeFile(path.join(repo, 'delete-me.txt'), '', { flag: 'w' })
  await rm(path.join(repo, 'delete-me.txt'))
  await writeFile(path.join(repo, 'untracked.txt'), 'fresh\n')
  const sandbox = path.join(base, 'sandbox-git')
  const mode = await createSandbox(repo, sandbox)
  ok(mode.mode === 'worktree', 'git repo uses worktree sandbox')
  ok((await readFile(path.join(sandbox, 'tracked.txt'), 'utf8')).includes('two'), 'uncommitted edit is applied to the sandbox')
  ok(existsSync(path.join(sandbox, 'untracked.txt')), 'untracked file is copied to the sandbox')
  ok(!existsSync(path.join(sandbox, 'delete-me.txt')), 'deleted file is removed from the sandbox')

  // 2. non-git fallback copies the tree but skips ignored directories
  const plain = path.join(base, 'plain')
  await mkdir(path.join(plain, 'node_modules', 'pkg'), { recursive: true })
  await mkdir(path.join(plain, 'src'), { recursive: true })
  await writeFile(path.join(plain, 'src', 'a.js'), 'export const a = 1\n')
  await writeFile(path.join(plain, 'node_modules', 'pkg', 'index.js'), 'ignored\n')
  await writeFile(path.join(plain, '.DS_Store'), 'ignored\n')
  const copy = path.join(base, 'sandbox-copy')
  const fallback = await createSandbox(plain, copy)
  ok(fallback.mode === 'copy', 'non-git repo falls back to directory copy')
  ok((await readFile(path.join(copy, 'src', 'a.js'), 'utf8')).includes('a = 1'), 'copy keeps regular files')
  ok(!existsSync(path.join(copy, 'node_modules')), 'copy skips node_modules')
  ok(!existsSync(path.join(copy, '.DS_Store')), 'copy skips .DS_Store')

  // 3. diff classifies added / modified / deleted
  const left = path.join(base, 'left')
  const right = path.join(base, 'right')
  await mkdir(left, { recursive: true })
  await mkdir(right, { recursive: true })
  await writeFile(path.join(left, 'same.txt'), 'same\n')
  await writeFile(path.join(right, 'same.txt'), 'same\n')
  await writeFile(path.join(left, 'mod.txt'), 'new\n')
  await writeFile(path.join(right, 'mod.txt'), 'old\n')
  await writeFile(path.join(left, 'added.txt'), 'brand new\n')
  await writeFile(path.join(right, 'deleted.txt'), 'old\n')
  const diff = await diffTrees(left, right)
  const byPath = new Map(diff.map(entry => [entry.path, entry.kind]))
  ok(byPath.get('added.txt') === 'added', 'diff detects added file')
  ok(byPath.get('mod.txt') === 'modified', 'diff detects modified file')
  ok(byPath.get('deleted.txt') === 'deleted', 'diff detects deleted file')
  ok(byPath.get('same.txt') === undefined, 'diff omits identical files')

  // 4. hashTree is stable and content based
  const hashA = await hashTree(left)
  const hashB = await hashTree(left)
  ok(hashA.get('mod.txt') === hashB.get('mod.txt'), 'hashTree is deterministic')
  await writeFile(path.join(left, 'mod.txt'), 'changed again\n')
  const hashC = await hashTree(left)
  ok(hashC.get('mod.txt') !== hashA.get('mod.txt'), 'hashTree changes with content')

  // 5. copyTree round-trips a tree
  const copied = path.join(base, 'copied')
  await copyTree(left, copied)
  ok((await readFile(path.join(copied, 'mod.txt'), 'utf8')) === 'changed again\n', 'copyTree copies file content')

  // 6. safety helpers
  ok(safeRel('a/b.txt') === path.normalize('a/b.txt'), 'safeRel keeps a relative path')
  let rejected = false
  try { safeRel('../escape.txt') } catch { rejected = true }
  ok(rejected, 'safeRel rejects path traversal')
  ok(isIgnored('node_modules/x.js') && isIgnored('.git/config') && !isIgnored('src/a.js'), 'ignored segments respected')
  ok(textOfContent([{ type: 'text', text: 'a' }, { type: 'tool-call' }, { type: 'text', text: 'b' }]) === 'a\nb', 'textOfContent joins text blocks')
} finally {
  await rm(base, { recursive: true, force: true })
}

console.log(`\nRUNS_OK (${pass} assertions)`)
