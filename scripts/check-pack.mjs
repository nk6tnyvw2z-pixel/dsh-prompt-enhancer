/**
 * pack gate: the published tarball must contain exactly what `files` promises.
 *
 * Runs `pnpm pack --dry-run --json` in a subprocess so the manifest is parsed by
 * the same tool that would publish it. Kept dependency-free: only pnpm itself is
 * required, which DeepSeek Harness already ships.
 */
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PNPM = process.env.PNPM_EXECUTABLE || 'pnpm'

const result = spawnSync(PNPM, ['pack', '--dry-run', '--json', '--config.ignore-scripts=true'], {
  cwd: ROOT,
  encoding: 'utf8',
  shell: process.platform === 'win32' || undefined,
})

if (result.status !== 0) {
  console.error('pack: pnpm pack --dry-run failed')
  console.error((result.stderr || result.stdout || '').trim())
  process.exit(1)
}

let report
try {
  const parsed = JSON.parse(result.stdout)
  report = Array.isArray(parsed) ? parsed[0] : parsed
} catch {
  console.error('pack: could not parse pnpm --json output')
  console.error(result.stdout.slice(0, 2000))
  process.exit(1)
}

const paths = (report.files ?? []).map((file) => file.path.replaceAll('\\', '/'))
const required = [
  'package.json',
  'index.js',
  'client.js',
  'cordis.patch.yml',
  'icon.svg',
  'README.md',
  'LICENSE',
  'locale/en.json',
  'locale/zh.json',
]
const forbidden = paths.filter((path) => /^(test|scripts)\//.test(path) || path.endsWith('.tgz'))

const missing = required.filter((path) => !paths.includes(path))
const problems = []
if (missing.length > 0) problems.push(`missing from tarball: ${missing.join(', ')}`)
if (forbidden.length > 0) problems.push(`should not ship: ${forbidden.join(', ')}`)
if (paths.length < required.length) problems.push(`only ${paths.length} files packed`)

if (problems.length > 0) {
  for (const problem of problems) console.error(`pack: ${problem}`)
  console.error(`pack failed: ${paths.length} files packed`)
  process.exit(1)
}
console.log(`pack ok: ${report.name}@${report.version} → ${paths.length} files`)
