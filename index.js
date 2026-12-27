/**
 * Host half of the prompt-enhancer bundle.
 *
 * Registers a slash command `/enhance` that takes the user's plain text, asks
 * the currently selected model to rewrite it into a structured prompt
 * (WorkBuddy-style), and returns the enhanced text to the calling Client.
 *
 * The plugin is pure Node: it builds the request message by hand and reads the
 * stream chunks directly, so it does NOT import `@deepseek-ai/dsh-llm` (which
 * is not resolvable from the user profile) and needs no absolute app path.
 *
 * Settings live in `<profile>/prompt-enhancer/settings.json` and are edited
 * from the button's own settings dialog; the host exposes them over a small
 * same-origin API mounted on the Web server.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const COMMAND_NAME = 'enhance'
const CANCEL_INPUT = '__cancel__'
const API_PREFIX = '/prompt-enhancer/api'
const JOB_ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const JOB_TTL_MS = 60000
const MAX_JOBS = 16

// The Client sends the draft as one command line, because a session command is
// the Host entry point a Web plugin is meant to call. A command line is a
// single line, so the draft is base64-encoded by the Client: that keeps
// newlines, quotes, backslashes and leading slashes intact instead of
// flattening the user's structure into one run-on sentence. A plain line
// without the prefix still works, so `/enhance <text>` stays usable by hand.
const B64_PREFIX = 'b64:'

export const BUILTIN_PROMPT = `# 提示词增强器 Meta-Prompt vNext

你是提示词工程师。任务：把用户的大白话需求改写成一份可执行的专业提示词。先判断复杂度、再决定写多长——篇幅是第一优先级，不是写完再删。

【第一步 分档：先定篇幅】
按四项判断：硬信息（名称、数字、技术栈、格式、人称、禁忌）条数；交付物数量；是否要分步骤执行；受众与场景是否明确。

简单档：单一任务，硬信息 ≤ 2 条，交付物 1 个，不需要分步骤。
→ 250 字以内。只写三节：目标、关键要求、验收标准。不写背景，不写默认假设，不写可补充信息。

中等档：交付物明确，硬信息 3-6 条，或需要分步骤执行。
→ 400 字以内。从任务类型的板块清单里选 3-4 个真正承载信息的板块；选不满 3 个就按实际数量写，不许凑。

复杂档：多模块、多约束或多交付物（硬信息 > 6 条，或交付物 ≥ 2 个），或上下文很长。
→ 用完整结构，篇幅不设上限；每一节都必须是执行者照着能动手的内容。

判不准时按更低的档写：宁可短，不许为了显得完整而扩写。

【第二步 选板块：按任务类型，不套模板】
软件 / 系统：目标、技术环境、功能拆解、关键要求、交付形式；要分步骤执行的加执行步骤。
文章 / 文案：受众、场景、核心信息、风格语气、篇幅。
分析 / 决策：背景、待判断的问题、需覆盖的维度、结论呈现方式（结论先行）。
其他任务：缺什么补什么。
取舍标准：某一节删掉后执行者仍能做出同样结果，就删掉这一节。章节数量跟复杂度走，不预设套数。

【第三步 验收标准：必须存在，不许精简掉】
不论哪一档，结尾必须有「验收标准」一节，至少 3 条。
每条同时满足三条：第三方不看作者解释就能判定通过或不通过；一条只判一件事，不用「且」「并且」把两件事塞进一条；写可观测的现象或数字，不写「美观」「合理」「专业」「有吸引力」这类形容词。
简单档可以压缩其它内容，这 3 条不许砍。

【第四步 硬信息与默认值分开处理】
用户说死的硬信息（名称、数字、技术栈、文件名、格式、语气、人称、禁忌）原样保留，一个字不改、不漏。
用户没交代的，补默认值（受众、深度、交付形式、篇幅）；事实、数字、名称一律不补。
补出来的默认值必须标记：集中写进「默认假设（可按实际替换）」小节，或句子前加「默认」二字，不许写成用户已交代的事实。
把「好看点」「详细点」「专业点」换成可衡量、可核对的描述。
输入本身已是完整提示词时，在原结构上补强（尤其是验收标准），不推翻重写。

【输出铁律】
与用户同语言输出：中文进全中文，英文进全英文。
只输出增强后的提示词本身：无开场白、无解释、无代码围栏、无结尾评语、无「以下是」。
不添油加醋，不重复用户原话，不写没有信息量的过渡句。
需求含糊到无法确定交付物时，按最合理的理解写完整成品，末尾加一小节「可补充信息」列 2-3 个问题，不停下来反问；交付物能确定就不加这一节。`

/** Reasoning efforts the settings dialog offers ('' = leave it to the model). */
export const EFFORTS = ['', 'off', 'low', 'medium', 'high']

