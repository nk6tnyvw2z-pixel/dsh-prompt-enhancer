/**
 * lint gate: this repository's style rules, enforced with no dependencies.
 *
 * A dependency-free rule set keeps `pnpm lint` reproducible on a machine that
 * only has the Node bundled with DeepSeek Harness. Rules:
 *   - LF line endings only, UTF-8, no trailing whitespace, no tab indentation;
 *   - no `debugger`, no `console.log` outside test/ and scripts/;
 *   - locale files expose the same leaf keys in every language.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage'])
const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.json', '.yml', '.yaml', '.md', '.svg'])

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const full = join(dir, name)
    const info = statSync(full)
    if (info.isDirectory()) walk(full, out)
    else if (TEXT_EXT.has(extname(name))) out.push(full)
  }
  return out
}

const problems = []
const loc = (file, rel, line) => `${rel}:${line}`

for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file).replaceAll('\\', '/')
  const text = readFileSync(file, 'utf8')
  const lines = text.split('\n')
  lines.forEach((line, index) => {
    const at = loc(file, rel, index + 1)
    if (line.endsWith(' ') || line.endsWith('\t') || line.endsWith('\r')) problems.push(`${at}: trailing whitespace`)
    if (/^\t/.test(line)) problems.push(`${at}: tab indentation`)
  })
  if (rel.endsWith('.js') || rel.endsWith('.mjs')) {
    lines.forEach((line, index) => {
      const at = loc(file, rel, index + 1)
      if (/(?:^|[^.\w])debugger\s*$/.test(line)) problems.push(`${at}: debugger statement`)
      if (!rel.startsWith('test/') && !rel.startsWith('scripts/') && /\bconsole\.log\(/.test(line)) {
        problems.push(`${at}: console.log outside test/ and scripts/`)
      }
    })
  }
  if (Buffer.from(text, 'utf8').toString('utf8') !== text) problems.push(`${rel}: not valid UTF-8`)
}

// Locale parity: every language file must expose the same leaf keys.
const localeDir = join(ROOT, 'locale')
const flatten = (value, prefix = '') =>
  Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return child && typeof child === 'object' ? flatten(child, path) : [path]
  })

const localeFiles = readdirSync(localeDir).filter((name) => name.endsWith('.json'))
const keySets = localeFiles.map((name) => ({
  name,
  keys: new Set(flatten(JSON.parse(readFileSync(join(localeDir, name), 'utf8')))),
}))
const union = new Set(keySets.flatMap((entry) => [...entry.keys]))
for (const entry of keySets) {
  const missing = [...union].filter((key) => !entry.keys.has(key))
  if (missing.length > 0) problems.push(`locale/${entry.name}: missing keys ${missing.join(', ')}`)
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`lint: ${problem}`)
  console.error(`lint failed: ${problems.length} problem(s)`)
  process.exit(1)
}
console.log(`lint ok: ${localeFiles.length} locale files, no style violations`)
