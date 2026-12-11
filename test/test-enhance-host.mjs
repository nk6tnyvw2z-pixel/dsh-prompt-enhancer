// Exercises the REAL enhance() from index.js against a stub model:
// stream assembly, finish reasons, abort/cancel, effort capability checks and
// the settings that reach the call. No dsh packages are involved.
import { loadHost, check, summary } from './load-host.mjs'

const host = await loadHost()
let failed = 0
const expect = (ok, label, detail) => {
  try { check(ok, label, detail) } catch (error) { failed += 1; console.log('FAIL  ' + error.message) }
}

async function* streamOf(chunks) {
  for (const chunk of chunks) yield chunk
}

function makeCtx(options) {
  const calls = []
  const ctx = {
    calls,
    llm: {
      prepareCall(config, signal, configure) {
        const entry = { config, signal, final: null, prepared: calls.length }
        calls.push(entry)
        if (options.prepareThrows && calls.length === 1) {
          throw new Error(options.prepareThrows)
        }
        const modelInfo = options.modelInfo
        const controls = typeof configure === 'function' ? configure({ provider: config.provider }, modelInfo) : {}
        entry.final = Object.assign({}, config, controls)
        return {
          config: entry.final,
          stream: (streamOptions) => {
            entry.streamOptions = streamOptions
            return options.stream ? options.stream(streamOptions, signal) : streamOf([])
          },
        }
      },
    },
    agentDefaultModel: { currentSelection: () => ({ provider: 'fallback', model: 'fallback-model' }) },
  }
  return ctx
}

function invocation(text, signal) {
  return {
    rawInput: 'b64:' + Buffer.from(String(text), 'utf8').toString('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    agent: { model: { current: () => ({ provider: 'p', model: 'm' }) } },
    signal,
  }
}

const settings = (patch) => Object.assign({ prompt: '', reasoningEffort: 'off', timeoutMs: 60000, maxOutputTokens: 0 }, patch)

// 1. plain success
{
  const ctx = makeCtx({
    stream: () => streamOf([
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: '## 目标\n' },
      { type: 'text-delta', index: 0, text: '做个登录页' },
      { type: 'block-end', index: 0, block: { type: 'text', text: '## 目标\n做个登录页' } },
      { type: 'finish', reason: { kind: 'stop' } },
    ]),
  })
  const result = await host.enhance(ctx, invocation('帮我写登录页'), settings())
  expect(result.kind === 'success' && result.text === '## 目标\n做个登录页', 'success: text assembled from deltas')
  expect(!result.truncated, 'success: not marked truncated')
  expect(ctx.calls[0].streamOptions.system.includes('提示词增强器'), 'success: built-in system prompt used')
  const sent = ctx.calls[0].streamOptions.messages[0]
  expect(sent.role === 'user' && sent.content[0].text === '帮我写登录页', 'success: user text passed verbatim')
}

// 2. hit the output ceiling
{
  const ctx = makeCtx({
    stream: () => streamOf([
      { type: 'text-delta', index: 0, text: '半截提示词' },
      { type: 'finish', reason: { kind: 'max-tokens' } },
    ]),
  })
  const result = await host.enhance(ctx, invocation('写长一点'), settings())
  expect(result.kind === 'success' && result.truncated === true, 'truncation: max-tokens is flagged')
  expect(result.text === '半截提示词', 'truncation: partial text still returned')
}

// 3. model aborted mid-stream with partial text
{
  const ctx = makeCtx({
    stream: () => streamOf([
      { type: 'text-delta', index: 0, text: '写到一半' },
      { type: 'finish', reason: { kind: 'aborted' } },
    ]),
  })
  const result = await host.enhance(ctx, invocation('写点东西'), settings())
  expect(result.kind === 'success' && result.interrupted === true, 'interrupt: partial text is kept and flagged')
}

// 4. model error without text
{
  const ctx = makeCtx({
    stream: () => streamOf([
      { type: 'finish', reason: { kind: 'error', failure: { message: '模型不可用' } } },
    ]),
  })
  const result = await host.enhance(ctx, invocation('写点东西'), settings())
  expect(result.kind === 'error' && result.text.includes('模型不可用'), 'error: failure message surfaces')
}

// 5. empty output
{
  const ctx = makeCtx({ stream: () => streamOf([{ type: 'finish', reason: { kind: 'stop' } }]) })
  const result = await host.enhance(ctx, invocation('写点东西'), settings())
  expect(result.kind === 'error' && result.text.includes('没有返回内容'), 'empty: reported as no content')
}

