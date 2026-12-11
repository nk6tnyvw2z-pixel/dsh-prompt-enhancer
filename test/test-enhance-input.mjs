// Round-trips tricky drafts through the REAL decoder in index.js and checks the
// settings/effort helpers that the enhance call depends on.
import { loadHost, encodeForCommand, check, summary } from './load-host.mjs'

const host = await loadHost()
let failed = 0
const expect = (ok, label, detail) => {
  try { check(ok, label, detail) } catch (error) { failed += 1; console.log('FAIL  ' + error.message) }
}

// ---- command-line transport -------------------------------------------------
const cases = [
  ['plain', '帮我写个登录页面'],
  ['bullets', '- 登录页\n- 注册页\n- 忘记密码'],
  ['blank line', '第一段\n\n第二段'],
  ['quotes', '他说"很好"，还有\'单引号\''],
  ['backslashes', '路径 D:\\DSH\\a 和正则 /\\r?\\n/g'],
  ['leading slash', '/help 是什么意思'],
  ['emoji', '做个 🎉 庆祝页 😀'],
  ['trailing/leading spaces', '   两边有空格   '],
]
for (const [name, text] of cases) {
  const rawInput = encodeForCommand(text)
  expect(host.decodeInput(rawInput) === text, 'transport: ' + name)
}

// A malformed payload must fall back to the literal line, never to mojibake.
expect(host.decodeInput('b64:!!!!') === 'b64:!!!!', 'transport: junk payload falls back')
expect(host.decodeInput('b64:abc') === 'b64:abc', 'transport: bad padding falls back')
expect(host.decodeInput('  直接写字  ') === '直接写字', 'transport: plain line is trimmed')
expect(host.decodeInput(undefined) === '', 'transport: undefined input is empty')

// ---- output budget ----------------------------------------------------------
expect(host.estimateMaxTokens('') === 768, 'budget: floor is 768')
expect(host.estimateMaxTokens('一二三四五') === 768, 'budget: short ask keeps the floor')
expect(host.estimateMaxTokens('x'.repeat(1000)) === 2000, 'budget: scales with input')
expect(host.estimateMaxTokens('x'.repeat(9000)) === 4096, 'budget: ceiling is 4096')

// ---- settings ---------------------------------------------------------------
const defaults = host.normalizeSettings({})
expect(defaults.reasoningEffort === 'off', 'settings: default effort is off')
expect(defaults.timeoutMs === 60000, 'settings: default timeout 60s')
expect(defaults.maxOutputTokens === 0, 'settings: default output budget is auto')
expect(defaults.prompt === '', 'settings: default prompt means "use built-in"')

const clamped = host.normalizeSettings({
  prompt: 'x'.repeat(30000),
  reasoningEffort: 'turbo',
  timeoutMs: 1,
  maxOutputTokens: 99999,
})
expect(clamped.prompt.length === 20000, 'settings: prompt is capped')
expect(clamped.reasoningEffort === 'off', 'settings: unknown effort falls back')
expect(clamped.timeoutMs === 5000, 'settings: timeout floor 5s')
expect(clamped.maxOutputTokens === 16384, 'settings: output ceiling 16384')

const junk = host.normalizeSettings({ prompt: 42, reasoningEffort: null, timeoutMs: 'abc', maxOutputTokens: NaN })
expect(junk.prompt === '' && junk.timeoutMs === 60000 && junk.maxOutputTokens === 0, 'settings: junk falls back')

expect(host.normalizeSettings({ reasoningEffort: 'high' }).reasoningEffort === 'high', 'settings: high survives')
expect(host.normalizeSettings({ timeoutMs: 120000 }).timeoutMs === 120000, 'settings: custom timeout survives')

// ---- prompt -----------------------------------------------------------------
expect(host.systemPrompt({ prompt: '' }) === host.BUILTIN_PROMPT, 'prompt: empty means built-in')
expect(host.systemPrompt({ prompt: '   ' }) === host.BUILTIN_PROMPT, 'prompt: whitespace means built-in')
expect(host.systemPrompt({ prompt: '我的提示词' }) === '我的提示词', 'prompt: custom prompt wins')

// ---- effort capability check ------------------------------------------------
const withEfforts = { reasoning: { efforts: [{ id: 'low' }, { id: 'off' }] } }
expect(host.supportsEffort(withEfforts, 'off') === true, 'effort: advertised level is accepted')
expect(host.supportsEffort(withEfforts, 'high') === false, 'effort: unadvertised level is refused')
expect(host.supportsEffort({}, 'off') === false, 'effort: model without reasoning is refused')
expect(host.supportsEffort(withEfforts, '') === false, 'effort: empty effort is never sent')

summary(failed)