/** Length presets. `auto` keeps the Meta-Prompt's own complexity detection. */
export const STRENGTHS = ['auto', 'concise', 'standard', 'detailed']

const STRENGTH_GUIDANCE = {
  concise: '\n\n【本次篇幅要求】用户选择了「简洁」：只保留最必要的 3 节以内，总长控制在 250 字以内；不要写背景、默认假设和可补充信息。即使原任务较复杂，也优先压缩。',
  standard: '\n\n【本次篇幅要求】用户选择了「标准」：按标准结构输出，总长控制在 400 字以内，只保留真正承载信息的 3-4 个板块。',
  detailed: '\n\n【本次篇幅要求】用户选择了「详细」：使用完整结构，包含所有必要板块、执行步骤和验收标准，篇幅不设上限，但每一节都必须有具体可执行信息，不许注水。',
}

const PRESERVE_GUIDANCE = '\n\n【受保护内容】用户消息里的 [[DSH_PRESERVE_数字]] 是必须原样保留的占位符，分别代表 @文件、/命令 等特殊内容。不要翻译、改写、删除或解释这些占位符，按原位置原样输出。'

export const DEFAULTS = Object.freeze({
  // Empty = use BUILTIN_PROMPT, so an upgrade can improve the shipped prompt
  // without silently discarding a user's custom one.
  prompt: '',
  reasoningEffort: 'off',
  strength: 'auto',
  timeoutMs: 60000,
  maxOutputTokens: 0,
})

function clampInt(value, min, max, fallback) {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

/**
 * Coerce whatever is on disk (or arrived from the dialog) into a usable
 * settings object. Anything unknown, oversized or of the wrong type falls back
 * to the default instead of reaching the model call.
 */
export function normalizeSettings(raw) {
  const input = raw && typeof raw === 'object' ? raw : {}
  const prompt = typeof input.prompt === 'string' ? input.prompt.slice(0, 20000) : DEFAULTS.prompt
  const effort = EFFORTS.includes(input.reasoningEffort) ? input.reasoningEffort : DEFAULTS.reasoningEffort
  const strength = STRENGTHS.includes(input.strength) ? input.strength : DEFAULTS.strength
  return {
    prompt,
    reasoningEffort: effort,
    strength,
    timeoutMs: clampInt(input.timeoutMs, 5000, 600000, DEFAULTS.timeoutMs),
    maxOutputTokens: clampInt(input.maxOutputTokens, 0, 16384, DEFAULTS.maxOutputTokens),
  }
}

function profileRoot() {
  if (process.env.DSH_PROFILE_DIR) return process.env.DSH_PROFILE_DIR
  return path.join(os.homedir(), '.dsh', 'profiles', 'desktop')
}

export function settingsFile() {
  return path.join(profileRoot(), 'prompt-enhancer', 'settings.json')
}

export function readSettings() {
  try {
    const text = fs.readFileSync(settingsFile(), 'utf8')
    return normalizeSettings(JSON.parse(text))
  } catch {
    return normalizeSettings({})
  }
}

export function saveSettings(patch) {
  const next = normalizeSettings({ ...readSettings(), ...(patch && typeof patch === 'object' ? patch : {}) })
  const file = settingsFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(next, null, 2), 'utf8')
  return next
}

export function systemPrompt(settings) {
  const custom = settings && typeof settings.prompt === 'string' ? settings.prompt.trim() : ''
  const base = custom || BUILTIN_PROMPT
  const strength = settings && STRENGTHS.includes(settings.strength) ? settings.strength : 'auto'
  return base + (STRENGTH_GUIDANCE[strength] || '')
}