// 6. effort is only sent when the model advertises it
{
  const ctx = makeCtx({
    modelInfo: { reasoning: { efforts: [{ id: 'off' }, { id: 'low' }] } },
    stream: () => streamOf([{ type: 'text-delta', index: 0, text: 'ok' }, { type: 'finish', reason: { kind: 'stop' } }]),
  })
  await host.enhance(ctx, invocation('x'), settings({ reasoningEffort: 'off' }))
  expect(ctx.calls[0].final.reasoningEffort === 'off', 'effort: advertised level is sent')
}
{
  const ctx = makeCtx({
    modelInfo: { reasoning: { efforts: [{ id: 'low' }] } },
    stream: () => streamOf([{ type: 'text-delta', index: 0, text: 'ok' }, { type: 'finish', reason: { kind: 'stop' } }]),
  })
  await host.enhance(ctx, invocation('x'), settings({ reasoningEffort: 'off' }))
  expect(ctx.calls[0].final.reasoningEffort === undefined, 'effort: unadvertised level is dropped')
}
{
  const ctx = makeCtx({
    modelInfo: {},
    stream: () => streamOf([{ type: 'text-delta', index: 0, text: 'ok' }, { type: 'finish', reason: { kind: 'stop' } }]),
  })
  await host.enhance(ctx, invocation('x'), settings({ reasoningEffort: 'high' }))
  expect(ctx.calls[0].final.reasoningEffort === undefined, 'effort: model without reasoning gets none')
}

// 7. a rejected effort is retried without it
{
  const ctx = makeCtx({
    prepareThrows: 'model does not support reasoning effort "off"',
    modelInfo: { reasoning: { efforts: [{ id: 'off' }] } },
    stream: () => streamOf([{ type: 'text-delta', index: 0, text: 'ok' }, { type: 'finish', reason: { kind: 'stop' } }]),
  })
  const result = await host.enhance(ctx, invocation('x'), settings({ reasoningEffort: 'off' }))
  expect(ctx.calls.length === 2, 'effort retry: prepareCall called twice', String(ctx.calls.length))
  expect(ctx.calls[1].final.reasoningEffort === undefined, 'effort retry: second call drops the effort')
  expect(result.kind === 'success', 'effort retry: enhancement still succeeds')
}

// 8. custom prompt and custom output budget
{
  const ctx = makeCtx({
    stream: () => streamOf([{ type: 'text-delta', index: 0, text: 'ok' }, { type: 'finish', reason: { kind: 'stop' } }]),
  })
  await host.enhance(ctx, invocation('x'), settings({ prompt: '我的自定义提示词', maxOutputTokens: 2048 }))
  expect(ctx.calls[0].streamOptions.system === '我的自定义提示词', 'prompt: custom prompt reaches the call')
  expect(ctx.calls[0].final.maxTokens === 2048, 'budget: configured maxTokens is used')
}

// 9. the Cancel button path: cancelInflight stops a running call
{
  const ctx = makeCtx({
    stream: (streamOptions, signal) => (async function* () {
      yield { type: 'block-start', index: 0, blockType: 'text' }
      // Wait until the host aborts, then settle like a real aborted stream.
      await new Promise((resolve) => {
        if (!signal) return resolve()
        if (signal.aborted) return resolve()
        signal.addEventListener('abort', resolve, { once: true })
      })
      if (signal && signal.aborted) throw new Error('aborted')
      yield { type: 'finish', reason: { kind: 'stop' } }
    })(),
  })
  const running = host.enhance(ctx, invocation('很长的需求'), settings())
  await new Promise((resolve) => setTimeout(resolve, 20))
  const cancelled = host.cancelInflight()
  const result = await running
  expect(cancelled === 1, 'cancel: one in-flight call aborted', String(cancelled))
  expect(result.kind === 'error' && result.text.includes('已取消'), 'cancel: reported as cancelled', result.text)
}

// 10. the `__cancel__` command line
{
  const result = await host.enhance({}, { rawInput: '__cancel__' }, settings())
  expect(result.kind === 'success' && result.cancelled === 0, 'cancel command: reports zero in-flight')
}

// 11. empty draft and missing model
{
  const empty = await host.enhance({}, { rawInput: '   ' }, settings())
  expect(empty.kind === 'error' && empty.text.includes('请先'), 'empty draft: asks for input')

  const noModel = await host.enhance(
    { llm: {}, agentDefaultModel: {} },
    { rawInput: 'b64:' + Buffer.from('x').toString('base64'), agent: {} },
    settings()
  )
  expect(noModel.kind === 'error' && noModel.text.includes('还没有选择模型'), 'no model: clear hint')
}

summary(failed)
