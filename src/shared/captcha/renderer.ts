type CaptchaCallback = (value: string) => void
type CaptchaExtraCallback = (value: Record<string, string>) => void

export interface CaptchaChallenge {
  name?: string
  site_key?: string
  client_config?: Record<string, unknown>
}

export interface CaptchaRenderHandle {
  reset: () => void
}

interface CaptchaRendererDefinition {
  mode?: 'widget' | 'execute' | 'popup'
  global_object?: string
  render_method?: string
  ready_method?: string
  execute_method?: string
  show_method?: string
  cleanup_method?: string
  site_key_option?: string
  callback_option?: string
  expired_callback_option?: string
  error_callback_option?: string
  token_field?: string
  extra_fields?: Record<string, string>
  options?: Record<string, unknown>
  execute_options?: Record<string, unknown>
  success?: {
    field?: string
    equals?: unknown
  }
  constructor_args?: Array<'site_key' | 'callback' | 'options'>
  passive_label?: string
}

interface RenderCaptchaOptions {
  captcha: CaptchaChallenge
  containerId: string
  onToken: CaptchaCallback
  onExtra?: CaptchaExtraCallback
}

export function getCaptchaRenderer(challenge: CaptchaChallenge): CaptchaRendererDefinition | null {
  const renderer = challenge.client_config?.renderer
  if (!renderer || typeof renderer !== 'object') return null
  return renderer as CaptchaRendererDefinition
}

export async function renderCaptchaChallenge(options: RenderCaptchaOptions): Promise<CaptchaRenderHandle | null> {
  const renderer = getCaptchaRenderer(options.captcha)
  if (!renderer?.mode) return null

  const scriptUrl = String(options.captcha.client_config?.script_url || '').trim()
  if (scriptUrl) {
    await loadScript(scriptUrl)
  }

  if (renderer.mode === 'widget') {
    return renderWidgetCaptcha(options, renderer)
  }
  if (renderer.mode === 'execute') {
    return renderExecuteCaptcha(options, renderer)
  }
  if (renderer.mode === 'popup') {
    return renderPopupCaptcha(options, renderer)
  }
  return null
}

function renderWidgetCaptcha(options: RenderCaptchaOptions, renderer: CaptchaRendererDefinition): CaptchaRenderHandle | null {
  const container = document.getElementById(options.containerId)
  const target = resolveGlobalObject(renderer.global_object)
  const renderMethod = String(renderer.render_method || 'render')
  const render = target?.[renderMethod]
  if (!container || typeof render !== 'function') return null

  container.innerHTML = ''
  const widgetOptions = buildWidgetOptions(options, renderer)
  const widgetId = render.call(target, container, widgetOptions)
  return {
    reset: () => {
      const cleanup = renderer.cleanup_method ? target?.[renderer.cleanup_method] : null
      if (typeof cleanup === 'function') {
        cleanup.call(target, widgetId)
      }
    },
  }
}

function renderExecuteCaptcha(options: RenderCaptchaOptions, renderer: CaptchaRendererDefinition): CaptchaRenderHandle | null {
  const container = document.getElementById(options.containerId)
  const target = resolveGlobalObject(renderer.global_object)
  const executeMethod = String(renderer.execute_method || 'execute')
  const execute = target?.[executeMethod]
  if (!target || typeof execute !== 'function') return null

  if (container) {
    container.innerHTML = `<div class="captcha-passive">${escapeHtml(
      renderer.passive_label || `${options.captcha.name || 'Captcha'} verification is running`,
    )}</div>`
  }

  const run = () => {
    const result = execute.call(
      target,
      options.captcha.site_key || '',
      renderer.execute_options || {},
    )
    if (result?.then) {
      result.then((token: string) => options.onToken(String(token || '')))
    }
  }
  const readyMethod = renderer.ready_method ? target?.[renderer.ready_method] : null
  if (typeof readyMethod === 'function') {
    readyMethod.call(target, run)
  } else {
    run()
  }
  return { reset: () => undefined }
}

function renderPopupCaptcha(options: RenderCaptchaOptions, renderer: CaptchaRendererDefinition): CaptchaRenderHandle | null {
  const CaptchaConstructor = resolveGlobalObject(renderer.global_object) as unknown as { new(...args: unknown[]): Record<string, unknown> } | null
  if (!CaptchaConstructor || typeof CaptchaConstructor !== 'function') return null

  const callback = (response: Record<string, unknown>) => {
    if (!popupResponseSucceeded(response, renderer)) {
      options.onToken('')
      options.onExtra?.({})
      return
    }
    const tokenField = renderer.token_field || 'token'
    options.onToken(String(response?.[tokenField] || ''))
    options.onExtra?.(mapExtraFields(response, renderer.extra_fields || {}))
  }
  const instance = new CaptchaConstructor(...buildConstructorArgs(options, renderer, callback))
  const showMethod = renderer.show_method || 'show'
  if (typeof instance?.[showMethod] === 'function') {
    instance[showMethod]()
  }
  return {
    reset: () => undefined,
  }
}

function buildWidgetOptions(options: RenderCaptchaOptions, renderer: CaptchaRendererDefinition): Record<string, unknown> {
  const widgetOptions: Record<string, unknown> = { ...(renderer.options || {}) }
  widgetOptions[renderer.site_key_option || 'sitekey'] = options.captcha.site_key || ''
  widgetOptions[renderer.callback_option || 'callback'] = (token: string) => options.onToken(String(token || ''))

  const expiredOption = renderer.expired_callback_option
  if (expiredOption) {
    widgetOptions[expiredOption] = () => options.onToken('')
  }
  const errorOption = renderer.error_callback_option
  if (errorOption) {
    widgetOptions[errorOption] = () => options.onToken('')
  }
  return widgetOptions
}

function buildConstructorArgs(
  options: RenderCaptchaOptions,
  renderer: CaptchaRendererDefinition,
  callback: (response: Record<string, unknown>) => void,
): unknown[] {
  const configuredArgs = renderer.constructor_args || ['site_key', 'callback']
  return configuredArgs.map((arg) => {
    if (arg === 'site_key') return options.captcha.site_key || ''
    if (arg === 'callback') return callback
    if (arg === 'options') return renderer.options || {}
    return undefined
  })
}

function popupResponseSucceeded(response: Record<string, unknown>, renderer: CaptchaRendererDefinition): boolean {
  if (!renderer.success?.field) return true
  return response?.[renderer.success.field] === renderer.success.equals
}

function mapExtraFields(response: Record<string, unknown>, extraFields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(extraFields).map(([targetField, sourceField]) => [
      targetField,
      String(response?.[sourceField] || ''),
    ]),
  )
}

function resolveGlobalObject(path?: string): Record<string, unknown> | null {
  if (!path) return null
  const result = path.split('.').reduce<unknown>((current, part) => (current as Record<string, unknown>)?.[part], window as unknown)
  if (result && typeof result === 'object') return result as Record<string, unknown>
  if (typeof result === 'function') return result as unknown as Record<string, unknown>
  return null
}

export function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null
    if (existing) {
      if (existing.dataset.loaded === 'true') { resolve(); return }
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error(`captcha script load failed: ${src}`)), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.defer = true
    script.dataset.loading = 'true'
    script.onload = () => { script.dataset.loaded = 'true'; script.dataset.loading = 'false'; resolve() }
    script.onerror = () => reject(new Error(`captcha script load failed: ${src}`))
    document.head.appendChild(script)
  })
}

function escapeHtml(value: string): string {
  const div = document.createElement('div')
  div.textContent = value
  return div.innerHTML
}
