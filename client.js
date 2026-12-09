/**
 * dsh-mac-power — Client half.
 *
 * Draws a small power capsule in the Session-header utilities cluster and
 * opens a panel that toggles this Mac between always-on, stay-awake,
 * everyday and power-saving behavior. Every change is a call to one of the
 * Host routes registered in index.js; the browser never runs shell commands.
 *
 * Only plain DOM, React from the browser module table, and `--dsw-alias-*`
 * theme tokens are used: no Harness Client package is imported.
 */
window.__ModuleLoader__.load({
  id: 'dsh-mac-power',
  factory(require) {
    'use strict'
    const React = require('react')
    const h = React.createElement

    /** Client namespace for localized copy. */
    const NS = 'dsh-mac-power'
    /** Slot the capsule occupies. */
    const SLOT = 'conversation.session.header.utilities'
    /** Host routes. */
    const ROUTES = {
      state: '/dsh-mac-power/state',
      apply: '/dsh-mac-power/apply',
      undo: '/dsh-mac-power/undo',
      baseline: '/dsh-mac-power/baseline',
      temp: '/dsh-mac-power/temp',
      shade: '/dsh-mac-power/shade',
      setup: '/dsh-mac-power/setup',
    }
    /** How often the capsule re-reads the state while the page is visible. */
    const POLL_MS = 15_000

    /** Display-sleep choices, in minutes; 0 means never. */
    const DISPLAY_CHOICES = [0, 1, 2, 5, 10, 15, 30]
    /** System-sleep choices, in minutes; 0 means never. */
    const SLEEP_CHOICES = [0, 5, 10, 15, 20, 30, 60]

    /** Fallback dictionary used when the locale service is unavailable. */
    const DICTS = {
      zh: {
        'mode.alwaysOn': '常亮',
        'mode.lidAwake': '不睡',
        'mode.daily': '日常',
        'mode.setup': '未授权',
        'mode.loading': '电源…',
        'chip.aria': '电源状态：{mode}。打开电源与睡眠设置。',
        'panel.title': '电源与睡眠',
        'panel.refresh': '刷新',
        'panel.close': '关闭',
        'panel.loading': '正在读取当前设置…',
        'status.heading': '当前状态',
        'status.source': '供电',
        'status.ac': '电源适配器',
        'status.battery': '电池',
        'status.display': '熄屏',
        'status.sleep': '系统睡眠',
        'status.lid': '合盖',
        'status.never': '从不',
        'status.minutes': '{n} 分钟',
        'status.lidAwake': '保持运行',
        'status.lidSleep': '正常睡眠',
        'status.batteryDiff': '电池时：{display} / {sleep}',
        'shade.title': '合盖黑屏',
        'shade.hint': '关闭后合盖不再遮挡画面，远程控制可正常操作；系统仍保持运行',
        'note.lidAwake': '合盖后系统继续运行、屏幕关闭。该设置重启后仍保留；用「撤销」或「日常」可恢复。',
        'presets.title': '预设',
        'preset.alwaysOn': '常亮',
        'preset.alwaysOn.hint': '屏幕不熄 · 系统不睡 · 合盖运行',
        'preset.daily': '日常',
        'preset.daily.hint': '5 分钟熄屏 · 10 分钟睡眠',
        'preset.saver': '省电',
        'preset.saver.hint': '2 分钟熄屏 · 5 分钟睡眠',
        'detail.title': '精细调节',
        'detail.display': '多久熄屏',
        'detail.sleep': '多久进入睡眠',
        'detail.lid': '合盖后',
        'detail.lid.open': '保持运行',
        'detail.lid.sleep': '进入睡眠',
        'detail.applying': '正在应用…',
        'temp.title': '临时保持唤醒',
        'temp.30': '30 分钟',
        'temp.60': '1 小时',
        'temp.120': '2 小时',
        'temp.cancel': '取消',
        'temp.remaining': '剩余 {time}',
        'temp.hint': '不改动系统设置；合盖是否睡眠取决于上面的合盖设置',
        'actions.undo': '撤销上次修改',
        'actions.saveBaseline': '存为基准',
        'actions.restoreBaseline': '恢复基准',
        'setup.title': '需要一次性授权',
        'setup.body': '修改睡眠设置需要管理员权限。点下面按钮安装一个受限助手，macOS 会弹窗让你输入密码；之后不再询问。',
        'setup.button': '安装并授权',
        'setup.waiting': '等待授权…',
        'error.title': '操作失败',
        'error.helper': '授权助手尚未安装，请先完成一次性授权。',
        'error.cancelled': '已取消授权。',
        'error.invalid': '参数不合法。',
        'error.state': '无法读取当前电源状态。',
        'error.setup': '授权组件安装失败。',
        'error.generic': '操作失败。',
        'foot.hint': '设置立即生效',
      },
      en: {
        'mode.alwaysOn': 'Always on',
        'mode.lidAwake': 'Awake',
        'mode.daily': 'Daily',
        'mode.setup': 'Not set up',
        'mode.loading': 'Power…',
        'chip.aria': 'Power state: {mode}. Open power and sleep settings.',
        'panel.title': 'Power & sleep',
        'panel.refresh': 'Refresh',
        'panel.close': 'Close',
        'panel.loading': 'Reading the current settings…',
        'status.heading': 'Current state',
        'status.source': 'Power',
        'status.ac': 'Power adapter',
        'status.battery': 'Battery',
        'status.display': 'Display off',
        'status.sleep': 'System sleep',
        'status.lid': 'Lid closed',
        'status.never': 'Never',
        'status.minutes': '{n} min',
        'status.lidAwake': 'Keep running',
        'status.lidSleep': 'Sleep',
        'status.batteryDiff': 'On battery: {display} / {sleep}',
        'shade.title': 'Lid-close blackout',
        'shade.hint': 'When off, a closed lid leaves the screen visible for remote control; the Mac stays awake',
        'note.lidAwake': 'With the lid closed the Mac keeps running and the screen stays off. This survives a restart; use Undo or Daily to revert.',
        'presets.title': 'Presets',
        'preset.alwaysOn': 'Always on',
        'preset.alwaysOn.hint': 'Display on · never sleep · lid open works',
        'preset.daily': 'Daily',
        'preset.daily.hint': 'Display off after 5 min · sleep after 10',
        'preset.saver': 'Power saver',
        'preset.saver.hint': 'Display off after 2 min · sleep after 5',
        'detail.title': 'Fine tuning',
        'detail.display': 'Turn display off after',
        'detail.sleep': 'Start system sleep after',
        'detail.lid': 'When the lid closes',
        'detail.lid.open': 'Keep running',
        'detail.lid.sleep': 'Sleep',
        'detail.applying': 'Applying…',
        'temp.title': 'Stay awake temporarily',
        'temp.30': '30 min',
        'temp.60': '1 hour',
        'temp.120': '2 hours',
        'temp.cancel': 'Cancel',
        'temp.remaining': '{time} left',
        'temp.hint': 'Does not change system settings; lid-close sleep follows the lid setting above',
        'actions.undo': 'Undo last change',
        'actions.saveBaseline': 'Save as baseline',
        'actions.restoreBaseline': 'Restore baseline',
        'setup.title': 'One-time authorization needed',
        'setup.body': 'Changing sleep settings needs administrator rights. Install a restricted helper below; macOS asks for your password once, then never again.',
        'setup.button': 'Install & authorize',
        'setup.waiting': 'Waiting for authorization…',
        'error.title': 'Action failed',
        'error.helper': 'The privileged helper is not installed yet. Complete the one-time setup first.',
        'error.cancelled': 'Authorization was cancelled.',
        'error.invalid': 'Invalid parameters.',
        'error.state': 'Could not read the current power state.',
        'error.setup': 'The helper installer failed.',
        'error.generic': 'The action failed.',
        'foot.hint': 'Changes apply immediately',
      },
    }

    /**
     * Read one dictionary entry without the locale service.
     * @param {string} key - dictionary key.
     * @param {Record<string, unknown>} [params] - `{name}` placeholders.
     * @returns {string} localized text, or the key itself.
     */
    function fallbackText(key, params) {
      const language = typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '') ? 'zh' : 'en'
      const template = (DICTS[language] && DICTS[language][key]) || DICTS.en[key] || key
      if (!params) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
    }

    /**
     * One localized failure, with a stable code for the panel to branch on.
     * @param {string} code - failure code from the Host.
     * @param {string} message - diagnostic text.
     * @returns {Error} the coded error.
     */
    function coded(code, message) {
      const error = new Error(message)
      error.code = code
      return error
    }

    /**
     * Call one Host route.
     * @param {string} route - route path.
     * @param {object} [body] - POST body; omitted for GET.
     * @returns {Promise<object>} the route payload.
     */
    async function api(route, body) {
      const options =
        body === undefined
          ? { method: 'GET', headers: { Accept: 'application/json' } }
          : { method: 'POST', headers: { Accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify(body) }
      let response
      try {
        response = await fetch(route, options)
      } catch (error) {
        throw coded('network', String((error && error.message) || error))
      }
      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }
      if (!response.ok || data === null || typeof data !== 'object' || data.ok !== true) {
        const code = data !== null && typeof data.code === 'string' ? data.code : `http-${response.status}`
        const message = data !== null && typeof data.error === 'string' ? data.error : `HTTP ${response.status}`
        throw coded(code, message)
      }
      return data
    }

    /**
     * Classify the current state for the capsule and the preset highlight.
     * @param {any} state - Host state payload.
     * @returns {string} mode key.
     */
    function modeOf(state) {
      if (state === null || state === undefined) return 'loading'
      if (state.helper !== true) return 'setup'
      const ac = state.ac || {}
      const displayNever = ac.displaysleep === 0
      const systemNever = ac.sleep === 0
      if (state.disablesleep === 1 && displayNever && systemNever) return 'alwaysOn'
      if (state.disablesleep === 1 || systemNever) return 'lidAwake'
      return 'daily'
    }

    /**
     * Format a sleep/display value in minutes; 0 means never.
     * @param {(key: string, params?: Record<string, unknown>) => string} t - bound translate.
     * @param {number} minutes - value from the Host.
     * @returns {string} display text.
     */
    function durationText(t, minutes) {
      return minutes === 0 ? t('status.never') : t('status.minutes', { n: minutes })
    }

    /**
     * Remaining time as m:ss or h:mm:ss.
     * @param {number} ms - milliseconds left.
     * @returns {string} clock text.
     */
    function formatRemaining(ms) {
      const total = Math.max(0, Math.ceil(ms / 1000))
      const hours = Math.floor(total / 3600)
      const minutes = Math.floor((total % 3600) / 60)
      const seconds = total % 60
      const pad = (value) => String(value).padStart(2, '0')
      return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`
    }

    /**
     * Poll the Host state while the page is visible.
     * @returns {{ state: any, error: Error | null, loading: boolean, refresh: () => void, setState: (next: any) => void }}
     */
    function usePower() {
      const [state, setState] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const sequence = React.useRef(0)

      const refresh = React.useCallback(async () => {
        const id = ++sequence.current
        try {
          const data = await api(ROUTES.state)
          if (id !== sequence.current) return
          setState(data.state)
          setError(null)
        } catch (failure) {
          if (id !== sequence.current) return
          setError(failure)
        } finally {
          if (id === sequence.current) setLoading(false)
        }
      }, [])

      React.useEffect(() => {
        refresh()
        const timer = setInterval(() => {
          if (typeof document === 'undefined' || document.hidden) return
          refresh()
        }, POLL_MS)
        const onVisible = () => {
          if (typeof document === 'undefined' || document.hidden) return
          refresh()
        }
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)
        return () => {
          clearInterval(timer)
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
        }
      }, [refresh])

      return { state, error, loading, refresh, setState }
    }

    /**
     * Refresh glyph drawn with the inherited text color.
     * @returns {any} the SVG element.
     */
    function RefreshIcon() {
      return h(
        'svg',
        {
          width: 14,
          height: 14,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('path', { d: 'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }),
        h('path', { d: 'M3 3v5h5' }),
        h('path', { d: 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16' }),
        h('path', { d: 'M16 16h5v5' }),
      )
    }

    /**
     * One preset button.
     * @param {{ label: string, hint: string, active: boolean, disabled: boolean, onClick: () => void }} props - preset inputs.
     * @returns {any} the button.
     */
    function PresetButton(props) {
      return h(
        'button',
        {
          type: 'button',
          className: 'dsh-mp-preset',
          'aria-pressed': props.active,
          'data-active': props.active ? 'true' : 'false',
          disabled: props.disabled,
          onClick: props.onClick,
        },
        h('span', { className: 'dsh-mp-preset-label' }, props.label),
        h('span', { className: 'dsh-mp-preset-hint' }, props.hint),
      )
    }

    /**
     * The Session-header capsule plus its anchored panel.
     * @param {{ t?: (key: string, params?: Record<string, unknown>) => string }} props - slot props.
     * @returns {any} the capsule.
     */
    function PowerChip(props) {
      const t = typeof props.t === 'function' ? props.t : fallbackText
      const power = usePower()
      const [open, setOpen] = React.useState(false)
      const [anchor, setAnchor] = React.useState(null)
      const rootRef = React.useRef(null)

      const measure = React.useCallback(() => {
        const element = rootRef.current
        if (!element) return
        const rect = element.getBoundingClientRect()
        if (rect.width === 0 && rect.height === 0) return
        const viewportHeight = typeof window === 'undefined' ? 0 : window.innerHeight
        const viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth
        setAnchor({
          top: rect.bottom + 6,
          right: Math.max(8, viewportWidth - rect.right),
          maxHeight: Math.max(180, viewportHeight - rect.bottom - 18),
        })
      }, [])

      React.useEffect(() => {
        if (!open) return undefined
        measure()
        const onPointerDown = (event) => {
          const element = rootRef.current
          if (element !== null && !element.contains(event.target)) setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setOpen(false)
        }
        const onLayout = () => measure()
        document.addEventListener('mousedown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown)
        window.addEventListener('resize', onLayout)
        document.addEventListener('scroll', onLayout, true)
        return () => {
          document.removeEventListener('mousedown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown)
          window.removeEventListener('resize', onLayout)
          document.removeEventListener('scroll', onLayout, true)
        }
      }, [open, measure])

      const mode = modeOf(power.state)
      const label =
        mode === 'loading'
          ? t('mode.loading')
          : mode === 'setup'
            ? t('mode.setup')
            : t(`mode.${mode}`)
      const dotStatus =
        mode === 'alwaysOn' ? 'on' : mode === 'lidAwake' ? 'awake' : mode === 'setup' ? 'warn' : mode === 'daily' ? 'daily' : 'idle'
      const ariaLabel = t('chip.aria', { mode: label })

      return h(
        'div',
        { className: 'dsh-mp-root', ref: rootRef },
        h(
          'button',
          {
            type: 'button',
            className: 'dsh-mp-chip',
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-label': ariaLabel,
            title: ariaLabel,
            onClick: () => {
              if (open) {
                setOpen(false)
                return
              }
              measure()
              setOpen(true)
              power.refresh()
            },
          },
          h('span', { className: 'dsh-mp-dot', 'data-status': dotStatus }),
          h('span', { className: 'dsh-mp-chip-value' }, label),
        ),
        open
          ? h(PowerPanel, {
              t,
              power,
              anchor,
              onClose: () => setOpen(false),
            })
          : null,
      )
    }

    /**
     * The anchored control panel.
     * @param {{
     *   t: (key: string, params?: Record<string, unknown>) => string,
     *   power: ReturnType<typeof usePower>,
     *   anchor: { top: number, right: number, maxHeight: number } | null,
     *   onClose: () => void,
     * }} props - panel inputs.
     * @returns {any} the panel.
     */
    function PowerPanel(props) {
      const { t, power, anchor, onClose } = props
      const { state, error, loading, refresh, setState } = power
      const [busy, setBusy] = React.useState(null)
      const [actionError, setActionError] = React.useState(null)
      const tempUntil = state !== null && state.temp !== null ? state.temp.until : null
      const [, tick] = React.useReducer((value) => value + 1, 0)

      React.useEffect(() => {
        if (tempUntil === null) return undefined
        const timer = setInterval(tick, 1000)
        return () => clearInterval(timer)
      }, [tempUntil])

      /**
       * Run one action, showing its failure in the panel.
       * @param {string} name - action name for the busy state.
       * @param {() => Promise<void>} work - action body.
       */
      const run = async (name, work) => {
        if (busy !== null) return
        setBusy(name)
        setActionError(null)
        try {
          await work()
        } catch (failure) {
          setActionError(failure)
        } finally {
          setBusy(null)
        }
      }

      /**
       * POST a change and adopt the returned state.
       * @param {Record<string, number>} changes - pmset values.
       */
      const apply = (changes) =>
        run('apply', async () => {
          const data = await api(ROUTES.apply, { changes })
          setState(data.state)
        })

      /**
       * Run an action whose response carries fresh state.
       * @param {string} name - action name.
       * @param {string} route - route path.
       * @param {object} [body] - POST body.
       */
      const action = (name, route, body) =>
        run(name, async () => {
          const data = await api(route, body === undefined ? {} : body)
          setState(data.state)
        })

      const setup = () =>
        run('setup', async () => {
          const data = await api(ROUTES.setup, {})
          setState(data.state)
        })

      const setTemporary = (minutes) =>
        run(`temp-${minutes}`, async () => {
          const data = await api(ROUTES.temp, { minutes })
          setState(data.state)
        })

      const stateReady = state !== null && state.helper === true
      const hasState = state !== null
      const ac = hasState ? state.ac : { sleep: 0, displaysleep: 0 }
      const mode = hasState ? modeOf(state) : null
      const batteryDiff =
        hasState && (state.battery.sleep !== ac.sleep || state.battery.displaysleep !== ac.displaysleep)
          ? { display: state.battery.displaysleep, sleep: state.battery.sleep }
          : null
      const style = {
        top: anchor === null ? 56 : anchor.top,
        right: anchor === null ? 20 : anchor.right,
        maxHeight: anchor === null ? undefined : anchor.maxHeight,
      }

      /**
       * Options for a select, including the current value when it is unusual.
       * @param {number[]} choices - standard minutes.
       * @param {number} current - the live value.
       * @returns {number[]} the option list.
       */
      const optionsFor = (choices, current) =>
        choices.indexOf(current) === -1 ? [current, ...choices].sort((a, b) => a - b) : choices

      const errorText = (() => {
        const failure = actionError !== null ? actionError : error
        if (failure === null) return null
        const code = failure.code || 'generic'
        if (code === 'cancelled') return t('error.cancelled')
        if (code === 'helper') return t('error.helper')
        if (code === 'invalid') return t('error.invalid')
        if (code === 'state') return t('error.state')
        if (code === 'setup') return t('error.setup')
        if (code === 'network' || code.startsWith('http-')) return failure.message || t('error.generic')
        return failure.message || t('error.generic')
      })()

      return h(
        'div',
        { className: 'dsh-mp-panel', role: 'dialog', 'aria-label': t('panel.title'), style },
        h(
          'div',
          { className: 'dsh-mp-head' },
          h('span', { className: 'dsh-mp-title' }, t('panel.title')),
          h(
            'div',
            { className: 'dsh-mp-head-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'dsh-mp-icon',
                onClick: refresh,
                disabled: loading || busy !== null,
                title: t('panel.refresh'),
                'aria-label': t('panel.refresh'),
              },
              h(RefreshIcon),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dsh-mp-icon',
                onClick: onClose,
                title: t('panel.close'),
                'aria-label': t('panel.close'),
              },
              h('span', { className: 'dsh-mp-close', 'aria-hidden': true }, '×'),
            ),
          ),
        ),
        h(
          'div',
          { className: 'dsh-mp-body' },
          state === null && loading ? h('div', { className: 'dsh-mp-hint' }, t('panel.loading')) : null,

          errorText !== null
            ? h(
                'div',
                { className: 'dsh-mp-error', role: 'alert' },
                h('div', { className: 'dsh-mp-error-title' }, t('error.title')),
                h('div', { className: 'dsh-mp-error-text' }, errorText),
              )
            : null,

          state !== null && state.helper !== true
            ? h(
                'div',
                { className: 'dsh-mp-setup' },
                h('div', { className: 'dsh-mp-setup-title' }, t('setup.title')),
                h('div', { className: 'dsh-mp-setup-text' }, t('setup.body')),
                h(
                  'button',
                  { type: 'button', className: 'dsh-mp-primary', onClick: setup, disabled: busy !== null },
                  busy === 'setup' ? t('setup.waiting') : t('setup.button'),
                ),
              )
            : null,

          hasState
            ? h(
                'div',
                { className: 'dsh-mp-status' },
                h(
                  'div',
                  { className: 'dsh-mp-status-head' },
                  h('span', null, t('status.heading')),
                  h('span', { className: 'dsh-mp-status-mode' }, t(`mode.${mode}`)),
                ),
                h(
                  'div',
                  { className: 'dsh-mp-grid' },
                  h('span', { className: 'dsh-mp-grid-label' }, t('status.display')),
                  h('span', { className: 'dsh-mp-grid-value' }, durationText(t, ac.displaysleep)),
                  h('span', { className: 'dsh-mp-grid-label' }, t('status.sleep')),
                  h('span', { className: 'dsh-mp-grid-value' }, durationText(t, ac.sleep)),
                  h('span', { className: 'dsh-mp-grid-label' }, t('status.lid')),
                  h(
                    'span',
                    { className: 'dsh-mp-grid-value' },
                    state.disablesleep === 1 ? t('status.lidAwake') : t('status.lidSleep'),
                  ),
                ),
                batteryDiff !== null
                  ? h(
                      'div',
                      { className: 'dsh-mp-status-note' },
                      t('status.batteryDiff', {
                        display: durationText(t, batteryDiff.display),
                        sleep: durationText(t, batteryDiff.sleep),
                      }),
                    )
                  : null,
                state.disablesleep === 1 ? h('div', { className: 'dsh-mp-note' }, t('note.lidAwake')) : null,
              )
            : null,

          hasState
            ? h(
                'div',
                { className: 'dsh-mp-toggle-row' },
                h(
                  'div',
                  { className: 'dsh-mp-toggle-text' },
                  h('span', { className: 'dsh-mp-field-label' }, t('shade.title')),
                  h('span', { className: 'dsh-mp-toggle-hint' }, t('shade.hint')),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-mp-switch',
                    role: 'switch',
                    'aria-checked': state.shade !== false,
                    'data-on': state.shade !== false ? 'true' : 'false',
                    title: t('shade.title'),
                    disabled: busy !== null,
                    onClick: () =>
                      run('shade', async () => {
                        const data = await api(ROUTES.shade, { enabled: state.shade === false })
                        setState(data.state)
                      }),
                  },
                  h('span', { className: 'dsh-mp-switch-knob' }),
                ),
              )
            : null,

          stateReady
            ? h(
                'div',
                { className: 'dsh-mp-section' },
                h('div', { className: 'dsh-mp-section-title' }, t('presets.title')),
                h(
                  'div',
                  { className: 'dsh-mp-presets' },
                  h(PresetButton, {
                    label: t('preset.alwaysOn'),
                    hint: t('preset.alwaysOn.hint'),
                    active: mode === 'alwaysOn',
                    disabled: busy !== null,
                    onClick: () => apply({ sleep: 0, displaysleep: 0, disablesleep: 1, powernap: 1 }),
                  }),
                  h(PresetButton, {
                    label: t('preset.daily'),
                    hint: t('preset.daily.hint'),
                    active: mode === 'daily' && ac.sleep === 10 && ac.displaysleep === 5,
                    disabled: busy !== null,
                    onClick: () => apply({ sleep: 10, displaysleep: 5, disablesleep: 0, powernap: 1 }),
                  }),
                  h(PresetButton, {
                    label: t('preset.saver'),
                    hint: t('preset.saver.hint'),
                    active: mode === 'daily' && ac.sleep === 5 && ac.displaysleep === 2,
                    disabled: busy !== null,
                    onClick: () => apply({ sleep: 5, displaysleep: 2, disablesleep: 0, powernap: 0 }),
                  }),
                ),
              )
            : null,

          stateReady
            ? h(
                'div',
                { className: 'dsh-mp-section' },
                h('div', { className: 'dsh-mp-section-title' }, t('detail.title')),
                h(
                  'label',
                  { className: 'dsh-mp-field' },
                  h('span', { className: 'dsh-mp-field-label' }, t('detail.display')),
                  h(
                    'select',
                    {
                      className: 'dsh-mp-select',
                      value: String(ac.displaysleep),
                      disabled: busy !== null,
                      onChange: (event) => apply({ displaysleep: Number(event.target.value) }),
                    },
                    optionsFor(DISPLAY_CHOICES, ac.displaysleep).map((value) =>
                      h('option', { value: String(value), key: String(value) }, durationText(t, value)),
                    ),
                  ),
                ),
                h(
                  'label',
                  { className: 'dsh-mp-field' },
                  h('span', { className: 'dsh-mp-field-label' }, t('detail.sleep')),
                  h(
                    'select',
                    {
                      className: 'dsh-mp-select',
                      value: String(ac.sleep),
                      disabled: busy !== null,
                      onChange: (event) => apply({ sleep: Number(event.target.value) }),
                    },
                    optionsFor(SLEEP_CHOICES, ac.sleep).map((value) =>
                      h('option', { value: String(value), key: String(value) }, durationText(t, value)),
                    ),
                  ),
                ),
                h(
                  'label',
                  { className: 'dsh-mp-field' },
                  h('span', { className: 'dsh-mp-field-label' }, t('detail.lid')),
                  h(
                    'select',
                    {
                      className: 'dsh-mp-select',
                      value: state.disablesleep === 1 ? 'open' : 'sleep',
                      disabled: busy !== null,
                      onChange: (event) => apply({ disablesleep: event.target.value === 'open' ? 1 : 0 }),
                    },
                    h('option', { value: 'sleep' }, t('detail.lid.sleep')),
                    h('option', { value: 'open' }, t('detail.lid.open')),
                  ),
                ),
                busy === 'apply' ? h('div', { className: 'dsh-mp-busy' }, t('detail.applying')) : null,
              )
            : null,

          stateReady
            ? h(
                'div',
                { className: 'dsh-mp-section' },
                h(
                  'div',
                  { className: 'dsh-mp-section-head' },
                  h('span', { className: 'dsh-mp-section-title' }, t('temp.title')),
                  state.temp !== null
                    ? h('span', { className: 'dsh-mp-temp-left' }, t('temp.remaining', { time: formatRemaining(state.temp.until - Date.now()) }))
                    : null,
                ),
                h(
                  'div',
                  { className: 'dsh-mp-temp-row' },
                  state.temp !== null
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-mp-ghost',
                          disabled: busy !== null,
                          onClick: () => setTemporary(0),
                        },
                        t('temp.cancel'),
                      )
                    : [30, 60, 120].map((minutes) =>
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'dsh-mp-ghost',
                            key: String(minutes),
                            disabled: busy !== null,
                            onClick: () => setTemporary(minutes),
                          },
                          t(`temp.${minutes}`),
                        ),
                      ),
                ),
                h('div', { className: 'dsh-mp-foot-hint' }, t('temp.hint')),
              )
            : null,

          stateReady
            ? h(
                'div',
                { className: 'dsh-mp-actions' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-mp-ghost',
                    disabled: busy !== null || state.hasPrevious !== true,
                    onClick: () => action('undo', ROUTES.undo),
                  },
                  t('actions.undo'),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-mp-ghost',
                    disabled: busy !== null,
                    onClick: () => action('baseline', ROUTES.baseline, { action: 'save' }),
                  },
                  t('actions.saveBaseline'),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-mp-ghost',
                    disabled: busy !== null || state.hasBaseline !== true,
                    onClick: () => action('baseline', ROUTES.baseline, { action: 'restore' }),
                  },
                  t('actions.restoreBaseline'),
                ),
              )
            : null,
        ),
        h(
          'div',
          { className: 'dsh-mp-panel-foot' },
          h('span', { className: 'dsh-mp-foot-hint' }, t('foot.hint')),
          state !== null && typeof state.ts === 'number'
            ? h('span', { className: 'dsh-mp-foot-hint' }, new Date(state.ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false }))
            : null,
        ),
      )
    }

    /** Stylesheet: theme tokens only, all classes under the plugin prefix. */
    const CSS = [
      '.dsh-mp-root{position:relative;display:inline-flex;align-items:center}',
      '.dsh-mp-chip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;',
      'border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.28));background:transparent;',
      'color:var(--dsw-alias-label-secondary,inherit);font-family:inherit;font-size:12px;line-height:1;font-weight:500;',
      'white-space:nowrap;cursor:pointer;transition:background 0.12s ease,color 0.12s ease}',
      '.dsh-mp-chip:hover,.dsh-mp-chip[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,0.12));',
      'color:var(--dsw-alias-label-primary,inherit)}',
      '.dsh-mp-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}',
      '.dsh-mp-dot{width:6px;height:6px;border-radius:50%;flex:none;background:var(--dsw-alias-state-idle-primary,#9aa0a6)}',
      '.dsh-mp-dot[data-status=on]{background:var(--dsw-alias-state-success-primary,#2ea043)}',
      '.dsh-mp-dot[data-status=awake]{background:var(--dsw-alias-brand-primary,#4d6bfe)}',
      '.dsh-mp-dot[data-status=warn]{background:var(--dsw-alias-state-warn-primary,#d97706)}',
      '.dsh-mp-panel{position:fixed;z-index:1000;box-sizing:border-box;width:332px;max-width:calc(100vw - 24px);',
      'display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:12px;overflow:auto;',
      'border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.28));background:var(--dsw-alias-bg-layer-2,#fff);',
      'box-shadow:var(--dsw-elevation-panel,0 8px 28px rgba(0,0,0,0.18));color:var(--dsw-alias-label-primary,inherit);',
      'font-family:inherit;font-size:12px;line-height:1.5;text-align:left}',
      '.dsh-mp-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.dsh-mp-title{font-size:13px;font-weight:600}',
      '.dsh-mp-head-actions{display:flex;align-items:center;gap:2px}',
      '.dsh-mp-icon{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;',
      'border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,inherit);cursor:pointer}',
      '.dsh-mp-icon:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,0.12))}',
      '.dsh-mp-icon:disabled{opacity:0.5;cursor:default}',
      '.dsh-mp-close{font-size:16px;line-height:1;margin-top:-1px}',
      '.dsh-mp-body{display:flex;flex-direction:column;gap:12px}',
      '.dsh-mp-status{display:flex;flex-direction:column;gap:6px;padding:9px 10px;border-radius:9px;',
      'background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,0.08))}',
      '.dsh-mp-status-head{display:flex;align-items:center;justify-content:space-between;gap:8px;',
      'color:var(--dsw-alias-label-tertiary,inherit);font-size:11px}',
      '.dsh-mp-status-mode{color:var(--dsw-alias-label-primary,inherit);font-weight:600}',
      '.dsh-mp-grid{display:grid;grid-template-columns:auto 1fr;gap:3px 12px}',
      '.dsh-mp-grid-label{color:var(--dsw-alias-label-tertiary,inherit)}',
      '.dsh-mp-grid-value{text-align:right;font-variant-numeric:tabular-nums;font-weight:500}',
      '.dsh-mp-status-note{font-size:11px;color:var(--dsw-alias-label-caption,inherit)}',
      '.dsh-mp-note{font-size:11px;line-height:1.45;color:var(--dsw-alias-label-secondary,inherit);',
      'padding-top:6px;border-top:0.5px solid var(--dsw-alias-border-l3,rgba(128,128,128,0.2))}',
      '.dsh-mp-section{display:flex;flex-direction:column;gap:6px}',
      '.dsh-mp-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}',
      '.dsh-mp-section-title{font-size:11px;font-weight:600;letter-spacing:0.02em;color:var(--dsw-alias-label-tertiary,inherit)}',
      '.dsh-mp-presets{display:grid;grid-template-columns:1fr 1fr;gap:6px}',
      '.dsh-mp-preset{display:flex;flex-direction:column;gap:2px;align-items:flex-start;padding:7px 8px;border-radius:8px;',
      'border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.28));background:transparent;color:inherit;',
      'font-family:inherit;text-align:left;cursor:pointer;transition:background 0.12s ease,border-color 0.12s ease}',
      '.dsh-mp-preset:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,0.12))}',
      '.dsh-mp-preset[data-active=true]{border-color:var(--dsw-alias-brand-primary,#4d6bfe);',
      'background:var(--dsw-alias-brand-tertiary,rgba(77,107,254,0.1))}',
      '.dsh-mp-preset:disabled{opacity:0.55;cursor:default}',
      '.dsh-mp-preset:nth-child(3):last-child{grid-column:1 / -1}',
      '.dsh-mp-preset-label{font-size:12px;font-weight:600}',
      '.dsh-mp-preset-hint{font-size:10.5px;line-height:1.35;color:var(--dsw-alias-label-tertiary,inherit)}',
      '.dsh-mp-field{display:flex;align-items:center;justify-content:space-between;gap:10px}',
      '.dsh-mp-field-label{color:var(--dsw-alias-label-secondary,inherit)}',
      '.dsh-mp-select{min-width:96px;height:24px;padding:0 4px;border-radius:6px;font-family:inherit;font-size:12px;',
      'color:var(--dsw-alias-label-primary,inherit);background:var(--dsw-alias-bg-layer-1,transparent);',
      'border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.28));cursor:pointer}',
      '.dsh-mp-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:1px}',
      '.dsh-mp-select:disabled{opacity:0.55;cursor:default}',
      '.dsh-mp-toggle-row{display:flex;align-items:center;justify-content:space-between;gap:10px;',
      'padding:9px 10px;border-radius:9px;background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,0.08))}',
      '.dsh-mp-toggle-text{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.dsh-mp-toggle-hint{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary,inherit)}',
      '.dsh-mp-switch{position:relative;flex:none;width:36px;height:20px;padding:0;border-radius:999px;cursor:pointer;',
      'border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.28));background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,0.18));',
      'transition:background 0.15s ease}',
      '.dsh-mp-switch[data-on=true]{background:var(--dsw-alias-brand-primary,#4d6bfe);border-color:transparent}',
      '.dsh-mp-switch:disabled{opacity:0.55;cursor:default}',
      '.dsh-mp-switch-knob{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;',
      'background:var(--dsw-alias-label-tertiary,#9aa0a6);transition:transform 0.15s ease,background 0.15s ease}',
      '.dsh-mp-switch[data-on=true] .dsh-mp-switch-knob{transform:translateX(16px);background:var(--dsw-alias-label-on-brand,#fff)}',
      '.dsh-mp-temp-row{display:flex;gap:6px;flex-wrap:wrap}',
      '.dsh-mp-temp-left{margin-left:auto;color:var(--dsw-alias-brand-primary,#4d6bfe);font-variant-numeric:tabular-nums}',
      '.dsh-mp-ghost{padding:3px 9px;border-radius:6px;font-family:inherit;font-size:11.5px;line-height:18px;cursor:pointer;',
      'border:0.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.28));background:transparent;color:inherit}',
      '.dsh-mp-ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,0.12))}',
      '.dsh-mp-ghost:disabled{opacity:0.45;cursor:default}',
      '.dsh-mp-actions{display:flex;gap:6px;flex-wrap:wrap;padding-top:8px;',
      'border-top:0.5px solid var(--dsw-alias-border-l3,rgba(128,128,128,0.2))}',
      '.dsh-mp-setup{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:9px;',
      'background:var(--dsw-alias-state-warn-tertiary,rgba(217,119,6,0.12))}',
      '.dsh-mp-setup-title{font-weight:600}',
      '.dsh-mp-setup-text{font-size:11.5px;color:var(--dsw-alias-label-secondary,inherit)}',
      '.dsh-mp-primary{align-self:flex-start;margin-top:2px;padding:4px 12px;border-radius:7px;font-family:inherit;',
      'font-size:12px;line-height:18px;font-weight:600;cursor:pointer;border:none;',
      'background:var(--dsw-alias-brand-primary,#4d6bfe);color:var(--dsw-alias-label-on-brand,#fff)}',
      '.dsh-mp-primary:hover:not(:disabled){opacity:0.9}',
      '.dsh-mp-primary:disabled{opacity:0.55;cursor:default}',
      '.dsh-mp-error{display:flex;flex-direction:column;gap:3px;padding:8px 10px;border-radius:8px;',
      'background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,0.08))}',
      '.dsh-mp-error-title{font-weight:600;color:var(--dsw-alias-label-error,#e5484d)}',
      '.dsh-mp-error-text{color:var(--dsw-alias-label-secondary,inherit);word-break:break-word}',
      '.dsh-mp-busy{font-size:11px;color:var(--dsw-alias-label-tertiary,inherit)}',
      '.dsh-mp-hint{color:var(--dsw-alias-label-secondary,inherit)}',
      '.dsh-mp-foot-hint{color:var(--dsw-alias-label-tertiary,inherit);font-size:11px}',
      '.dsh-mp-panel-foot{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    ].join('')

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const tag = document.createElement('style')
          tag.dataset.plugin = 'dsh-mac-power'
          tag.textContent = CSS
          document.head.appendChild(tag)
          return () => {
            tag.remove()
          }
        }, 'dsh-mac-power: capsule styles')

        ctx.effect(
          () =>
            ctx.locale.register(NS, {
              zh: DICTS.zh,
              en: DICTS.en,
            }),
          'dsh-mac-power: dictionaries',
        )

        ctx.slots.inject(SLOT, () =>
          ctx.slots.register(
            {
              name: SLOT,
              id: 'dsh-mac-power',
              order: 21,
              locale: NS,
            },
            PowerChip,
          ),
        )
      },
    }
  },
})