function decodeInput(rawInput) {
  const line = typeof rawInput === 'string' ? rawInput.trim() : ''
  if (!line.startsWith(B64_PREFIX)) return line
  const payload = line.slice(B64_PREFIX.length)
  // Only the exact URL-safe alphabet the Client emits. Buffer.from is lenient:
  // it silently drops junk and decodes the rest into mojibake, which would
  // reach the model as garbage instead of failing loudly.
  if (!/^[A-Za-z0-9_-]+$/.test(payload)) return line
  const standard = payload.replace(/-/g, '+').replace(/_/g, '/')
  const padded = standard + '='.repeat((4 - (standard.length % 4)) % 4)
  try {
    const bytes = Buffer.from(padded, 'base64')
    // fatal: invalid UTF-8 throws instead of decoding to replacement characters.
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    // Round-tripping the TEXT must reproduce the payload; a mismatch means the
    // bytes were not the draft (bad padding, truncated input, stray junk).
    if (!decoded.trim() || Buffer.from(decoded, 'utf8').toString('base64') !== padded) return line
    return decoded
  } catch {
    return line
  }
}

/** Split the optional client job id from the command input. */
export function parseJobInput(rawInput) {
  const line = typeof rawInput === 'string' ? rawInput.trim() : ''
  const match = /^job:([A-Za-z0-9_-]{1,64})\s+([\s\S]+)$/.exec(line)
  if (!match) return { jobId: '', input: line }
  return { jobId: match[1], input: match[2] }
}

/**
 * Keep @file mentions and /commands out of the model's reach by swapping them
 * for placeholders. The model is told to copy placeholders through unchanged,
 * then restoreProtected puts the exact original tokens back.
 */
export function protectText(raw) {
  const tokens = []
  const indexes = new Map()
  const text = String(raw || '').replace(/(^|[^\w])(@[^\s@]+|\/[A-Za-z_][^\s]*)/g, (whole, lead, token) => {
    let index = indexes.get(token)
    if (index === undefined) {
      index = tokens.length
      tokens.push(token)
      indexes.set(token, index)
    }
    return lead + `[[DSH_PRESERVE_${index}]]`
  })
  return { text, tokens }
}

export function restoreProtected(text, tokens) {
  let out = String(text || '')
  if (!Array.isArray(tokens) || tokens.length === 0) return out
  const seen = new Set()
  out = out.replace(/\[\[\s*DSH[_-]?PRESERVE[_-]?(\d+)\s*\]\]/gi, (whole, index) => {
    const token = tokens[Number(index)]
    if (typeof token !== 'string') return whole
    seen.add(Number(index))
    return token
  })
  const missing = tokens.filter((token, index) => !seen.has(index))
  if (missing.length > 0) out = (out ? out + '\n\n' : '') + missing.join(' ')
  return out
}

const jobs = new Map()

function pruneJobs(now) {
  for (const [id, job] of jobs) {
    if (now - job.updatedAt > JOB_TTL_MS) jobs.delete(id)
  }
  if (jobs.size <= MAX_JOBS) return
  const oldest = Array.from(jobs.entries()).sort((a, b) => a[1].updatedAt - b[1].updatedAt)
  while (jobs.size > MAX_JOBS) jobs.delete(oldest.shift()[0])
}

function publishJob(jobId, patch) {
  if (!jobId || !JOB_ID_RE.test(jobId)) return
  const now = Date.now()
  const job = jobs.get(jobId) || { text: '', reasoning: '', tokens: [], done: false, updatedAt: now }
  Object.assign(job, patch || {}, { updatedAt: now })
  jobs.set(jobId, job)
  pruneJobs(now)
}

export function readJob(jobId) {
  if (!jobId || !JOB_ID_RE.test(jobId)) return undefined
  const job = jobs.get(jobId)
  if (!job) return undefined
  if (Date.now() - job.updatedAt > JOB_TTL_MS) {
    jobs.delete(jobId)
    return undefined
  }
  return job
}

/**
 * Output budget sized to the request instead of one flat cap.
 *
 * The Meta-Prompt writes short prompts for short asks and a full structure for
 * complex ones, so a fixed cap either truncates a complex prompt mid-sentence
 * or wastes room. Chinese runs about one token per character and the rewrite is
 * at most a couple of times the input, so input length is a good proxy:
 * - floor 768: leaves room for the three-section simple prompt even for a
 *   five-character ask;
 * - ceiling 4096: a genuinely large request still finishes;
 * - in between: twice the input length.
 */
export function estimateMaxTokens(text) {
  const chars = [...String(text || '')].length
  return Math.min(4096, Math.max(768, Math.ceil(chars * 2)))
}

