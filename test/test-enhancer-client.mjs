// Renders the REAL client component against a tiny React shim.
//
// A render-time crash inside a slot is swallowed by DSH (the button just
// disappears), so the render path and the click flows are worth exercising
// outside the app.
import { readFile } from 'node:fs/promises'

globalThis.window = globalThis
// window mirrors the global object here, so the UI shim below would overwrite
// the timer the harness itself needs; keep a private handle to the real one.
const realSetTimeout = globalThis.setTimeout.bind(globalThis)

// ---- minimal React shim -----------------------------------------------------
const createElement = (type, props, ...children) =>
  ({ type, props: Object.assign({}, props, { children: children.flat() }) })

// Each function component gets its own hook store, the way React keys state by
// component instance: the row and the settings dialog must not share slots.
const stores = new Map()
let current = null
let hookIndex = 0
let mounted = null
let queued = false

function storeOf(type) {
  if (!stores.has(type)) stores.set(type, { hooks: [], effects: [] })
  return stores.get(type)
}

function useState(initial) {
  const hooks = current.hooks
  const i = hookIndex++
  if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial
  return [hooks[i], (next) => {
    hooks[i] = typeof next === 'function' ? next(hooks[i]) : next
    schedule()
  }]
}

function useRef(value) {
  const hooks = current.hooks
  const i = hookIndex++
  if (!(i in hooks)) hooks[i] = { current: value }
  return hooks[i]
}

function useEffect(fn) {
  const i = hookIndex++
  const effects = current.effects
  if (!effects[i]) {
    effects[i] = true
    fn()
  }
}

function useSyncExternalStore(subscribe, getSnapshot) {
  const hooks = current.hooks
  const i = hookIndex++
  let hook = hooks[i]
  if (!hook) {
    hook = hooks[i] = { subscribed: false }
  }
  if (!hook.subscribed) {
    hook.subscribed = true
    hook.unsubscribe = subscribe(function () { schedule() })
  }
  hook.snapshot = getSnapshot()
  return hook.snapshot
}

const React = { createElement, useState, useRef, useEffect, useSyncExternalStore }
const requireShim = (name) => {
  if (name === 'react') return React
  if (name === 'react-dom') return { createPortal: undefined }
  throw new Error('unexpected require: ' + name)
}

function schedule() {
  if (queued) return
  queued = true
  queueMicrotask(() => { queued = false; render() })
}

function expand(node) {
  if (!node || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map(expand)
  if (typeof node.type === 'function') {
    const previous = current
    current = storeOf(node.type)
    hookIndex = 0
    let out
    try {
      out = node.type(node.props)
    } finally {
      current = previous
    }
    return expand(out)
  }
  const kids = node.props && node.props.children ? node.props.children.flat() : []
  return { type: node.type, props: Object.assign({}, node.props, { children: kids.map(expand) }) }
}

function render() {
  if (!mounted) return null
  return expand(createElement(mounted.component, mounted.props))
}

// ---- tree helpers -----------------------------------------------------------
function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  const own = node.props && (node.type === 'textarea' || node.type === 'input')
    ? String(node.props.value === undefined || node.props.value === null ? '' : node.props.value)
    : ''
  return own + (node.props.children || []).map(textOf).join('')
}

function walk(node, visit) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit)); return }
  visit(node)
  const kids = node.props && node.props.children
  if (kids) walk(Array.isArray(kids) ? kids : [kids], visit)
}

function nodes(tree, type) {
  const found = []
  walk(tree, (node) => { if (node.type === type) found.push({ node, text: textOf(node) }) })
  return found
}

const flush = async () => {
  await new Promise((resolve) => realSetTimeout(resolve, 0))
  await new Promise((resolve) => realSetTimeout(resolve, 0))
}

