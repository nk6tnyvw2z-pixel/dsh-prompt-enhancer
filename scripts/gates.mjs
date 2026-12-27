/**
 * gates: run every release gate in order and report one exit code.
 *
 * typecheck → lint → test → build → pack. Each step runs as its own process so a
 * failure stops the chain with the failing step named, and the summary printed at
 * the end is what a release log should quote.
 */
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// Steps are plain Node scripts: launching them with the running interpreter
// keeps the gate independent of PATH and of pnpm's own bin shims.
const STEPS = ['typecheck', 'lint', 'test', 'build', 'pack']
const SCRIPTS = {
  typecheck: 'scripts/check-syntax.mjs',
  lint: 'scripts/check-style.mjs',
  test: 'test/test-enhance-input.mjs test/test-enhance-host.mjs test/test-enhancer-client.mjs',
  build: 'scripts/build.mjs',
  pack: 'scripts/check-pack.mjs',
}

const results = []
for (const step of STEPS) {
  const started = Date.now()
  console.log(`\n=== gate: ${step} ===`)
  const files = SCRIPTS[step].split(' ')
  let status = 0
  for (const file of files) {
    const result = spawnSync(process.execPath, [join(ROOT, file)], { cwd: ROOT, stdio: 'inherit' })
    if (result.status !== 0) {
      status = result.status ?? 1
      break
    }
  }
  const ms = Date.now() - started
  results.push({ step, code: status, ms })
  if (status !== 0) {
    console.error(`\ngate ${step} failed with exit code ${status}`)
    break
  }
}

console.log('\n=== gate summary ===')
for (const { step, code, ms } of results) {
  console.log(`${code === 0 ? 'PASS' : 'FAIL'}  ${step.padEnd(10)} ${ms} ms`)
}
const skipped = STEPS.slice(results.length)
if (skipped.length > 0) console.log(`SKIP  ${skipped.join(', ')}`)

const failed = results.some((entry) => entry.code !== 0)
process.exit(failed || skipped.length > 0 ? 1 : 0)