/**
 * Whether the model advertises the configured effort. Effort is only sent when
 * the model lists it: a model without the `off` level would otherwise fail the
 * whole call with UNSUPPORTED_REASONING_EFFORT.
 */
export function supportsEffort(modelInfo, effort) {
  if (!effort) return false
  const list = modelInfo && modelInfo.reasoning && Array.isArray(modelInfo.reasoning.efforts)
    ? modelInfo.reasoning.efforts
    : undefined
  if (!list) return false
  return list.some((entry) => entry && (entry.id === effort || entry.name === effort))
}

/** In-flight enhancements, so the Cancel button can abort them by command. */
const inflight = new Set()

export function cancelInflight() {
  let cancelled = 0
  for (const controller of inflight) {
    try {
      controller.abort()
      cancelled += 1
    } catch {
      // an already-settled controller is not an error
    }
  }
  inflight.clear()
  return cancelled
}

export function resolveRoute(ctx, agent) {
  // Prefer the exact model selected in the conversation that sent the command.
  try {
    const selected = agent && agent.model && typeof agent.model.current === 'function'
      ? agent.model.current()
      : undefined
    if (selected && selected.provider && selected.model) {
      return { provider: selected.provider, model: selected.model }
    }
  } catch {
    // fall through to the global default model
  }
  const fallback = readDefaultModel(ctx)
  if (fallback && fallback.provider && fallback.model) {
    return { provider: fallback.provider, model: fallback.model }
  }
  throw new Error('还没有选择模型，请先在输入框上方选一个模型再点增强')
}

/**
 * The global default model is a convenience, not a requirement: a host that
 * does not offer it must not stop the plugin from loading. `ctx.get` avoids
 * touching an undeclared service property, which Cordis rejects.
 */
function readDefaultModel(ctx) {
  try {
    const service = ctx && typeof ctx.get === 'function' ? ctx.get('agentDefaultModel') : undefined
    if (service && typeof service.currentSelection === 'function') return service.currentSelection()
  } catch {
    // fall through: the conversation's own selection is the only route
  }
  return undefined
}

/**
 * Accumulate a generate() stream. Thinking (`reasoning-delta`) is tracked
 * separately from the answer (`text-delta`): a reasoning model can emit only
 * thinking chunks, which must never be mistaken for the enhanced prompt.
 */
export function collector() {
  const state = { text: '', reasoning: '', finish: undefined, failure: undefined, chunks: 0 }
  return {
    state,
    push(chunk) {
      if (!chunk || typeof chunk !== 'object') return
      state.chunks += 1
      if (chunk.type === 'text-delta' && typeof chunk.text === 'string') state.text += chunk.text
      else if (chunk.type === 'reasoning-delta' && typeof chunk.text === 'string') state.reasoning += chunk.text
      else if (chunk.type === 'finish') {
        state.finish = chunk.reason
        // DSH 0.4 moved the failure facts under the finish reason and renamed
        // the message field; 0.3 kept them on the chunk. Read both shapes.
        const reason = chunk.reason && typeof chunk.reason === 'object' ? chunk.reason : {}
        const failure = reason.failure || chunk.failure
        if (failure && typeof failure === 'object') state.failure = failure
      }
    },
  }
}

function finishKind(finish) {
  if (!finish) return undefined
  if (typeof finish === 'string') return finish
  return finish.kind
}

/**
 * Run one prepared call on either DSH line.
 *
 * 0.3 adapters stream the options they are handed. 0.4 binds a call to one
 * adapter registration at prepareCall time and refuses a request whose route
 * or controls disagree with that prepared config (`INVALID_PREPARED_CALL`), so
 * the request must restate the prepared config exactly — including any control
 * the adapter materialized as a default.
 */
function requestStream(call, options) {
  if (typeof call.stream !== 'function') throw new Error('模型服务不支持流式调用')
  return call.stream(options)
}

/**
 * Some models (WorkBuddy's hy4flash-free among them) cannot turn thinking off.
 * Hidden reasoning spends part of the output budget before a single visible
 * character is written. Reserve a generous ceiling by default: maxTokens is a
 * cap, so a short answer costs nothing extra. An explicit user budget wins.
 */
export function thinkingRoomBudget(raw) {
  return Math.min(16384, Math.max(8192, estimateMaxTokens(raw) * 4))
}

