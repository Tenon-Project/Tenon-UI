import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, inject } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

const loadModuleMock = vi.fn(async () => ({ default: {} }))
const axiosGetMock = vi.fn()
const mergeLocaleMessageMock = vi.fn()
let capturedModuleCache: Record<string, any> | null = null
const authAdapterConfigFiles = [
  '../src/plugins/captcha/captcha-traditional/frontend/CaptchaTraditionalConfig.vue',
  '../src/plugins/captcha/captcha-hcaptcha/frontend/CaptchaHcaptchaConfig.vue',
  '../src/plugins/captcha/captcha-recaptcha/frontend/CaptchaRecaptchaConfig.vue',
  '../src/plugins/captcha/captcha-tencent/frontend/CaptchaTencentConfig.vue',
  '../src/plugins/captcha/captcha-turnstile/frontend/CaptchaTurnstileConfig.vue',
  '../src/plugins/oauth2/oauth2-github/frontend/OAuth2GitHubConfig.vue',
  '../src/plugins/oauth2/oauth2-google/frontend/OAuth2GoogleConfig.vue',
  '../src/plugins/oauth2/oauth2-microsoft/frontend/OAuth2MicrosoftConfig.vue',
].map((file) => resolve(process.cwd(), file))
const samplePluginFrontendFiles = [
  '../src/plugins/devtools/example_plugin/frontend/ExampleConfig.vue',
  '../src/plugins/test_plugin/frontend/TestDashboard.vue',
  '../src/plugins/test_plugin/frontend/TestWidget.vue',
].map((file) => resolve(process.cwd(), file))

vi.mock('vue3-sfc-loader', () => ({
  loadModule: loadModuleMock,
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: axiosGetMock,
  },
}))

vi.mock('@/shared/realtime/client', () => ({
  closeWebSocket: vi.fn(),
  createWebSocket: vi.fn(),
  getWebSocketBaseUrl: () => 'ws://localhost',
  withAccessToken: vi.fn(async (url: string) => url),
  withDownloadTicket: vi.fn(async (url: string) => `${url}${url.includes('?') ? '&' : '?'}download_ticket=test-ticket`),
  withWsTicket: vi.fn(async (url: string) => url),
}))

vi.mock('vue-i18n', () => ({
  useI18n: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: vi.fn(),
  useRouter: vi.fn(),
}))

vi.mock('@/i18n', () => ({
  DEFAULT_LOCALE: 'zh-CN',
  LOCALE_CHANGED_EVENT: 'tenon:locale-changed',
  getVuetifyLocale: () => 'zhHans',
  normalizeLocale: (locale: string) => locale || 'zh-CN',
  i18n: {
    global: {
      locale: { value: 'zh-CN' },
      mergeLocaleMessage: mergeLocaleMessageMock,
    },
  },
}))

