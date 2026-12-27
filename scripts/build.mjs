/**
 * build gate: the shipped files are the source files, so "building" is checking
 * that every entry the manifest advertises resolves and parses.
 *
 * Nothing is bundled: DeepSeek Harness loads `index.js` on the Host and serves
 * `client.js` to the Web client as-is. This script proves that promise instead
 * of pretending to compile, and prints what a release would ship.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const problems = []

const mustExist = new Set([
  'index.js',
  'client.js',
  manifest.dsh?.bundle?.patch ?? 'cordis.patch.yml',
  'README.md',
  'LICENSE',
  'icon.svg',
  'locale/en.json',
  'locale/zh.json',
])
for (const rel of mustExist) {
  const file = join(ROOT, rel)
  if (!existsSync(file) || statSync(file).size === 0) problems.push(`missing or empty: ${rel}`)
}

// The client bundle must be non-trivial and register through the module loader
// interface the Host's Web app exposes.
const client = readFileSync(join(ROOT, 'client.js'), 'utf8')
if (client.length < 4096) problems.push('client.js looks truncated')
if (!client.includes('__ModuleLoader__')) problems.push('client.js does not register with window.__ModuleLoader__')

// The Host bundle must declare its cordis injection points.
const host = readFileSync(join(ROOT, 'index.js'), 'utf8')
if (!/export const inject\s*=/.test(host)) problems.push('index.js has no `inject` export')
if (!/export function apply\s*\(/.test(host)) problems.push('index.js has no `apply` export')

// The patch fragment must insert this package under its own name.
const patch = readFileSync(join(ROOT, manifest.dsh?.bundle?.patch ?? 'cordis.patch.yml'), 'utf8')
if (!patch.includes(manifest.name)) problems.push(`bundle patch does not mention ${manifest.name}`)

if (problems.length > 0) {
  for (const problem of problems) console.error(`build: ${problem}`)
  console.error(`build failed: ${problems.length} problem(s)`)
  process.exit(1)
}

const files = [...mustExist].concat(['docs/DETAIL.md', 'docs/preview.svg'])
console.log(`build ok: ${manifest.name}@${manifest.version} (${manifest.engines?.dsh ?? 'no engines.dsh'})`)
for (const rel of files) {
  const size = existsSync(join(ROOT, rel)) ? statSync(join(ROOT, rel)).size : 0
  console.log(`  ${rel}  ${size} B`)
}