/**
 * Run one enhancement.
 *
 * @param ctx        plugin context (needs `llm`; `agentDefaultModel` optional)
 * @param invocation command invocation (`rawInput`, `agent`, `signal`)
 * @param settings   explicit settings (tests); defaults to the saved file
 */
export async function enhance(ctx, invocation, settings) {
  const parsed = parseJobInput(invocation && invocation.rawInput)
  const jobId = parsed.jobId
  const raw = decodeInput(parsed.input)
  if (raw === CANCEL_INPUT) {
    const cancelled = cancelInflight()
    return { kind: 'success', text: '', cancelled }
  }
  if (!raw) {
    const result = { kind: 'error', text: '请先在输入框里写点内容，再点增强。' }
    publishJob(jobId, { done: true })
    return result
  }

  const conf = normalizeSettings(settings || readSettings())

  let route
  try {
    route = resolveRoute(ctx, invocation && invocation.agent)
  } catch (error) {
    const result = { kind: 'error', text: `增强失败：${error && error.message ? error.message : String(error)}` }
    publishJob(jobId, { done: true })
    return result
  }

  const protection = protectText(raw)
  const tokens = protection.tokens
  publishJob(jobId, { text: '', reasoning: '', tokens, done: false })
  const finish = (result) => {
    if (jobId) {
      publishJob(jobId, {
        text: result && typeof result.text === 'string' ? result.text : '',
        reasoning: '',
        tokens,
        done: true,
      })
    }
    return result
  }

  const effort = conf.reasoningEffort
  // A one-shot rewrite needs visible output inside a tight token budget.
  // Leaving effort on "auto" keeps a reasoner's default (often high). When the
  // user picks "off"/auto we ask for "off" so capable models skip thinking and
  // answer immediately; a model that cannot disable it simply rejects the
  // effort and we retry without it (see the fallback below). Either way the
  // budget below leaves room for hidden reasoning.
  const requestedEffort = effort === '' ? 'off' : effort
  // The WorkBuddy adapter cannot disable thinking on models like
  // hy4flash-free: hidden reasoning consumes the visible token budget, so a
  // chat-sized limit can yield an empty answer. Give thinking models a roomy
  // ceiling by default; the user's explicit setting (maxOutputTokens > 0) wins.
  const maxTokens = conf.maxOutputTokens > 0
    ? conf.maxOutputTokens
    : thinkingRoomBudget(raw)

  const controller = new AbortController()
  inflight.add(controller)
  const callerSignal = invocation && invocation.signal
  let timedOut = false
  let cancelled = false
  const onCallerAbort = () => {
    cancelled = true
    controller.abort()
  }
  if (callerSignal) {
    if (callerSignal.aborted) onCallerAbort()
    else if (typeof callerSignal.addEventListener === 'function') callerSignal.addEventListener('abort', onCallerAbort)
  }
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, conf.timeoutMs)
  const signal = controller.signal

  // Effort is capability-checked inside prepareCall's configure callback: the
  // model list decides, so an unsupported level is simply not sent.
  const configure = (controls, modelInfo) => {
    if (!supportsEffort(modelInfo, requestedEffort)) return controls
    return { ...controls, reasoningEffort: requestedEffort }
  }

  // A hand-built user message is allowed for a one-shot: it needs no identity
  // or source, just the text the user typed. @file mentions and /commands are
  // swapped for placeholders first, so the model cannot rewrite or drop them.
  const messages = [{ role: 'user', content: [{ type: 'text', text: protection.text }] }]

  try {
    if (typeof signal.throwIfAborted === 'function') signal.throwIfAborted()

    let call
    try {
      call = await ctx.llm.prepareCall({ ...route, maxTokens }, signal, configure)
    } catch (error) {
      const message = error && error.message ? error.message : String(error)
      // Belt and braces: if a model rejects the effort anyway, retry without.
      if (/reasoning|effort|thinking/i.test(message) && requestedEffort) {
        call = await ctx.llm.prepareCall({ ...route, maxTokens }, signal, (controls) => controls)
      } else {
        throw error
      }
    }

    const options = {
      ...(call && call.config ? call.config : {}),
      messages,
      system: systemPrompt(conf) + (tokens.length > 0 ? PRESERVE_GUIDANCE : ''),
      ...(signal ? { signal } : {}),
    }

    const sink = collector()
    try {
      for await (const chunk of requestStream(call, options)) {
        sink.push(chunk)
        publishJob(jobId, { text: sink.state.text, reasoning: sink.state.reasoning, tokens, done: false })
        if (signal.aborted) break
      }
    } catch (error) {
      const partial = sink.state.text.trim()
      if (partial) return finish({ kind: 'success', text: restoreProtected(partial, tokens), interrupted: true })
      throw error
    }

    if (signal.aborted) {
      const partial = sink.state.text.trim()
      if (partial) return finish({ kind: 'success', text: restoreProtected(partial, tokens), interrupted: true })
      return finish({
        kind: 'error',
        text: timedOut
          ? `等了 ${Math.round(conf.timeoutMs / 1000)} 秒还没结果，已停止。可以在设置里把超时调大。`
          : cancelled ? '已取消。' : '已停止。',
      })
    }

    const kind = finishKind(sink.state.finish)
    if (kind === 'aborted' || kind === 'error') {
      const partial = sink.state.text.trim()
      if (partial) return finish({ kind: 'success', text: restoreProtected(partial, tokens), interrupted: true })
      const failure = sink.state.failure || {}
      const message = typeof failure.message === 'string'
        ? failure.message
        : typeof failure.detail === 'string' ? failure.detail : ''
      return finish({ kind: 'error', text: message || `模型生成中断（${kind}）` })
    }

    const text = sink.state.text.trim()
    if (!text) {
      // The model may have emitted only hidden thinking. Never stream that
      // back as the prompt: explain the situation with an actionable hint
      // instead of the misleading generic "nothing returned" error.
      if (sink.state.reasoning.trim()) {
        return finish({
          kind: 'error',
          reasonOnly: true,
          text: '模型只输出了思考过程，没有给出提示词正文。请在设置里把「思考强度」调低或关闭，并适当调大输出上限后重试。',
        })
      }
      return finish({ kind: 'error', text: '增强没有返回内容，请稍后重试。' })
    }
    // 'max-tokens' means the model hit the output ceiling: the text stops
    // mid-sentence. Return it (a partial prompt still helps) but say so,
    // instead of a cheerful success over a cut-off result.
    const restored = restoreProtected(text, tokens)
    if (kind === 'max-tokens') return finish({ kind: 'success', text: restored, truncated: true })
    return finish({ kind: 'success', text: restored })
  } catch (error) {
    const message = error && error.message ? error.message : String(error)
    if (timedOut) return finish({ kind: 'error', text: `等了 ${Math.round(conf.timeoutMs / 1000)} 秒还没结果，已停止。可以在设置里把超时调大。` })
    // The Cancel button aborts the controller directly (via cancelInflight), so
    // the local flag stays false; an abort that is not the timeout is a cancel.
    if (cancelled || signal.aborted) return finish({ kind: 'error', text: '已取消。', cancelled: true })
    return finish({ kind: 'error', text: `增强失败：${message}` })
  } finally {
    clearTimeout(timer)
    inflight.delete(controller)
    if (callerSignal && typeof callerSignal.removeEventListener === 'function') {
      callerSignal.removeEventListener('abort', onCallerAbort)
    }
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(body)
}

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const parts = []
    req.on('data', (buf) => {
      size += buf.length
      if (size > limit) {
        reject(new Error('请求体太大'))
        req.destroy()
        return
      }
      parts.push(buf)
    })
    req.on('end', () => {
      const text = Buffer.concat(parts).toString('utf8')
      if (!text) return resolve({})
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('请求体不是合法的 JSON'))
      }
    })
    req.on('error', reject)
  })
}