describe('plugin runtime loader', () => {
  beforeEach(() => {
    vi.resetModules()
    capturedModuleCache = null
    document.head
      .querySelectorAll('[data-plugin-component], [data-plugin-module-style]')
      .forEach((element) => element.remove())
    loadModuleMock.mockClear()
    loadModuleMock.mockImplementation(async (...args: any[]) => {
      const options = args[1]
      capturedModuleCache = options.moduleCache
      return { default: {} }
    })
    axiosGetMock.mockReset()
    axiosGetMock.mockRejectedValue(new Error('missing plugin locale'))
    mergeLocaleMessageMock.mockReset()
  })

  it('uses the shared HTTP client instead of the legacy axios shim', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/shared/plugin-sdk/runtimeLoader.ts'), 'utf8')

    expect(source).toContain('from "@/shared/api/http"')
    expect(source).not.toContain('from "@/scripts/utils/axios"')
  })

  it('does not unwrap legacy double data envelopes for component catalogs', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/shared/plugin-sdk/runtimeLoader.ts'), 'utf8')

    expect(source).not.toContain('response?.data?.data')
  })

  it('supports declared host dependencies used by plugin UI', async () => {
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'AIChatPage.vue', {
      frontend_dependencies: ['vue-i18n', 'vue-router'],
    })

    const options = (loadModuleMock.mock.calls[0] as any[])[1]
    expect(options.moduleCache.vue).toBeTruthy()
    expect(options.moduleCache['vue-i18n']).toBeTruthy()
    expect(options.moduleCache['vue-router']).toBeTruthy()
  }, 30000)

  it('merges plugin locale messages before loading SFCs', async () => {
    axiosGetMock.mockResolvedValueOnce({
      data: {
        agent_core: {
          chat: { title: 'AI助手' },
        },
      },
    })
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'AgentChatDock.vue')

    expect(axiosGetMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/plugins/example-agent/static/i18n/zh-CN.json'),
      { responseType: 'json' },
    )
    expect(mergeLocaleMessageMock).toHaveBeenCalledWith('zh-CN', {
      agent_core: {
        chat: { title: 'AI助手' },
      },
    })
    expect(loadModuleMock).toHaveBeenCalled()
  })

  it('re-merges plugin messages when the host switches locale within the session', async () => {
    axiosGetMock.mockResolvedValueOnce({
      data: { agent_core: { chat: { title: 'AI助手' } } },
    })
    const { loadPluginVueComponent, refreshPluginI18nOnLocaleChange } = await import('@/shared/plugin-sdk/runtimeLoader')
    const { i18n } = await import('@/i18n')

    // 组件在 zh-CN 下首次加载：只拉取默认语言包
    await loadPluginVueComponent('example-agent', 'AgentChatDock.vue', {
      i18n_locales: ['zh-CN', 'en'],
    })
    expect(axiosGetMock).toHaveBeenCalledTimes(1)
    expect(mergeLocaleMessageMock).toHaveBeenCalledWith('zh-CN', expect.anything())

    // 会话内切换到英文（不整页刷新）：宿主语言包是内置的，但插件语言包必须补拉 en
    const localeRef = i18n.global.locale as { value: string }
    const previousLocale = localeRef.value
    localeRef.value = 'en'
    try {
      axiosGetMock.mockResolvedValueOnce({
        data: { agent_core: { chat: { title: 'AI Assistant' } } },
      })
      refreshPluginI18nOnLocaleChange()
      await flushPromises()

      expect(axiosGetMock).toHaveBeenCalledTimes(2)
      expect(axiosGetMock).toHaveBeenLastCalledWith(
        expect.stringContaining('/api/plugins/example-agent/static/i18n/en.json'),
        { responseType: 'json' },
      )
      expect(mergeLocaleMessageMock).toHaveBeenCalledWith('en', {
        agent_core: { chat: { title: 'AI Assistant' } },
      })

      // 全程只应有 zh-CN 与 en 两个语言包请求（未登记插件不被补拉）
      const i18nFetches = axiosGetMock.mock.calls.filter(([url]) => String(url).includes('i18n/'))
      expect(i18nFetches).toHaveLength(2)
    } finally {
      localeRef.value = previousLocale
    }
  })

  it('retries a failed plugin locale fetch after the host switches locale', async () => {
    // 默认 mock 为拒绝（beforeEach）：首次加载时 zh-CN 语言包拉取失败
    const { loadPluginVueComponent, refreshPluginI18nOnLocaleChange } = await import('@/shared/plugin-sdk/runtimeLoader')
    const { i18n } = await import('@/i18n')

    await loadPluginVueComponent('example-agent', 'AgentChatDock.vue', {
      i18n_locales: ['zh-CN', 'en'],
    })
    // 失败的语言包不得缓存：此时应只有 1 次（失败的）请求且未合并
    expect(mergeLocaleMessageMock).not.toHaveBeenCalled()

    // 服务恢复后再次触发补合并：zh-CN 必须被重新拉取而不是命中失败缓存
    const localeRef = i18n.global.locale as { value: string }
    const previousLocale = localeRef.value
    localeRef.value = 'en'
    try {
      axiosGetMock.mockResolvedValueOnce({
        data: { agent_core: { chat: { title: 'AI助手' } } },
      })
      axiosGetMock.mockResolvedValueOnce({
        data: { agent_core: { chat: { title: 'AI Assistant' } } },
      })
      refreshPluginI18nOnLocaleChange()
      await flushPromises()

      const i18nFetches = axiosGetMock.mock.calls.filter(([url]) => String(url).includes('i18n/'))
      expect(i18nFetches).toHaveLength(3)
      // 失败的 zh-CN 被重新拉取并成功合并
      expect(mergeLocaleMessageMock).toHaveBeenCalledWith('zh-CN', {
        agent_core: { chat: { title: 'AI助手' } },
      })
      expect(mergeLocaleMessageMock).toHaveBeenCalledWith('en', {
        agent_core: { chat: { title: 'AI Assistant' } },
      })
    } finally {
      localeRef.value = previousLocale
    }
  })

  it('does not request locale files when the component declares none', async () => {
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('fixture-minimal', 'DashboardWidget.vue', {
      i18n_locales: [],
    })

    expect(axiosGetMock).not.toHaveBeenCalled()
    expect(loadModuleMock).toHaveBeenCalled()
  })

  it('does not request locale files when dashboard metadata declares none in camel case', async () => {
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('fixture-camel-case', 'DashboardWidget.vue', {
      i18nLocales: [],
    } as any)

    expect(axiosGetMock).not.toHaveBeenCalled()
    expect(loadModuleMock).toHaveBeenCalled()
  })

  it('rejects undeclared unsupported host dependencies', async () => {
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await expect(
      loadPluginVueComponent('example-agent', 'AIChatPage.vue', {
        frontend_dependencies: ['unsupported-host-module'],
      }),
    ).rejects.toThrow('插件声明了不支持的前端依赖')
  })

  it('keeps the scoped axios wrapper even when axios is declared as a frontend dependency', async () => {
    axiosGetMock.mockResolvedValueOnce({
      data: {
        agent_core: {
          chat: { title: 'AI助手' },
        },
      },
    })
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'AgentChatDock.vue', {
      frontend_dependencies: ['axios'],
    })

    expect(capturedModuleCache?.axios).toBeTruthy()
    axiosGetMock.mockClear()
    axiosGetMock.mockResolvedValueOnce({
      status: 1,
      data: { ok: true },
    })

    await capturedModuleCache!.axios.get('/config')

    expect(axiosGetMock).toHaveBeenLastCalledWith('/api/plugins/example-agent/config', {
      signal: expect.any(AbortSignal),
    })
    const { handlePluginRevokedEvent } = await import('@/shared/plugin-sdk/runtimeSync')
    let finish!: () => void
    axiosGetMock.mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ status: 1, data: {} })
    }))
    const pending = capturedModuleCache!.axios.get('/config')
    const signal = axiosGetMock.mock.calls.at(-1)![1].signal as AbortSignal
    expect(signal.aborted).toBe(false)
    handlePluginRevokedEvent({ reason: 'plugin_disabled', pluginId: 'example-agent' })
    expect(signal.aborted).toBe(true)
    finish()
    await pending
  })

  it('provides realtimeClient to loaded plugin components', async () => {
    let injectedRealtimeClient: any = null
    loadModuleMock.mockResolvedValueOnce(defineComponent({
      setup() {
        injectedRealtimeClient = inject('realtimeClient')
        return () => h('div', { class: 'plugin-realtime-test' }, 'ok')
      },
    }) as any)
    axiosGetMock.mockResolvedValueOnce({
      data: {
        agent_core: {
          chat: { title: 'AI助手' },
        },
      },
    })
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    const component = await loadPluginVueComponent('example-agent', 'AgentChatDock.vue')
    mount(component)
    await flushPromises()

    expect(injectedRealtimeClient).toBeTruthy()
    expect(typeof injectedRealtimeClient.createWebSocket).toBe('function')
    expect(typeof injectedRealtimeClient.getWebSocketBaseUrl).toBe('function')
    expect(typeof injectedRealtimeClient.getPluginWebSocketUrl).toBe('function')
    expect(injectedRealtimeClient.getPluginWebSocketUrl('/chat/session-1')).toBe(
      `${injectedRealtimeClient.getWebSocketBaseUrl()}/api/plugins/example-agent/ws/chat/session-1`,
    )
  })

  it('provides a lazy plugin frontend host to loaded components', async () => {
    let injectedFrontendHost: any = null
    loadModuleMock.mockResolvedValueOnce(defineComponent({
      setup() {
        injectedFrontendHost = inject('pluginFrontendHost')
        return () => h('div', { class: 'plugin-frontend-host-test' }, 'ok')
      },
    }) as any)
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    const component = await loadPluginVueComponent('example-agent', 'AgentChatDock.vue', {
      i18n_locales: [],
    })
    mount(component)
    await flushPromises()

    expect(injectedFrontendHost).toBeTruthy()
    expect(typeof injectedFrontendHost.listComponents).toBe('function')
    expect(typeof injectedFrontendHost.loadComponent).toBe('function')
  })

  it('loads and caches custom component catalogs without fetching component source', async () => {
    axiosGetMock.mockResolvedValueOnce({
      data: [{
        plugin_id: 'agent-ops-module',
        component_type: 'agent_tool_card',
        entry_file: 'tools/NodeListToolCard.vue',
      }],
    })
    const { listPluginFrontendComponents } = await import('@/shared/plugin-sdk/runtimeLoader')

    const first = await listPluginFrontendComponents('agent_tool_card')
    const second = await listPluginFrontendComponents('agent_tool_card')

    expect(first).toEqual(second)
    expect(axiosGetMock).toHaveBeenCalledTimes(1)
    expect(axiosGetMock).toHaveBeenCalledWith('/api/plugins/components', {
      params: { placement: 'agent_tool_card' },
    })
    expect(loadModuleMock).not.toHaveBeenCalled()
  })

  it('ignores legacy double data component catalog envelopes', async () => {
    axiosGetMock.mockResolvedValueOnce({
      data: {
        status: 1,
        data: [{
          plugin_id: 'legacy',
          component_type: 'agent_tool_card',
          entry_file: 'tools/Legacy.vue',
        }],
      },
    })
    const { listPluginFrontendComponents } = await import('@/shared/plugin-sdk/runtimeLoader')

    const components = await listPluginFrontendComponents('agent_tool_card_legacy')

    expect(components).toEqual([])
  })

  it('preloadPluginStaticText warms shared files and dedupes identical paths', async () => {
    axiosGetMock.mockResolvedValue('<template><div>shell</div></template>')
    const { preloadPluginStaticText } = await import('@/shared/plugin-sdk/runtimeLoader')

    await preloadPluginStaticText('agent-ops-module', [
      'tools/ToolCardShell.vue',
      'tools/toolCardUtils.ts',
    ])

    // 预热发起两次静态文件请求
    const staticCallsAfterWarmup = axiosGetMock.mock.calls.filter(([url]) => typeof url === 'string' && url.includes('/static/'))
    expect(staticCallsAfterWarmup.length).toBe(2)

    // 再次预热相同路径应命中缓存，不再发起新请求
    await preloadPluginStaticText('agent-ops-module', ['tools/ToolCardShell.vue'])
    const staticCallsFinal = axiosGetMock.mock.calls.filter(([url]) => typeof url === 'string' && url.includes('/static/'))
    expect(staticCallsFinal.length).toBe(2)
  })

  it('preloadPluginStaticText swallows errors without throwing', async () => {
    axiosGetMock.mockRejectedValueOnce(new Error('network down'))
    const { preloadPluginStaticText } = await import('@/shared/plugin-sdk/runtimeLoader')

    // 即使某个文件加载失败也不应抛出
    await expect(preloadPluginStaticText('example-agent', ['components/tools/GenericToolCard.vue'])).resolves.toBeDefined()
  })

  it('loads plugin SFC source through the authenticated static API', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      await options.getFile('./AIChatPage.vue')
      return { default: {} }
    })
    axiosGetMock.mockResolvedValueOnce('<template><div /></template>')
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'AIChatPage.vue', {
      i18n_locales: [],
    })

    const requestedUrl = axiosGetMock.mock.calls[0]?.[0]
    expect(requestedUrl).toContain('/api/plugins/example-agent/static/AIChatPage.vue?')
    expect(requestedUrl).toContain('_plugin_v=')
    expect(requestedUrl).not.toContain('download_ticket=')
    expect(axiosGetMock).toHaveBeenCalledWith(requestedUrl, { responseType: 'text' })
  })

  it('loads nested plugin SFC dependencies from the plugin static root', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      await options.getFile('components/ChatWindow.vue')
      return { default: {} }
    })
    axiosGetMock.mockResolvedValueOnce('<template><div /></template>')
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'AIChatPage.vue', {
      i18n_locales: [],
    })

    const requestedUrl = axiosGetMock.mock.calls[0]?.[0]
    expect(requestedUrl).toContain('/api/plugins/example-agent/static/components/ChatWindow.vue?')
    expect(requestedUrl).toContain('_plugin_v=')
    expect(requestedUrl).not.toContain('download_ticket=')
    expect(axiosGetMock).toHaveBeenCalledWith(requestedUrl, { responseType: 'text' })
  })

  it('deduplicates repeated plugin SFC static source fetches', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      await Promise.all([
        options.getFile('components/ChatWindow.vue'),
        options.getFile('./components/ChatWindow.vue'),
      ])
      return { default: {} }
    })
    axiosGetMock.mockResolvedValue('<template><div /></template>')
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'AIChatPage.vue', {
      i18n_locales: [],
    })

    expect(axiosGetMock).toHaveBeenCalledTimes(1)
  }, 15000)

  it('normalizes parent-directory plugin dependency paths inside the static root', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      await options.getFile('components/../utils/markdown.ts')
      return { default: {} }
    })
    axiosGetMock.mockResolvedValueOnce('export const renderMarkdown = () => ""')
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'components/ChatMessage.vue', {
      i18n_locales: [],
    })

    const requestedUrl = axiosGetMock.mock.calls[0]?.[0]
    expect(requestedUrl).toContain('/api/plugins/example-agent/static/utils/markdown.ts?')
    expect(requestedUrl).toContain('_plugin_v=')
    expect(requestedUrl).not.toContain('download_ticket=')
    expect(axiosGetMock).toHaveBeenCalledWith(requestedUrl, { responseType: 'text' })
  })

  it('rejects external URLs from plugin runtime dependency loading', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      await options.getFile('https://example.invalid/Remote.vue')
      return { default: {} }
    })
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await expect(loadPluginVueComponent('example-agent', 'AIChatPage.vue', {
      i18n_locales: [],
    })).rejects.toThrow('不允许加载外部前端资源')
    expect(axiosGetMock).not.toHaveBeenCalled()
  })

  it('rejects plugin runtime dependency paths that escape the plugin static root', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      await options.getFile('../../escape.vue')
      return { default: {} }
    })
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await expect(loadPluginVueComponent('example-agent', 'AIChatPage.vue', {
      i18n_locales: [],
    })).rejects.toThrow('路径不能越过根目录')
    expect(axiosGetMock).not.toHaveBeenCalled()
  })

  it('loads the same plugin component source only once', async () => {
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('agent-ops-module', 'tools/NodeListToolCard.vue', {
      i18n_locales: [],
    })
    await loadPluginVueComponent('agent-ops-module', 'tools/NodeListToolCard.vue', {
      i18n_locales: [],
    })

    expect(loadModuleMock).toHaveBeenCalledTimes(1)
  })

  it('reloads a plugin component when the frontend version changes', async () => {
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('sample-plugin', 'SampleConfigList.vue', {
      i18n_locales: [],
      frontend_version: 'v1',
    })
    await loadPluginVueComponent('sample-plugin', 'SampleConfigList.vue', {
      i18n_locales: [],
      frontend_version: 'v1',
    })
    await loadPluginVueComponent('sample-plugin', 'SampleConfigList.vue', {
      i18n_locales: [],
      frontend_version: 'v2',
    })

    expect(loadModuleMock).toHaveBeenCalledTimes(2)
  })

  it('keeps scoped styles from every SFC in a native component import tree', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      options.addStyle('.parent[data-v-parent] { color: red; }', 'data-v-parent')
      options.addStyle('.child[data-v-child] { color: blue; }', 'data-v-child')
      return { default: {} }
    })
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'AIChatPage.vue')

    const styles = Array
      .from(document.head.querySelectorAll('[data-plugin-component]'))
      .map((element) => element.textContent)
    expect(styles).toContain('.parent[data-v-parent] { color: red; }')
    expect(styles).toContain('.child[data-v-child] { color: blue; }')
  })

  it('loads CSS side-effect imports through the runtime module handler', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      const cssModule = await options.handleModule(
        '.css',
        async () => '.shared-rule { color: red; }',
        'components/shared.css',
      )
      expect(cssModule).toEqual({})
      return { default: {} }
    })
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'AIChatPage.vue')

    expect(document.head.querySelector(
      '[data-plugin-module-style="example-agent:components/shared.css"]',
    )?.textContent).toBe('.shared-rule { color: red; }')
  })

  it('removes plugin-owned styles when unloading plugin frontend assets', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      options.addStyle('.component-rule { color: red; }', 'data-v-component')
      await options.handleModule(
        '.css',
        async () => '.module-rule { color: blue; }',
        'components/shared.css',
      )
      return { default: {} }
    })
    const { loadPluginVueComponent, unloadPluginFrontend } = await import('@/shared/plugin-sdk/runtimeLoader')

    await loadPluginVueComponent('example-agent', 'AIChatPage.vue')
    expect(document.head.querySelectorAll('[data-plugin-component], [data-plugin-module-style]').length).toBe(2)

    unloadPluginFrontend('example-agent')

    expect(document.head.querySelectorAll('[data-plugin-component], [data-plugin-module-style]').length).toBe(0)
  })

  it('adds plugin context to SFC resource load failures', async () => {
    loadModuleMock.mockImplementationOnce(async (...args: any[]) => {
      const options = args[1]
      await options.getFile('./Missing.vue')
      return { default: {} }
    })
    axiosGetMock.mockResolvedValueOnce({
      data: {
        agent_core: {
          chat: { title: 'AI助手' },
        },
      },
    })
    axiosGetMock.mockRejectedValueOnce(new Error('network down'))
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await expect(loadPluginVueComponent('example-agent', 'AIChatPage.vue')).rejects.toThrow(
      '插件 example-agent 资源 AIChatPage.vue 加载失败: network down',
    )
  })

  it('rejects plugin-declared script assets', async () => {
    const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')

    await expect(
      loadPluginVueComponent('example-agent', 'AIChatPage.vue', {
        scripts: ['danger.js'],
      }),
    ).rejects.toThrow('不允许声明额外脚本资源')
    expect(loadModuleMock).not.toHaveBeenCalled()
  })

  it('keeps auth adapter config pages behind host security adapters', () => {
    for (const file of authAdapterConfigFiles) {
      const source = readFileSync(file, 'utf8')
      const relative = file.replace(`${process.cwd()}/../plugins/`, '')

      expect(source, relative).not.toMatch(/from\s+['"]axios['"]|import\s+axios/)
      expect(source, relative).not.toMatch(/\bfetch\s*\(/)
      expect(source, relative).not.toMatch(/new\s+WebSocket\s*\(/)
      expect(source, relative).toContain("inject('httpClient'")
      expect(source, relative).not.toContain('oauth2-core')
      expect(source, relative).not.toContain('captcha-core')
      expect(source, relative).not.toContain('2fa-core')
    }
  })

  it('keeps sample and test plugin frontends behind host HTTP adapters', () => {
    for (const file of samplePluginFrontendFiles) {
      const source = readFileSync(file, 'utf8')
      const relative = file.replace(`${process.cwd()}/../plugins/`, '')

      expect(source, relative).not.toMatch(/from\s+['"]axios['"]|import\s+axios/)
      expect(source, relative).not.toMatch(/\bfetch\s*\(/)
      expect(source, relative).not.toMatch(/new\s+WebSocket\s*\(/)
      expect(source, relative).toMatch(/inject\('httpClient'|inject:\s*\[['"]httpClient['"]\]/)
      expect(source, relative).not.toContain('/api/plugins/')
    }
  })
})
