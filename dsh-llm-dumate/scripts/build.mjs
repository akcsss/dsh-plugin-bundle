#!/usr/bin/env node
// Link host peer packages from the DeepSeek Harness checkout, compile src/*.ts
// to lib/*.js, and compose the browser bundle into lib/client.js.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const checkOnly = process.argv.includes('--check')

const isCheckout = (dir) => existsSync(join(dir, 'packages', 'llm', 'llm', 'package.json'))

function inferCheckout() {
  if (process.env.DSH_CHECKOUT) {
    const env = resolve(process.env.DSH_CHECKOUT)
    if (isCheckout(env)) return env
  }
  for (const base of [resolve(root, '..'), resolve(root, '..', '..')]) {
    if (isCheckout(base)) return base
  }
  try {
    const profiles = join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'profiles')
    for (const name of readdirSync(profiles)) {
      const manifest = join(profiles, name, 'package.json')
      if (!existsSync(manifest)) continue
      const dependencies = JSON.parse(readFileSync(manifest, 'utf8')).dependencies ?? {}
      for (const spec of Object.values(dependencies)) {
        const found = /^link:(.*)\/plugins\/dsh-llm-trae$/.exec(String(spec))
        if (found === null) continue
        const checkout = resolve(found[1])
        if (isCheckout(checkout)) return checkout
      }
    }
  } catch { /* profiles are optional */ }
  return undefined
}

const repo = inferCheckout()
if (repo !== undefined && !checkOnly) {
  const links = {
    '@deepseek-ai/dsh-llm': 'packages/llm/llm',
    '@deepseek-ai/dsh-typert-protocol': 'packages/typert/protocol',
    '@deepseek-ai/schemastery': 'vendor/schemastery',
    '@deepseek-ai/cordis': 'vendor/cordis',
    '@types': 'node_modules/@types',
  }
  for (const [name, target] of Object.entries(links)) {
    const absolute = join(repo, target)
    if (!existsSync(join(absolute, 'package.json')) && !existsSync(join(absolute, 'node', 'package.json'))) continue
    const link = join(root, 'node_modules', name)
    mkdirSync(dirname(link), { recursive: true })
    const wanted = relative(dirname(link), absolute)
    if (isLink(link)) {
      if (readlinkSync(link) === wanted) continue
      rmSync(link, { force: true })
    } else if (existsSync(link)) {
      continue
    }
    symlinkSync(wanted, link, 'dir')
  }
}

const tscCandidates = [
  join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
  repo !== undefined ? join(repo, 'node_modules', 'typescript', 'bin', 'tsc') : undefined,
  join(root, '..', 'node_modules', 'typescript', 'bin', 'tsc'),
  join(root, '..', '..', 'node_modules', 'typescript', 'bin', 'tsc'),
].filter(Boolean)
const tscBin = tscCandidates.find(p => existsSync(p))
if (!tscBin) {
  console.error('typescript compiler not found; install devDependencies or set DSH_CHECKOUT')
  process.exit(1)
}

if (checkOnly) {
  const res = spawnSync(process.execPath, [tscBin, '-p', join(root, 'tsconfig.json'), '--noEmit'], { stdio: 'inherit' })
  process.exit(res.status ?? 1)
}

rmSync(join(root, 'lib'), { recursive: true, force: true })
const tsc = spawnSync(process.execPath, [tscBin, '-p', join(root, 'tsconfig.json')], { stdio: 'inherit' })
if (tsc.status !== 0) process.exit(tsc.status ?? 1)

function composeClientBundle() {
  const clientSrc = readFileSync(join(root, 'src', 'client.js'), 'utf8')
  return `;(() => {\n${clientSrc}\n})();\n`
}

const clientTarget = join(root, 'lib', 'client.js')
writeFileSync(clientTarget, composeClientBundle())
console.log('dsh-llm-dumate: built lib/')
if (readFileSync(clientTarget, 'utf8') !== composeClientBundle()) {
  console.error(`gate: ${relative(root, clientTarget)} does not match the build composition rule`)
  process.exit(1)
}
console.log('gate: ok')

function isLink(path) {
  try { return lstatSync(path).isSymbolicLink() } catch { return false }
}