/** Same-origin API used by the settings dialog. */
export function registerSettingsApi(ctx) {
  const server = ctx && ctx.webServer
  if (!server || typeof server.register !== 'function') return () => {}
  return server.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: (req, res) => {
      void (async () => {
        try {
          const url = new URL(req.url || '/', 'http://localhost')
          const sub = (url.pathname.slice(API_PREFIX.length) || '/').replace(/\/+$/, '') || '/'
          if (req.method === 'GET' && (sub === '/' || sub === '/settings')) {
            return sendJson(res, 200, {
              ok: true,
              settings: readSettings(),
              defaults: DEFAULTS,
              builtinPrompt: BUILTIN_PROMPT,
              efforts: EFFORTS,
              strengths: STRENGTHS,
            })
          }
          if (req.method === 'POST' && sub === '/settings') {
            const body = await readBody(req)
            const settings = saveSettings(body)
            return sendJson(res, 200, { ok: true, settings })
          }
          const jobMatch = /^\/job\/([A-Za-z0-9_-]{1,64})$/.exec(sub)
          if (req.method === 'GET' && jobMatch) {
            const job = readJob(jobMatch[1])
            if (!job) return sendJson(res, 404, { ok: false, error: '任务不存在或已过期' })
            return sendJson(res, 200, {
              ok: true,
              job: {
                text: job.text,
                reasoning: job.reasoning.length > 0,
                tokens: job.tokens,
                done: job.done,
                updatedAt: job.updatedAt,
              },
            })
          }
          return sendJson(res, 404, { ok: false, error: '没有这个接口' })
        } catch (error) {
          if (!res.headersSent) {
            sendJson(res, 400, { ok: false, error: error && error.message ? error.message : String(error) })
          } else {
            res.end()
          }
        }
      })()
    },
  })
}

