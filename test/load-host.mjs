// Loads the REAL host module (index.js) into a sandbox and hands back its
// exported helpers, so every test exercises the shipped file instead of a copy.
//
// index.js is an ES module for the DSH loader but is also pure Node (it only
// imports node: builtins), so evaluating its body with real `fs`/`os`/`path`
// is enough to call into it.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export const SOURCE_PATH = fileURLToPath(new URL('../index.js', import.meta.url))

const EXPORTS = [
  'BUILTIN_PROMPT', 'EFFORTS', 'STRENGTHS', 'DEFAULTS', 'normalizeSettings', 'settingsFile',
  'readSettings', 'saveSettings', 'systemPrompt', 'decodeInput',
  'parseJobInput', 'protectText', 'restoreProtected', 'readJob',
  'estimateMaxTokens', 'supportsEffort', 'cancelInflight', 'resolveRoute',
  'collector', 'enhance', 'registerSettingsApi', 'apply', 'inject',
]

export async function loadHost() {
  const source = await readFile(SOURCE_PATH, 'utf8')
  const body = source
    .replace(/^import\s.*$/gm, '')
    .replace(/^export\s+/gm, '')
  const factory = new Function(
    'fs', 'os', 'path',
    body + '\nreturn { ' + EXPORTS.join(', ') + ' }'
  )
  return factory(fs, os, path)
}

/** Encode exactly like the Client does before calling the command. */
export function encodeForCommand(text) {
  return 'b64:' + Buffer.from(text, 'utf8').toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function check(ok, label, detail) {
  if (!ok) throw new Error(label + (detail ? ' — ' + detail : ''))
  console.log('PASS  ' + label)
}

export function summary(failed) {
  if (failed) {
    console.log(`\n${failed} check(s) FAILED`)
    process.exitCode = 1
  } else {
    console.log('\nall checks passed')
  }
}