function makeLocale(initial) {
  const dictionaries = new Map()
  const listeners = new Set()
  let active = initial
  let revision = 0
  return {
    register(ns, dicts) {
      dictionaries.set(ns, dicts)
      revision += 1
      return function () {}
    },
    bind(ns) {
      return function (key) {
        const dicts = dictionaries.get(ns)
        if (dicts) {
          const table = dicts[active] || dicts.en || dicts.zh
          if (table && typeof table[key] === 'string') return table[key]
        }
        return key
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return function () { listeners.delete(listener) }
    },
    getSnapshot() {
      return { active: active, locales: [], revision: revision }
    },
    setActive(next) {
      if (active === next) return
      active = next
      revision += 1
      for (const listener of Array.from(listeners)) listener()
    },
  }
}

// The Client sends URL-safe, unpadded base64; turn a command line back into
// the draft it carried.
function payloadOf(line) {
  const body = line.replace(/^\/enhance (?:job:[A-Za-z0-9_-]+ )?b64:/, '')
  const standard = body.replace(/-/g, '+').replace(/_/g, '/')
  const padded = standard + '='.repeat((4 - (standard.length % 4)) % 4)
  return Buffer.from(padded, 'base64').toString('utf8')
}

let failures = 0
async function scenario(name, fn) {
  try {
    await fn()
  } catch (error) {
    failures += 1
    console.log(`FAIL  ${name}: ${error.message}`)
  }
}

// ---- harness ---------------------------------------------------------------
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

const SETTINGS_PAYLOAD = {
  ok: true,
  settings: { prompt: '自定义提示词', reasoningEffort: 'low', strength: 'detailed', timeoutMs: 90000, maxOutputTokens: 1024 },
  builtinPrompt: '内置提示词原文',
  efforts: ['', 'off', 'low', 'medium', 'high'],
  strengths: ['auto', 'concise', 'standard', 'detailed'],
  defaults: { prompt: '', reasoningEffort: 'off', strength: 'auto', timeoutMs: 60000, maxOutputTokens: 0 },
}

async function mount(options = {}) {
  stores.clear()
  current = null
  hookIndex = 0
  queued = false
  mounted = null

  const fetches = []
  globalThis.fetch = async (url, init) => {
    fetches.push({ url, init })
    const payload = options.onFetch ? options.onFetch(url, init) : SETTINGS_PAYLOAD
    return { ok: true, status: 200, json: async () => payload }
  }
  // Long UI timers are shimmed away: the tests assert the immediate state, and
  // a 9-second conflict notice must not keep the process alive.
  globalThis.window.setTimeout = (fn, ms) => (ms && ms <= 50 ? realSetTimeout(fn, ms) : 0)
  globalThis.window.clearTimeout = () => {}
  // Collect window listeners so the keyboard shortcut can be exercised without
  // a DOM. SettingsDialog and the enhancer both subscribe to keydown.
  const listeners = new Map()
  globalThis.window.addEventListener = (type, fn) => {
    const list = listeners.get(type) || []
    list.push(fn)
    listeners.set(type, list)
  }
  globalThis.window.removeEventListener = (type, fn) => {
    const list = listeners.get(type) || []
    const index = list.indexOf(fn)
    if (index !== -1) list.splice(index, 1)
  }

  let moduleExports = null
  globalThis.__ModuleLoader__ = { load(mod) { moduleExports = mod.factory(requireShim) } }
  new Function('window', source)(globalThis)

  const store = { draft: options.draft !== undefined ? options.draft : '' }
  const setDraftCalls = []
  const executeCalls = []
  let slotKey = null
  let registered = null
  const registrations = []
  const locale = options.locale === undefined ? makeLocale('zh') : options.locale

  const ctx = {
    get(key) {
      if (key === 'locale') return locale || undefined
      return undefined
    },
    slots: {
      inject(key, factory) {
        slotKey = key
        factory()
        return null
      },
      register(opts, Comp) {
        registrations.push({ opts, Comp })
        // Only one seat is registered, so the first registration is the one
        // every flow below exercises.
        if (registered === null) {
          registered = { opts, Comp }
          mounted = { component: Comp, props: null }
        }
        return null
      },
    },
    remote: {
      commands: {
        async execute(sessionId, line, attachments, signal) {
          executeCalls.push({ sessionId, line, signal })
          if (options.execute) return options.execute(line, { store, signal })
          return { ok: true, value: { result: { kind: 'success', text: '## 增强版' } } }
        },
      },
    },
  }
  moduleExports.apply(ctx)

  const injected = typeof registered.opts.inject === 'function'
    ? registered.opts.inject('session-1')
    : {}
  const props = Object.assign({}, injected, {
    sessionId: 'session-1',
    useInput: (selector) => selector(store),
    inputActions: options.noInputActions
      ? undefined
      : { setDraft(value) { setDraftCalls.push(value); store.draft = value } },
  })
  mounted.props = props

  return {
    store,
    setDraftCalls,
    executeCalls,
    fetches,
    locale,
    inject: moduleExports.inject,
    opts: registered.opts,
    registrations,
    tree: () => render(),
    buttons: () => nodes(render(), 'button'),
    async click(index = 0) {
      const target = nodes(render(), 'button')[index]
      if (!target) throw new Error(`no button at ${index}`)
      await target.node.props.onClick()
      await flush()
    },
    async clickByText(text) {
      const target = nodes(render(), 'button').find((b) => b.text.includes(text))
      if (!target) throw new Error(`no button labelled ${text}`)
      await target.node.props.onClick()
      await flush()
    },
    async flush() { await flush() },
    async pressKey(event) {
      for (const fn of Array.from(listeners.get('keydown') || [])) fn(event)
      await flush()
    },
  }
}

const check = (ok, label, detail) => {
  if (!ok) throw new Error(label + (detail ? ' — ' + detail : ''))
  console.log('PASS  ' + label)
}

// ---- scenarios -------------------------------------------------------------
await scenario('mounts and registers where the composer expects it', async () => {
  const app = await mount({ draft: '' })
  check(app.opts.name === 'conversation.input.left', 'registers into conversation.input.left')
  check(app.opts.order === 50, 'keeps its ordering slot')
  const seats = app.registrations.map((entry) => entry.opts.name)
  check(seats.length === 1, 'registers exactly one seat (no duplicate on the new-session page)', seats.join('|'))
  check(seats[0] === 'conversation.input.left', 'the single seat is the composer tool row', seats.join('|'))
  const labels = app.buttons().map((b) => b.text)
  check(app.buttons().length === 2, 'render: one enhance button plus the settings gear', labels.join('|'))
  check(app.buttons()[0].text === '增强提示词', 'render: primary label', app.buttons()[0].text)
  check(app.buttons()[0].node.props.disabled === false, 'render: enabled when the composer is ready')
})

await scenario('empty draft is refused without calling the host', async () => {
  const app = await mount({ draft: '   ' })
  await app.click(0)
  check(app.executeCalls.length === 0, 'empty: no command sent')
  check(app.buttons()[0].text.includes('请先输入内容'), 'empty: asks for input', app.buttons()[0].text)
})

await scenario('happy path replaces the draft and offers undo', async () => {
  const app = await mount({ draft: '帮我写个登录页' })
  await app.click(0)
  check(app.executeCalls.length === 1, 'happy: one command sent')
  check(/^\/enhance (?:job:[A-Za-z0-9_-]+ )?b64:/.test(app.executeCalls[0].line), 'happy: draft travels encoded', app.executeCalls[0].line.slice(0, 24))
  check(payloadOf(app.executeCalls[0].line) === '帮我写个登录页', 'happy: payload round-trips')
  check(app.setDraftCalls.length === 0, 'happy: input is untouched before confirmation')
  check(textOf(app.tree()).includes('预览增强后的提示词'), 'happy: preview dialog opens')
  check(textOf(app.tree()).includes('## 增强版'), 'happy: preview shows the result')
  await app.clickByText('应用增强结果')
  check(app.setDraftCalls[0] === '## 增强版', 'happy: draft replaced')
  const labels = app.buttons().map((b) => b.text)
  check(labels.some((label) => label.includes('撤销')), 'happy: undo offered', labels.join('|'))
})

await scenario('multi-line drafts keep their structure', async () => {
  const draft = '- 登录页\n- 注册页\n- 忘记密码'
  const app = await mount({ draft })
  await app.click(0)
  check(payloadOf(app.executeCalls[0].line) === draft, 'multi-line: newlines survive')
})

await scenario('undo restores the previous text', async () => {
  const app = await mount({ draft: '原文' })
  await app.click(0)
  await app.clickByText('应用增强结果')
  await app.clickByText('撤销')
  check(app.store.draft === '原文', 'undo: original restored', app.store.draft)
})

await scenario('text typed while waiting is never overwritten', async () => {
  const real = await mount({
    draft: '原始需求',
    execute: async (line, ctx2) => {
      ctx2.store.draft = '用户后来写的'
      return { ok: true, value: { result: { kind: 'success', text: '## 增强版' } } }
    },
  })
  await real.click(0)
  check(real.setDraftCalls.length === 0, 'conflict: draft untouched')
  check(textOf(real.tree()).includes('应用后会覆盖'), 'conflict: warns before applying over newer text')
  check(real.buttons().some((b) => b.text.includes('应用增强结果')), 'conflict: result held for a decision')
  await real.clickByText('应用增强结果')
  check(real.store.draft === '## 增强版', 'conflict: applying replaces the newer text on purpose')
})

await scenario('discarding a preview keeps the original draft', async () => {
  const app = await mount({ draft: '原文' })
  await app.click(0)
  await app.clickByText('放弃')
  check(app.setDraftCalls.length === 0, 'discard: draft untouched')
  check(!textOf(app.tree()).includes('预览增强后的提示词'), 'discard: preview dialog closes')
  check(app.buttons()[0].text.includes('已放弃'), 'discard: status shown', app.buttons()[0].text)
})

await scenario('truncated results say so', async () => {
  const app = await mount({
    draft: '写个长点的',
    execute: async () => ({ ok: true, value: { result: { kind: 'success', text: '## 截断版', truncated: true } } }),
  })
  await app.click(0)
  check(textOf(app.tree()).includes('截断'), 'truncated: warning shown in the preview')
})

await scenario('host errors surface on the button', async () => {
  const app = await mount({
    draft: '写点东西',
    execute: async () => ({ ok: true, value: { result: { kind: 'error', text: '增强失败：模型不可用' } } }),
  })
  await app.click(0)
  check(app.buttons()[0].text.includes('模型不可用'), 'error: message shown', app.buttons()[0].text)
})

await scenario('known host errors follow the language', async () => {
  const locale = makeLocale('en')
  const app = await mount({
    draft: '写点东西',
    locale,
    execute: async () => ({ ok: true, value: { result: { kind: 'error', text: '增强失败：还没有选择模型，请先选择' } } }),
  })
  await app.click(0)
  check(app.buttons()[0].text.includes('No model selected'), 'error: English translation shown', app.buttons()[0].text)
  locale.setActive('zh')
  await app.flush()
  check(app.buttons()[0].text.includes('还没有选择模型'), 'error: same notice switches to Chinese', app.buttons()[0].text)
})

await scenario('a missing enhance callback disables the button', async () => {
  const app = await mount({ draft: 'x' })
  app.tree()
  const disabled = await mount({ draft: 'x', noInputActions: true })
  check(disabled.buttons()[0].node.props.disabled === true, 'not ready: disabled instead of crashing')
})

await scenario('cancel stops waiting and tells the host', async () => {
  const app = await mount({
    draft: '很长的需求',
    execute: (line, ctx2) => new Promise((resolve) => {
      if (ctx2.signal) ctx2.signal.addEventListener('abort', () => resolve({ ok: false, error: 'aborted' }))
    }),
  })
  // Start without awaiting the click: the call hangs until cancelled.
  const clicking = app.click(0)
  await flush()
  const labels = app.buttons().map((b) => b.text)
  check(labels.some((label) => label === '取消'), 'cancel: button appears while busy', labels.join('|'))
  await app.clickByText('取消')
  await clicking
  check(app.executeCalls.some((call) => call.line.endsWith('__cancel__')), 'cancel: host told to stop')
  check(app.buttons()[0].text.includes('已取消'), 'cancel: status shown', app.buttons()[0].text)
})

await scenario('Ctrl+Shift+E starts enhancement', async () => {
  const app = await mount({ draft: '快捷键测试' })
  app.tree()
  let prevented = false
  await app.pressKey({
    key: 'E', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, repeat: false,
    preventDefault() { prevented = true },
  })
  check(app.executeCalls.length === 1, 'shortcut: command sent')
  check(prevented, 'shortcut: default browser action prevented')
  check(textOf(app.tree()).includes('预览增强后的提示词'), 'shortcut: preview opens')
})

await scenario('preview streams partial text and restores protected tokens', async () => {
  let resolveExec
  const pending = new Promise((resolve) => { resolveExec = resolve })
  const app = await mount({
    draft: '参考 @src/a.ts',
    execute: () => pending,
    onFetch: (url) => (String(url).includes('/job/')
      ? { ok: true, job: { text: '生成中的 [[DSH_PRESERVE_0]]', reasoning: false, tokens: ['@src/a.ts'], done: false } }
      : SETTINGS_PAYLOAD),
  })
  const clicking = app.click(0)
  await app.flush()
  check(textOf(app.tree()).includes('生成中的 @src/a.ts'), 'stream: partial preview restored', textOf(app.tree()).slice(0, 220))
  resolveExec({ ok: true, value: { result: { kind: 'success', text: '最终 @src/a.ts' } } })
  await clicking
  check(textOf(app.tree()).includes('最终 @src/a.ts'), 'stream: final result shown')
})

await scenario('settings dialog reads and writes the host API', async () => {
  const app = await mount({ draft: 'x' })
  await app.click(1)
  await flush()
  const areas = nodes(app.tree(), 'textarea')
  check(areas.length === 1, 'settings: prompt textarea rendered')
  check(areas[0].node.props.value === '自定义提示词', 'settings: saved prompt loaded', String(areas[0].node.props.value))
  const selects = nodes(app.tree(), 'select')
  check(selects.length === 2, 'settings: strength and effort selects rendered')
  check(selects[0].node.props.value === 'detailed', 'settings: strength loaded', selects[0].node.props.value)
  check(selects[1].node.props.value === 'low', 'settings: effort loaded')
  check(app.fetches.length === 1 && app.fetches[0].url === '/prompt-enhancer/api/settings', 'settings: read via API', app.fetches[0].url)

  const save = nodes(app.tree(), 'button').find((b) => b.text === '保存')
  check(Boolean(save), 'settings: save button')
  save.node.props.onChange // no-op, documents that the handler lives on click
  await save.node.props.onClick()
  await flush()
  const post = app.fetches.find((call) => call.init && call.init.method === 'POST')
  check(Boolean(post), 'settings: write via API')
  const body = JSON.parse(post.init.body)
  check(body.prompt === '自定义提示词' && body.reasoningEffort === 'low', 'settings: current values posted')
  check(body.strength === 'detailed', 'settings: strength posted')
  check(body.timeoutMs === 90000 && body.maxOutputTokens === 1024, 'settings: numbers posted as stored', JSON.stringify(body))
})

await scenario('settings dialog reports a failed load', async () => {
  const app = await mount({
    draft: 'x',
    onFetch: () => ({ ok: false, error: '服务不可用' }),
  })
  const throwing = await mount({ draft: 'x', onFetch: () => { throw new Error('网络断了') } })
  await throwing.click(1)
  await throwing.flush()
  check(textOf(throwing.tree()).includes('网络断了'), 'settings: load error shown', textOf(throwing.tree()).slice(0, 80))
})

await scenario('locale dictionaries cover both languages', async () => {
  const app = await mount({ draft: 'x' })
  check(Array.isArray(app.inject) && app.inject.includes('locale'), 'locale: client waits for the locale service')
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  check(
    manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-locale'),
    'locale: client manifest loads the locale service first'
  )
  check(typeof app.opts.locale === 'string' && app.opts.locale === 'prompt-enhancer', 'locale: slot declares its namespace')
  const zhKeys = [...source.matchAll(/^\s{8}(\w+):/gm)].map((match) => match[1])
  check(zhKeys.length > 20, 'locale: dictionary entries found', String(zhKeys.length))
  const enBlock = source.slice(source.indexOf('      en: {'))
  for (const key of ['enhance', 'busy', 'cancel', 'settingsTitle', 'save', 'saved']) {
    check(enBlock.includes(key + ':'), 'locale: en has ' + key)
  }
})

await scenario('follows the DSH locale and switches live', async () => {
  const locale = makeLocale('en')
  const app = await mount({ draft: 'x', locale })
  app.tree()
  check(app.buttons()[0].text === 'Enhance prompt', 'locale: English button label', app.buttons()[0].text)
  locale.setActive('zh')
  await app.flush()
  check(app.buttons()[0].text === '增强提示词', 'locale: live switch to Chinese', app.buttons()[0].text)
  locale.setActive('en')
  await app.flush()
  check(app.buttons()[0].text === 'Enhance prompt', 'locale: live switch back to English', app.buttons()[0].text)
})

await scenario('status messages follow a live language switch', async () => {
  const locale = makeLocale('zh')
  const app = await mount({ draft: '   ', locale })
  await app.click(0)
  check(app.buttons()[0].text.includes('请先输入内容'), 'status: Chinese shown first', app.buttons()[0].text)
  locale.setActive('en')
  await app.flush()
  check(app.buttons()[0].text === 'Type something first', 'status: same notice repainted in English', app.buttons()[0].text)
})

await scenario('an open settings dialog switches language live', async () => {
  const locale = makeLocale('en')
  const app = await mount({ draft: 'x', locale })
  await app.click(1)
  await app.flush()
  check(textOf(app.tree()).includes('Prompt enhancer settings'), 'settings: English title', textOf(app.tree()).slice(0, 80))
  locale.setActive('zh')
  await app.flush()
  check(textOf(app.tree()).includes('提示词增强设置'), 'settings: live switch to Chinese', textOf(app.tree()).slice(0, 80))
})

console.log(failures ? `\n${failures} scenario(s) FAILED` : '\nall scenarios passed')
if (failures) process.exitCode = 1