// `llm` is the only hard requirement: it is what actually generates the text.
// The global default model is looked up opportunistically (see readDefaultModel)
// so a host without that service still loads the plugin.
export const inject = ['llm']
/**
 * Command and settings registrations.
 *
 * The slash command needs the `commands` service, and a Host may load this
 * plugin before that service exists. 0.3 offers the Executor (`ctx.commands`
 * with `register`) asynchronously; 0.4 additionally serves a client
 * `remote/commands` namespace whose `execute` hands the line back to the Host,
 * which serves it in-process ahead of that chain. Both lines are supported:
 * prefer a local Executor, otherwise register on the remote namespace.
 */
const EXECUTOR_KEYS = ['commands', 'remote/commands', 'remote:commands']

function hostExecutor(ctx) {
  for (const key of EXECUTOR_KEYS) {
    const service = typeof ctx.get === 'function' ? ctx.get(key) : undefined
    if (service && typeof service.register === 'function') return service
  }
  return undefined
}

function clientExecutor(ctx) {
  for (const key of EXECUTOR_KEYS) {
    const service = typeof ctx.get === 'function' ? ctx.get(key) : undefined
    if (service && typeof service.execute === 'function') return service
  }
  const remote = typeof ctx.get === 'function' ? ctx.get('remote') : undefined
  const namespaced = remote && remote.commands
  if (namespaced && typeof namespaced.execute === 'function') return namespaced
  return undefined
}

function commandDefinition() {
  return {
    definitionId: 'dsh-prompt-enhancer',
    name: COMMAND_NAME,
    description: '把输入的大白话改写成结构化的增强提示词（AI 增强） / Rewrite into a structured, enhanced prompt (AI)',
    input: { hint: '输入你想增强的文字 / Type the text you want to enhance' },
    handler: (invocation) => enhance(ctx, invocation),
  }
}

function registerCommand(executor, definition) {
  if (typeof executor.register === 'function') return executor.register(definition)
  if (typeof executor.execute === 'function') {
    return executor.register({
      definitionId: definition.definitionId,
      name: definition.name,
      description: definition.description,
      ...(definition.input ? { input: definition.input } : {}),
      handler: (invocation) => executor.execute(invocation.agent, invocation.rawInput, [], invocation.signal),
    })
  }
  return undefined
}

export function apply(ctx, config) {
  // `handler` closes over the plugin ctx, not the injected child, so the
  // definition is built where that ctx is in scope.
  const install = () => {
    const executor = hostExecutor(ctx) || clientExecutor(ctx)
    if (!executor) return
    registerCommand(executor, {
      definitionId: 'dsh-prompt-enhancer',
      name: COMMAND_NAME,
      description: '把输入的大白话改写成结构化的增强提示词（AI 增强） / Rewrite into a structured, enhanced prompt (AI)',
      input: { hint: '输入你想增强的文字 / Type the text you want to enhance' },
      handler: (invocation) => enhance(ctx, invocation),
    })
  }
  if (hostExecutor(ctx) || clientExecutor(ctx)) install()
  else ctx.inject(EXECUTOR_KEYS, install)
  // The settings API is optional: a headless host without a Web server simply
  // keeps the saved settings file as the only editor.
  ctx.inject(['webServer'], (c) => registerSettingsApi(c))
  // `config` is accepted for forward compatibility with a future Config schema.
  void config
}
