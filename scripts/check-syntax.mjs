/**
 * typecheck gate: parse every runtime and test file with the current Node.
 *
 * The plugin ships plain ESM (index.js) and a module-loader bundle (client.js),
 * so the compiler's whole job is "does this parse, and did a public entry point
 * disappear". `spawnSync(..., { stdio: 'inherit' })` keeps the files from running.
 */
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const SOURCES = [
  'index.js',
  'client.js',
  'scripts/build.mjs',
  'scripts/check-style.mjs',
  'scripts/check-syntax.mjs',
  'scripts/check-pack.mjs',
  'scripts/gates.mjs',
  'test/load-host.mjs',
  'test/test-enhance-input.mjs',
  'test/test-enhance-host.mjs',
  'test/test-enhancer-client.mjs',
]

let failed = 0
for (const source of SOURCES) {
  const file = join(ROOT, source)
  const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' })
  if (result.status !== 0) {
    failed += 1
    console.error(`typecheck: ${source} does not parse`)
  }
}

const HOST_SURFACE = [
  'export const inject',
  'export function apply',
  'export async function enhance',
  'export function collector',
  'function requestStream(',
]
const host = readFileSync(join(ROOT, 'index.js'), 'utf8')
for (const symbol of HOST_SURFACE) {
  if (!host.includes(symbol)) {
    failed += 1
    console.error(`typecheck: index.js lost "${symbol}"`)
  }
}

// client.js is a module-loader registration, not an ES module: its surface is
// `window.__ModuleLoader__.load({ id, factory })` plus the cordis inject list.
const CLIENT_SURFACE = ['window.__ModuleLoader__.load(', "inject: ['slots', 'remote', 'remote:commands', 'locale']", 'apply(', 'mount(']
const client = readFileSync(join(ROOT, 'client.js'), 'utf8')
for (const symbol of CLIENT_SURFACE) {
  if (!client.includes(symbol)) {
    failed += 1
    console.error(`typecheck: client.js lost "${symbol}"`)
  }
}

if (failed > 0) {
  console.error(`typecheck failed: ${failed} problem(s)`)
  process.exit(1)
}
console.log(`typecheck ok: ${SOURCES.length} files parse; host ${HOST_SURFACE.length} and client ${CLIENT_SURFACE.length} entry symbols present`)
