window.__ModuleLoader__.load({
  id: 'dsh-prompt-enhancer-nk',
  factory(require) {
    const React = require('react')
    const ReactDom = require('react-dom')
    const h = React.createElement
    const useState = React.useState
    const useRef = React.useRef

    const API = '/prompt-enhancer/api'
    const NS = 'prompt-enhancer'
    const UNDO_MS = 20000

    // A session command takes one line, so the draft travels base64-encoded:
    // that keeps line breaks, quotes and leading slashes instead of flattening
    // the user's structure into a single run-on sentence. The URL-safe,
    // unpadded alphabet is used so the line contains no '/', '+' or '=' that a
    // command parser could read as syntax.
    function encodeForCommand(text) {
      const bytes = new TextEncoder().encode(text)
      let binary = ''
      for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
      return 'b64:' + btoa(binary)
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
    }

    // Every user-visible string goes through this table, so the same bundle can
    // speak English (the Host registers it as a locale dictionary too).
    const STRINGS = {
      zh: {
        enhance: '增强提示词',
        busy: '增强中…',
        cancel: '取消',
        cancelled: '已取消',
        empty: '请先输入内容',
        notReady: '增强服务未就绪',
        failed: '失败：',
        noText: '增强没有返回内容',
        done: '已增强 ✓',
        doneTruncated: '已增强 ✓（内容较长，可能被截断）',
        doneInterrupted: '已增强 ✓（结果可能不完整）',
        conflict: '已返回结果，未覆盖你的新输入',
        apply: '应用增强结果',
        undo: '撤销',
        undone: '已恢复原来的内容',
        settings: '设置',
        settingsTitle: '提示词增强设置',
        strengthLabel: '增强详细程度',
        strengthAuto: '自动（按内容判断）',
        strengthConcise: '简洁',
        strengthStandard: '标准',
        strengthDetailed: '详细',
        previewTitle: '预览增强后的提示词',
        previewGenerating: '正在生成…',
        previewThinking: '模型思考中…',
        previewReady: '预览已生成，确认后才会替换输入框',
        previewEdited: '你在生成期间修改了输入框，应用后会覆盖你后来写的内容',
        previewEmpty: '还没有生成内容…',
        discard: '放弃',
        discarded: '已放弃本次增强',
        shortcutLabel: 'Ctrl+Shift+E',
        shortcutHint: '按 Ctrl+Shift+E 也可以增强提示词',
        promptLabel: '提示词（留空＝使用内置提示词）',
        promptPlaceholder: '留空即使用内置提示词。填写后会完全替换它。',
        fillBuiltin: '填入内置提示词',
        effortLabel: '推理档位',
        effortOff: '关闭（最快）',
        effortLow: '低',
        effortMedium: '中',
        effortHigh: '高',
        effortAuto: '不指定（用模型默认）',
        timeoutLabel: '超时（秒）',
        maxTokensLabel: '输出上限（0＝按输入自动）',
        save: '保存',
        saving: '保存中…',
        saved: '已保存',
        close: '关闭',
        reset: '恢复默认',
        loadFailed: '读取设置失败：',
        saveFailed: '保存失败：',
        enhanceHint: '用 AI 把当前输入改写成结构化的增强提示词',
        cancelHint: '停止这次增强',
        settingsHint: '打开提示词增强的设置',
        errNoModel: '还没有选择模型，请先在输入框上方选一个模型再点增强',
        errTimeout: '等待超时，已停止；可以在设置里把超时调大',
        errStopped: '已停止',
        errReasonOnly: '模型只输出了思考过程，没有给出提示词正文；请在设置里把「推理档位」调低或关闭，并适当调大输出上限后重试',
        errNoText: '增强没有返回内容，请稍后重试',
        errCommand: '增强命令执行失败',
        errNotRegistered: '增强命令未注册，请重启 DSH',
        errUnknown: '未知错误',
      },
      en: {
        enhance: 'Enhance prompt',
        busy: 'Enhancing…',
        cancel: 'Cancel',
        cancelled: 'Cancelled',
        empty: 'Type something first',
        notReady: 'Enhancer not ready',
        failed: 'Failed: ',
        noText: 'The enhancer returned nothing',
        done: 'Enhanced ✓',
        doneTruncated: 'Enhanced ✓ (may be cut off)',
        doneInterrupted: 'Enhanced ✓ (may be incomplete)',
        conflict: 'Result ready — your new text was kept',
        apply: 'Apply result',
        undo: 'Undo',
        undone: 'Original text restored',
        settings: 'Settings',
        settingsTitle: 'Prompt enhancer settings',
        strengthLabel: 'Enhancement detail',
        strengthAuto: 'Auto (judge from the text)',
        strengthConcise: 'Concise',
        strengthStandard: 'Standard',
        strengthDetailed: 'Detailed',
        previewTitle: 'Enhanced prompt preview',
        previewGenerating: 'Generating…',
        previewThinking: 'Model is thinking…',
        previewReady: 'Preview ready — the input changes only after you confirm',
        previewEdited: 'You changed the input while this was generated. Applying will replace your newer text.',
        previewEmpty: 'Nothing generated yet…',
        discard: 'Discard',
        discarded: 'Enhancement discarded',
        shortcutLabel: 'Ctrl+Shift+E',
        shortcutHint: 'Ctrl+Shift+E also enhances the prompt',
        promptLabel: 'Prompt (empty = built-in)',
        promptPlaceholder: 'Leave empty to use the built-in prompt.',
        fillBuiltin: 'Fill with built-in prompt',
        effortLabel: 'Reasoning effort',
        effortOff: 'Off (fastest)',
        effortLow: 'Low',
        effortMedium: 'Medium',
        effortHigh: 'High',
        effortAuto: 'Unspecified (model default)',
        timeoutLabel: 'Timeout (seconds)',
        maxTokensLabel: 'Max output tokens (0 = auto)',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved',
        close: 'Close',
        reset: 'Reset',
        loadFailed: 'Could not load settings: ',
        saveFailed: 'Could not save: ',
        enhanceHint: 'Rewrite the current input as a structured prompt',
        cancelHint: 'Stop this enhancement',
        settingsHint: 'Open prompt-enhancer settings',
        errNoModel: 'No model selected. Pick a model above the input box, then enhance.',
        errTimeout: 'Timed out. You can raise the timeout in settings.',
        errStopped: 'Stopped.',
        errReasonOnly: 'The model returned only reasoning, not a prompt. Lower or turn off reasoning effort in settings and raise the output limit, then try again.',
        errNoText: 'The enhancer returned nothing. Try again.',
        errCommand: 'The enhancement command failed.',
        errNotRegistered: 'The enhance command is not registered. Restart DSH.',
        errUnknown: 'Unknown error.',
      },
    }

    function makeT(bound, getSnapshot) {
      return function t(key) {
        if (typeof bound === 'function') {
          try {
            const value = bound(key)
            if (typeof value === 'string' && value && value !== key) return value
          } catch {
            // fall through to the local table
          }
        }
        let table = STRINGS.zh
        try {
          const snapshot = typeof getSnapshot === 'function' ? getSnapshot() : null
          const active = snapshot && typeof snapshot.active === 'string' ? snapshot.active : ''
          if (/^en(?:[-_]|$)/i.test(active)) table = STRINGS.en
        } catch {
          // keep the built-in Chinese table when no locale snapshot exists
        }
        return table[key] || STRINGS.en[key] || key
      }
    }

    // The Host sends its error text in one fixed language; map the known
    // messages to a translation key so an English UI never shows a Chinese
    // failure notice, and the notice still follows a live language switch.
    function hostErrorNotice(message) {
      const text = String(message || '').trim()
      if (!text) return { suffixKey: 'errUnknown' }
      if (/^等了\s*\d+\s*秒还没结果/.test(text)) return { suffixKey: 'errTimeout' }
      if (text === '已取消。' || text === 'aborted') return { statusKey: 'cancelled' }
      if (text === '已停止。') return { suffixKey: 'errStopped' }
      if (text.indexOf('模型只输出了思考过程') === 0) return { suffixKey: 'errReasonOnly' }
      if (text.indexOf('增强没有返回内容') === 0) return { suffixKey: 'errNoText' }
      if (text.indexOf('还没有选择模型') !== -1) return { suffixKey: 'errNoModel' }
      if (text.indexOf('增强命令未注册') === 0) return { suffixKey: 'errNotRegistered' }
      if (text === '命令执行失败') return { suffixKey: 'errCommand' }
      if (text === '增强失败' || text === '增强失败：') return {}
      const detail = text.replace(/^增强失败：/, '')
      return { detail: detail || text }
    }

    // The Host swaps @files and /commands for placeholders before the model
    // call. Streaming chunks still contain those placeholders; put the real
    // tokens back for the preview.
    function restoreProtectedText(text, tokens) {
      let out = String(text || '')
      if (!Array.isArray(tokens) || tokens.length === 0) return out
      out = out.replace(/\[\[\s*DSH[_-]?PRESERVE[_-]?(\d+)\s*\]\]/gi, (whole, index) => {
        const token = tokens[Number(index)]
        return typeof token === 'string' ? token : whole
      })
      return out
    }

    function pollJob(jobId, signal, onJob) {
      let stopped = false
      let timer = 0
      async function tick() {
        if (stopped) return
        try {
          const response = await fetch(API + '/job/' + encodeURIComponent(jobId), {
            method: 'GET',
            cache: 'no-store',
            signal,
          })
          if (response && response.ok) {
            const payload = await response.json()
            if (payload && payload.ok && payload.job && !stopped) {
              const job = payload.job
              onJob({
                text: restoreProtectedText(job.text || '', job.tokens),
                reasoning: job.reasoning === true,
              })
            }
          }
        } catch {
          // Polling is best-effort; the command result is the source of truth.
        }
        if (!stopped) timer = window.setTimeout(tick, 180)
      }
      tick()
      return function stop() {
        stopped = true
        window.clearTimeout(timer)
      }
    }

    function SparklesIcon() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 15, height: 15, 'aria-hidden': true,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      },
        h('path', { d: 'M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z' }),
        h('path', { d: 'M19 14l0.7 2.3L22 17l-2.3 0.7L19 20l-0.7-2.3L16 17l2.3-0.7L19 14z' }),
        h('path', { d: 'M5 15l0.5 1.5L7 17l-1.5 0.5L5 19l-0.5-1.5L3 17l1.5-0.5L5 15z' })
      )
    }

    function GearIcon() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 14, height: 14, 'aria-hidden': true,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
        strokeLinecap: 'round', strokeLinejoin: 'round',
      },
        h('circle', { cx: 12, cy: 12, r: 3.2 }),
        h('path', { d: 'M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1-1.6 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.6-1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z' })
      )
    }

    const baseStyle = {
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
      height: 26, padding: '0 9px', borderRadius: 6,
      border: '1px solid var(--dsw-alias-line, var(--dsw-alias-border, rgba(128,128,128,.35)))',
      background: 'var(--dsw-alias-fill-secondary, rgba(128,128,128,.08))',
      color: 'var(--dsw-alias-fg-secondary, var(--dsw-alias-text, inherit))',
      fontSize: 12, lineHeight: 1, cursor: 'pointer', whiteSpace: 'nowrap',
      transition: 'background .15s ease, opacity .15s ease',
      pointerEvents: 'auto', userSelect: 'none',
    }

    const fieldStyle = {
      width: '100%', boxSizing: 'border-box', fontSize: 12, lineHeight: 1.5,
      padding: '6px 8px', borderRadius: 6,
      border: '1px solid var(--dsw-alias-line, rgba(128,128,128,.35))',
      background: 'var(--dsw-alias-fill-secondary, rgba(128,128,128,.06))',
      color: 'inherit', fontFamily: 'inherit',
    }

    const labelStyle = { display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }

    // ---- settings transport ---------------------------------------------------

    async function requestJson(path, init, timeoutMs) {
      const controller = new AbortController()
      const timer = window.setTimeout(function () { controller.abort() }, timeoutMs || 8000)
      try {
        const response = await fetch(API + path, Object.assign({}, init, {
          headers: Object.assign({ 'content-type': 'application/json' }, (init && init.headers) || {}),
          signal: controller.signal,
        }))
        let payload = {}
        try {
          payload = await response.json()
        } catch {
          payload = {}
        }
        if (!response.ok || payload.ok === false) {
          throw new Error(payload.error || ('HTTP ' + response.status))
        }
        return payload
      } finally {
        window.clearTimeout(timer)
      }
    }

    function loadSettings() {
      return requestJson('/settings', { method: 'GET' }, 8000)
    }

    function saveSettingsToHost(patch) {
      return requestJson('/settings', { method: 'POST', body: JSON.stringify(patch) }, 8000)
    }

    // ---- settings dialog ------------------------------------------------------

    function SettingsDialog(props) {
      const t = props.t
      const onClose = props.onClose
      const [loaded, setLoaded] = useState(false)
      const [builtinPrompt, setBuiltinPrompt] = useState('')
      const [prompt, setPrompt] = useState('')
      const [effort, setEffort] = useState('off')
      const [strength, setStrength] = useState('auto')
      const [timeoutSec, setTimeoutSec] = useState('60')
      const [maxTokens, setMaxTokens] = useState('0')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')

      React.useEffect(function () {
        let alive = true
        loadSettings().then(function (payload) {
          if (!alive) return
          const settings = payload.settings || {}
          setBuiltinPrompt(typeof payload.builtinPrompt === 'string' ? payload.builtinPrompt : '')
          setPrompt(typeof settings.prompt === 'string' ? settings.prompt : '')
          setEffort(typeof settings.reasoningEffort === 'string' ? settings.reasoningEffort : 'off')
          setStrength(typeof settings.strength === 'string' ? settings.strength : 'auto')
          setTimeoutSec(String(Math.round((Number(settings.timeoutMs) || 60000) / 1000)))
          setMaxTokens(String(Number(settings.maxOutputTokens) || 0))
          setLoaded(true)
        }).catch(function (loadError) {
          if (!alive) return
          setError(t('loadFailed') + (loadError && loadError.message ? loadError.message : String(loadError)))
          setLoaded(true)
        })
        return function () { alive = false }
      }, [])

      React.useEffect(function () {
        function onKey(event) {
          if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKey)
        return function () { window.removeEventListener('keydown', onKey) }
      }, [])

      function onSave() {
        setBusy(true)
        setError('')
        setNotice('')
        const seconds = Number(timeoutSec)
        const patch = {
          prompt,
          reasoningEffort: effort,
          strength,
          timeoutMs: Math.round((Number.isFinite(seconds) ? seconds : 60) * 1000),
          maxOutputTokens: Number(maxTokens) || 0,
        }
        saveSettingsToHost(patch).then(function (payload) {
          const settings = payload.settings || {}
          setPrompt(typeof settings.prompt === 'string' ? settings.prompt : prompt)
          setEffort(typeof settings.reasoningEffort === 'string' ? settings.reasoningEffort : effort)
          setStrength(typeof settings.strength === 'string' ? settings.strength : strength)
          setTimeoutSec(String(Math.round((Number(settings.timeoutMs) || 60000) / 1000)))
          setMaxTokens(String(Number(settings.maxOutputTokens) || 0))
          setNotice(t('saved'))
          if (typeof props.onSaved === 'function') props.onSaved(settings)
        }).catch(function (saveError) {
          setError(t('saveFailed') + (saveError && saveError.message ? saveError.message : String(saveError)))
        }).finally(function () {
          setBusy(false)
        })
      }

      function onReset() {
        setPrompt('')
        setEffort('off')
        setStrength('auto')
        setTimeoutSec('60')
        setMaxTokens('0')
        setNotice('')
        setError('')
      }

      const rows = []
      if (!loaded) {
        rows.push(h('div', { key: 'loading', style: { fontSize: 12, opacity: 0.7 } }, '…'))
      } else {
        rows.push(h('div', { key: 'prompt', style: { marginBottom: 12 } },
          h('label', { style: labelStyle }, t('promptLabel')),
          h('textarea', {
            value: prompt,
            placeholder: builtinPrompt ? t('promptPlaceholder') : '',
            onChange: function (event) { setPrompt(event.target.value) },
            rows: 9,
            style: Object.assign({}, fieldStyle, { resize: 'vertical', minHeight: 120 }),
          }),
          h('div', { style: { marginTop: 6 } },
            h('button', {
              type: 'button',
              onClick: function () { setPrompt(builtinPrompt) },
              style: Object.assign({}, baseStyle, { padding: '0 7px', fontSize: 11 }),
            }, t('fillBuiltin'))
          )
        ))
        rows.push(h('div', { key: 'strength', style: { marginBottom: 12 } },
          h('label', { style: labelStyle }, t('strengthLabel')),
          h('select', {
            value: strength,
            onChange: function (event) { setStrength(event.target.value) },
            style: fieldStyle,
          },
            h('option', { value: 'auto' }, t('strengthAuto')),
            h('option', { value: 'concise' }, t('strengthConcise')),
            h('option', { value: 'standard' }, t('strengthStandard')),
            h('option', { value: 'detailed' }, t('strengthDetailed'))
          )
        ))
        rows.push(h('div', { key: 'effort', style: { marginBottom: 12 } },
          h('label', { style: labelStyle }, t('effortLabel')),
          h('select', {
            value: effort,
            onChange: function (event) { setEffort(event.target.value) },
            style: fieldStyle,
          },
            h('option', { value: 'off' }, t('effortOff')),
            h('option', { value: 'low' }, t('effortLow')),
            h('option', { value: 'medium' }, t('effortMedium')),
            h('option', { value: 'high' }, t('effortHigh')),
            h('option', { value: '' }, t('effortAuto'))
          )
        ))
        rows.push(h('div', { key: 'numbers', style: { display: 'flex', gap: 12, marginBottom: 12 } },
          h('div', { style: { flex: 1 } },
            h('label', { style: labelStyle }, t('timeoutLabel')),
            h('input', {
              type: 'number', min: 5, max: 600, step: 5,
              value: timeoutSec,
              onChange: function (event) { setTimeoutSec(event.target.value) },
              style: fieldStyle,
            })
          ),
          h('div', { style: { flex: 1 } },
            h('label', { style: labelStyle }, t('maxTokensLabel')),
            h('input', {
              type: 'number', min: 0, max: 16384, step: 256,
              value: maxTokens,
              onChange: function (event) { setMaxTokens(event.target.value) },
              style: fieldStyle,
            })
          )
        ))
      }
      if (error) rows.push(h('div', { key: 'error', style: { fontSize: 12, color: 'var(--dsw-alias-fg-danger, #c0392b)', marginBottom: 8 } }, error))
      if (notice) rows.push(h('div', { key: 'notice', style: { fontSize: 12, color: 'var(--dsw-alias-fg-success, #1a7f37)', marginBottom: 8 } }, notice))

      rows.push(h('div', { key: 'actions', style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
        h('button', { type: 'button', onClick: onReset, style: Object.assign({}, baseStyle, { marginRight: 'auto' }) }, t('reset')),
        h('button', { type: 'button', onClick: onClose, style: baseStyle }, t('close')),
        h('button', {
          type: 'button',
          onClick: onSave,
          disabled: busy || !loaded,
          style: Object.assign({}, baseStyle, {
            fontWeight: 600,
            color: 'var(--dsw-alias-fg-inverse, #fff)',
            background: 'var(--dsw-alias-bg-inverse, #2f6feb)',
            borderColor: 'transparent',
            opacity: busy || !loaded ? 0.6 : 1,
          }),
        }, busy ? t('saving') : t('save'))
      ))

      const panel = h('div', {
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('settingsTitle'),
        onClick: function (event) { event.stopPropagation() },
        style: {
          width: 'min(560px, calc(100vw - 32px))',
          maxHeight: 'calc(100vh - 64px)',
          overflow: 'auto',
          padding: 16,
          borderRadius: 10,
          background: 'var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-primary, #ffffff))',
          color: 'var(--dsw-alias-fg-primary, inherit)',
          boxShadow: '0 12px 40px rgba(0,0,0,.35)',
          display: 'flex', flexDirection: 'column',
        },
      },
        h('div', { style: { fontSize: 14, fontWeight: 700, marginBottom: 12 } }, t('settingsTitle')),
        rows
      )

      const overlay = h('div', {
        onClick: onClose,
        style: {
          position: 'fixed', inset: 0, zIndex: 10000,
          background: 'rgba(0,0,0,.42)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 16,
        },
      }, panel)

      // The docked composer is an overflow/transform container, so a fixed
      // overlay must be portalled to the document body to cover the window.
      if (ReactDom && typeof ReactDom.createPortal === 'function' && typeof document !== 'undefined') {
        return ReactDom.createPortal(overlay, document.body)
      }
      return overlay
    }

    function PreviewDialog(props) {
      const t = props.t
      const preview = props.preview
      if (!preview) return null
      let status = t('previewGenerating')
      if (preview.busy && preview.reasoning && !preview.text) status = t('previewThinking')
      else if (!preview.busy) status = t('previewReady')
      const notes = []
      if (!preview.busy && preview.truncated) {
        notes.push(h('div', { key: 'truncated', style: { fontSize: 12, color: 'var(--dsw-alias-fg-warning, #8a5a00)', marginTop: 6 } }, t('doneTruncated')))
      }
      if (!preview.busy && preview.interrupted) {
        notes.push(h('div', { key: 'interrupted', style: { fontSize: 12, color: 'var(--dsw-alias-fg-warning, #8a5a00)', marginTop: 6 } }, t('doneInterrupted')))
      }
      if (!preview.busy && props.draftChanged) {
        notes.push(h('div', { key: 'edited', style: { fontSize: 12, color: 'var(--dsw-alias-fg-danger, #c0392b)', marginTop: 6 } }, t('previewEdited')))
      }
      const actions = preview.busy
        ? h('button', {
            type: 'button',
            onClick: props.onCancel,
            style: baseStyle,
          }, t('cancel'))
        : [
            h('button', {
              key: 'discard',
              type: 'button',
              onClick: props.onDiscard,
              style: baseStyle,
            }, t('discard')),
            h('button', {
              key: 'apply',
              type: 'button',
              onClick: props.onApply,
              style: Object.assign({}, baseStyle, {
                fontWeight: 600,
                color: 'var(--dsw-alias-fg-inverse, #fff)',
                background: 'var(--dsw-alias-bg-inverse, #2f6feb)',
                borderColor: 'transparent',
              }),
            }, t('apply')),
          ]
      const panel = h('div', {
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('previewTitle'),
        'aria-busy': preview.busy ? 'true' : 'false',
        style: {
          width: 'min(720px, calc(100vw - 32px))',
          maxHeight: 'calc(100vh - 64px)',
          overflow: 'auto',
          padding: 16,
          borderRadius: 10,
          background: 'var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-primary, #ffffff))',
          color: 'var(--dsw-alias-fg-primary, inherit)',
          boxShadow: '0 12px 40px rgba(0,0,0,.35)',
          display: 'flex', flexDirection: 'column',
        },
      },
        h('div', { style: { fontSize: 14, fontWeight: 700, marginBottom: 8 } }, t('previewTitle')),
        h('div', { style: { fontSize: 12, opacity: 0.75, marginBottom: 8 } }, status),
        h('textarea', {
          readOnly: true,
          value: preview.text || '',
          placeholder: preview.busy ? t('previewEmpty') : '',
          rows: 14,
          style: Object.assign({}, fieldStyle, { resize: 'vertical', minHeight: 180, maxHeight: '50vh' }),
        }),
        notes.length > 0 ? h('div', null, notes) : null,
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 } }, actions)
      )
      const overlay = h('div', {
        style: {
          position: 'fixed', inset: 0, zIndex: 10001,
          background: 'rgba(0,0,0,.42)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 16,
        },
      }, panel)
      if (ReactDom && typeof ReactDom.createPortal === 'function' && typeof document !== 'undefined') {
        return ReactDom.createPortal(overlay, document.body)
      }
      return overlay
    }

    // ---- the composer row -----------------------------------------------------

    function EnhanceControl(props) {
      // `enhance` / `cancel` are plain callbacks created by the plugin's slot
      // inject factory. The component never touches ctx.remote directly
      // (accessing an un-injected property like remote.commands here crashes
      // the slot). useInput / inputActions are standard Session props.
      const enhance = props && props.enhance
      const cancel = props && props.cancel
      const useInput = props && props.useInput
      const inputActions = props && props.inputActions
      const t = typeof props.t === 'function' ? props.t : makeT()
      const localeSubscribe = props && props.localeSubscribe
      const localeGetSnapshot = props && props.localeGetSnapshot
      // `locale.bind(NS)` reads the active language at call time, but React
      // does not know it changed. Subscribing to the snapshot repaints the
      // button and an open settings dialog as soon as DSH switches language.
      if (
        typeof React.useSyncExternalStore === 'function' &&
        typeof localeSubscribe === 'function' &&
        typeof localeGetSnapshot === 'function'
      ) {
        React.useSyncExternalStore(localeSubscribe, localeGetSnapshot, localeGetSnapshot)
      }

      const draft = useInput ? useInput(function (s) { return s && s.draft }) : ''
      const currentDraft = typeof draft === 'string' ? draft : ''
      // The latest draft, readable after an await: `draft` is the render-time
      // value and would still show what the box held when the click started.
      const draftRef = useRef(currentDraft)
      draftRef.current = currentDraft

      const [status, setStatus] = useState(null)
      const [busy, setBusy] = useState(false)
      const [preview, setPreview] = useState(null)
      const [undoText, setUndoText] = useState('')
      const [dialogOpen, setDialogOpen] = useState(false)
      const statusTimer = useRef(0)
      const undoTimer = useRef(0)
      const abortRef = useRef(null)
      const shortcutRef = useRef(function () { return false })

      const setDraft = inputActions && typeof inputActions.setDraft === 'function'
        ? inputActions.setDraft
        : null

      const ready = Boolean(typeof enhance === 'function') && Boolean(setDraft) && Boolean(useInput)

      function flash(key, ms, suffix, suffixKey) {
        setStatus({ key: key, suffix: suffix || '', suffixKey: suffixKey || '' })
        window.clearTimeout(statusTimer.current)
        statusTimer.current = window.setTimeout(function () { setStatus(null) }, ms || 2200)
      }

      function statusText(value) {
        if (!value) return ''
        if (typeof value === 'string') return value
        return t(value.key) + (value.suffixKey ? t(value.suffixKey) : (value.suffix || ''))
      }

      function showHostError(message) {
        const notice = hostErrorNotice(message)
        if (notice.statusKey === 'cancelled') {
          flash('cancelled', 1800)
          return
        }
        if (notice.suffixKey) flash('failed', 3200, '', notice.suffixKey)
        else if (notice.detail) flash('failed', 3200, notice.detail)
        else flash('failed', 3200)
      }

      function applyEnhanced(text, previous, flag) {
        setDraft(text)
        // Keep what was replaced for a few seconds: the rewrite is the
        // plugin's guess, and a user who liked their own wording more must be
        // able to get it back without retyping it.
        setUndoText(previous)
        window.clearTimeout(undoTimer.current)
        undoTimer.current = window.setTimeout(function () { setUndoText('') }, UNDO_MS)
        if (flag === 'truncated') flash('doneTruncated', 3600)
        else if (flag === 'interrupted') flash('doneInterrupted', 3600)
        else flash('done', 1800)
      }

      function onClickUndo() {
        window.clearTimeout(undoTimer.current)
        const previous = undoText
        setUndoText('')
        setDraft(previous)
        flash('undone', 1800)
      }

      async function onClick() {
        const current = draftRef.current
        if (!current.trim()) {
          flash('empty')
          return
        }
        if (!ready) {
          flash('notReady')
          return
        }
        const jobId = 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
        const controller = new AbortController()
        abortRef.current = controller
        let stopPolling = function () {}
        setBusy(true)
        setStatus({ key: 'busy' })
        setPreview({ text: '', source: current, busy: true, reasoning: false, truncated: false, interrupted: false })
        stopPolling = pollJob(jobId, controller.signal, function (update) {
          setPreview(function (previous) {
            if (!previous) return previous
            return Object.assign({}, previous, {
              text: update.text,
              reasoning: update.reasoning,
            })
          })
        })
        try {
          const result = await enhance(current, controller.signal, jobId)
          if (controller.signal.aborted) {
            setPreview(null)
            flash('cancelled', 1800)
            return
          }
          if (!result || !result.ok) {
            setPreview(null)
            showHostError((result && result.error) || '')
            return
          }
          const enhanced = typeof result.text === 'string' ? result.text.trim() : ''
          if (!enhanced) {
            setPreview(null)
            flash('noText', 3200)
            return
          }
          setStatus(null)
          setPreview(function (previous) {
            return Object.assign({}, previous || {}, {
              text: enhanced,
              source: current,
              busy: false,
              reasoning: false,
              truncated: result.truncated === true,
              interrupted: result.interrupted === true,
            })
          })
        } catch (error) {
          setPreview(null)
          showHostError(error && error.message ? error.message : String(error))
        } finally {
          stopPolling()
          abortRef.current = null
          setBusy(false)
        }
      }

      function onClickCancel() {
        const controller = abortRef.current
        if (controller) controller.abort()
        setPreview(null)
        if (typeof cancel === 'function') {
          // Fire and forget: the abort above already stops the Client side, the
          // command tells the Host to stop generating (and stop paying tokens).
          void cancel()
        }
        flash('cancelled', 1800)
      }

      function onClickApply() {
        if (!preview) return
        const previous = draftRef.current
        const waiting = preview.text
        const flag = preview.truncated ? 'truncated' : preview.interrupted ? 'interrupted' : ''
        setPreview(null)
        applyEnhanced(waiting, previous, flag)
      }

      function onClickDiscard() {
        setPreview(null)
        flash('discarded', 1800)
      }

      shortcutRef.current = function () {
        if (!ready || busy || dialogOpen || preview) return false
        onClick()
        return true
      }

      React.useEffect(function () {
        function onKeyDown(event) {
          if (!event || event.repeat) return
          const key = String(event.key || '').toLowerCase()
          const modifier = event.ctrlKey || event.metaKey
          if (key !== 'e' || !modifier || !event.shiftKey || event.altKey) return
          if (shortcutRef.current && shortcutRef.current()) {
            if (typeof event.preventDefault === 'function') event.preventDefault()
          }
        }
        window.addEventListener('keydown', onKeyDown)
        return function () { window.removeEventListener('keydown', onKeyDown) }
      }, [])

      const statusLabel = statusText(status)
      let label = t('enhance')
      if (busy) label = t('busy')
      else if (statusLabel) label = statusLabel

      let tone = {}
      if (busy) tone = { opacity: 0.6, cursor: 'wait' }
      else if (status && (status.key === 'done' || status.key === 'doneTruncated' || status.key === 'doneInterrupted')) tone = { color: 'var(--dsw-alias-fg-success, #1a7f37)' }
      else if (status && status.key === 'failed') tone = { color: 'var(--dsw-alias-fg-danger, #c0392b)' }
      else if (!ready) tone = { color: 'var(--dsw-alias-fg-danger, #c0392b)' }

      const children = [
        h('button', {
          key: 'enhance',
          type: 'button',
          'aria-label': label,
          title: t('enhanceHint') + ' — ' + t('shortcutHint'),
          disabled: busy || !ready,
          onClick: onClick,
          style: Object.assign({}, baseStyle, tone),
        },
          h(SparklesIcon),
          h('span', null, label)
        ),
      ]
      if (busy) {
        children.push(h('button', {
          key: 'cancel',
          type: 'button',
          'aria-label': t('cancel'),
          title: t('cancelHint'),
          onClick: onClickCancel,
          style: Object.assign({}, baseStyle, { padding: '0 7px', fontSize: 11 }),
        }, t('cancel')))
      }
      if (undoText) {
        children.push(h('button', {
          key: 'undo',
          type: 'button',
          'aria-label': t('undo'),
          title: t('undo'),
          onClick: onClickUndo,
          style: Object.assign({}, baseStyle, { padding: '0 7px', fontSize: 11 }),
        }, t('undo')))
      }
      children.push(h('button', {
        key: 'settings',
        type: 'button',
        'aria-label': t('settings'),
        title: t('settingsHint'),
        onClick: function () { setDialogOpen(true) },
        style: Object.assign({}, baseStyle, { padding: '0 7px' }),
      }, h(GearIcon)))
      if (dialogOpen) {
        children.push(h(SettingsDialog, {
          key: 'dialog',
          t: t,
          onClose: function () { setDialogOpen(false) },
          onSaved: function () { flash('saved', 1600) },
        }))
      }
      if (preview) {
        children.push(h(PreviewDialog, {
          key: 'preview',
          t: t,
          preview: preview,
          draftChanged: currentDraft !== preview.source,
          onApply: onClickApply,
          onDiscard: onClickDiscard,
          onCancel: onClickCancel,
        }))
      }

      return h('span', {
        style: { display: 'inline-flex', alignItems: 'center', gap: 6 },
      }, children)
    }

    function resolveTranslator(ctx) {
      let bound
      let subscribe
      let getSnapshot
      try {
        const locale = typeof ctx.get === 'function'
          ? ctx.get('locale')
          : ctx && ctx.locale
        if (locale && typeof locale.register === 'function') {
          const register = function () { return locale.register(NS, STRINGS) }
          if (typeof ctx.effect === 'function') ctx.effect(register, 'prompt-enhancer: locale dictionary')
          else register()
        }
        if (locale && typeof locale.bind === 'function') bound = locale.bind(NS)
        if (locale && typeof locale.subscribe === 'function') {
          subscribe = function (listener) { return locale.subscribe(listener) }
        }
        if (locale && typeof locale.getSnapshot === 'function') {
          getSnapshot = function () { return locale.getSnapshot() }
        }
      } catch {
        // A host without the locale service keeps the built-in Chinese table.
      }
      return {
        t: makeT(bound, getSnapshot),
        subscribe: subscribe,
        getSnapshot: getSnapshot,
      }
    }

    return {
      inject: ['slots', 'remote', 'remote:commands', 'locale'],
      apply(ctx) {
        const translator = resolveTranslator(ctx)
        const t = translator.t
        // `conversation.input.left` is the interactive composer tool row.
        // It is session-scoped, so the button appears whenever there is a
        // real input box — including the new-session page, which gets a draft
        // session. The slot's inject factory receives sessionId and returns
        // plain callbacks that close over ctx.remote — the React component
        // receives only plain props plus the standard Session props.
        // Exactly one seat: `conversation.hero.options` also renders on the
        // new-session page, so registering both showed the button twice.
        function mount(slotName, id, order) {
          ctx.slots.inject(slotName, function () {
          return ctx.slots.register({
            name: slotName,
            id: id,
            order: order,
            locale: NS,
            inject: function (sessionId) {
              return {
                t: t,
                localeSubscribe: translator.subscribe,
                localeGetSnapshot: translator.getSnapshot,
                enhance: async function (text, signal, jobId) {
                  // One command line carries the whole draft; index.js decodes
                  // the base64 payload back to the exact original text.
                  const line = '/enhance '
                    + (jobId ? 'job:' + jobId + ' ' : '')
                    + encodeForCommand(String(text))
                  let answered
                  try {
                    answered = await ctx.remote.commands.execute(
                      sessionId,
                      line,
                      [],
                      signal
                    )
                  } catch (error) {
                    if (signal && signal.aborted) return { ok: false, error: 'aborted', aborted: true }
                    return { ok: false, error: error && error.message ? error.message : String(error) }
                  }
                  if (signal && signal.aborted) return { ok: false, error: 'aborted', aborted: true }
                  if (!answered || !answered.ok) {
                    const err = answered && answered.error ? answered.error : {}
                    return { ok: false, error: err.message || '命令执行失败' }
                  }
                  if (answered.value === undefined) {
                    return { ok: false, error: '增强命令未注册，请重启 DSH' }
                  }
                  const result = answered.value.result || answered.value
                  if (!result || result.kind !== 'success') {
                    return { ok: false, error: (result && result.text) || '增强失败' }
                  }
                  return {
                    ok: true,
                    text: typeof result.text === 'string' ? result.text : '',
                    truncated: result.truncated === true,
                    interrupted: result.interrupted === true,
                  }
                },
                cancel: async function () {
                  try {
                    await ctx.remote.commands.execute(sessionId, '/enhance __cancel__', [])
                  } catch {
                    // The Client already stopped waiting; a failed cancel
                    // command only means the Host keeps its watchdog.
                  }
                },
              }
            },
          }, function (props) {
            return h(EnhanceControl, props)
          })
          })
        }
        mount('conversation.input.left', 'prompt-enhancer-button', 50)
      },
    }
  },
})
