import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createVuetify } from 'vuetify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: httpMocks,
}))

import { pluginsModule } from '@/modules/plugins/manifest'
import {
  createPolicy,
  getPolicy,
  getRoute,
  isSafeGatewayExchangeUrl,
  issueTicket,
  listPolicies,
  listRoutes,
  patchPolicy,
  revokeRoute,
} from '@/shared/api/pluginGateway'
import GatewayAccess from '@/views/plugin/GatewayAccess.vue'

function makeTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'zh-CN',
    missingWarn: false,
    fallbackWarn: false,
    messages: {
      'zh-CN': {
        pluginGateway: {
          access: {
            verifyingTitle: '正在验证服务访问权限…',
            verifyingSubtitle: '请稍候',
            failedTitle: '无法完成服务访问授权',
            invalidIntent: '非法意图参数',
            intentExpired: '意图已过期',
            accessDenied: '无权访问',
            routeSyncing: '同步中',
            unsafeExchangeUrl: '兑换地址不安全',
            retry: '重试',
            backHome: '返回首页',
          },
        },
      },
    },
  })
}

describe('pluginGateway security & architecture boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  it('enforces API module boundaries: no hardcoded /api/ or /ws/, no raw axios, no UI imports', () => {
    const apiSource = readFileSync(
      resolve(__dirname, '../../src/shared/api/pluginGateway.ts'),
      'utf-8',
    )
    expect(apiSource).not.toMatch(/from\s+['"]axios['"]/)
    expect(apiSource).not.toMatch(/from\s+['"]vuetify/)
    expect(apiSource).not.toMatch(/scripts\/utils\/(message|dialogs)/)
    expect(apiSource).not.toMatch(/['"`]\/api\//)
    expect(apiSource).not.toMatch(/['"`]\/ws\//)
  })

  it('registers /plugins/gateway strictly before dynamic :pluginId catch-all routes with view permission', () => {
    const paths = pluginsModule.routes.map((r) => r.path)
    const gatewayIdx = paths.indexOf('/plugins/gateway')
    const pluginPageIdx = paths.indexOf('/plugins/:pluginId/page')
    const dynamicIdx = paths.indexOf('/plugins/:pluginId/:pageName(.*)*')

    expect(gatewayIdx).toBeGreaterThan(-1)
    expect(gatewayIdx).toBeLessThan(pluginPageIdx)
    expect(gatewayIdx).toBeLessThan(dynamicIdx)

    const gwRoute = pluginsModule.routes[gatewayIdx]
    expect(gwRoute.meta?.permission).toBe('plugin.gateway.view')

    const accessRoute = pluginsModule.routes.find((r) => r.path === '/gateway/access')
    expect(accessRoute).toBeDefined()
    expect(accessRoute?.meta?.requiresAuth).toBe(true)
  })

  it('passes AbortSignal on reads and X-Guard-Receipt on guarded writes', async () => {
    httpMocks.get.mockResolvedValue({ status: 1, data: { items: [], total: 0, page: 1, page_size: 20 } })
    httpMocks.post.mockResolvedValue({ status: 1, data: {} })
    httpMocks.patch.mockResolvedValue({ status: 1, data: {} })

    const ac = new AbortController()
    await listPolicies({ plugin: 'test_plugin', enabled: true }, ac.signal)
    expect(httpMocks.get).toHaveBeenCalledWith(
      '/api/plugins/gateway/policies',
      expect.objectContaining({
        params: { plugin: 'test_plugin', enabled: true },
        signal: ac.signal,
      }),
    )

    await getPolicy('pol-1', ac.signal)
    expect(httpMocks.get).toHaveBeenCalledWith(
      '/api/plugins/gateway/policies/pol-1',
      expect.objectContaining({ signal: ac.signal }),
    )

    await listRoutes({ state: 'active' }, ac.signal)
    await getRoute('rt-1', ac.signal)

    await createPolicy(
      {
        owner_plugin_id: 'test_plugin',
        service: 'preview',
        entry_rules: [],
        target_rules: [],
        allow_public: false,
        outage_mode: 'deny',
        grace_seconds: null,
        enabled: true,
        idempotency_key: 'k1',
      },
      'guard-receipt-abc',
    )
    expect(httpMocks.post).toHaveBeenCalledWith(
      '/api/plugins/gateway/policies',
      expect.any(Object),
      expect.objectContaining({
        headers: { 'X-Guard-Receipt': 'guard-receipt-abc' },
      }),
    )

    await patchPolicy(
      'pol-1',
      { expected_version: 2, enabled: false, idempotency_key: 'k2' },
      'guard-receipt-def',
    )
    expect(httpMocks.patch).toHaveBeenCalledWith(
      '/api/plugins/gateway/policies/pol-1',
      expect.any(Object),
      expect.objectContaining({
        headers: { 'X-Guard-Receipt': 'guard-receipt-def' },
      }),
    )

    await revokeRoute(
      'rt-1',
      { expected_version: 1, reason: 'emergency', idempotency_key: 'k3' },
      'guard-receipt-rev',
    )
    expect(httpMocks.post).toHaveBeenCalledWith(
      '/api/plugins/gateway/routes/rt-1/revoke',
      expect.any(Object),
      expect.objectContaining({
        headers: { 'X-Guard-Receipt': 'guard-receipt-rev' },
      }),
    )
  })

  it('validates exchange_url strictly against javascript:, query leaks, credentials, and non-exchange paths', () => {
    expect(isSafeGatewayExchangeUrl('https://rt9.apps.example.test/_gateway/exchange')).toBe(true)
    expect(isSafeGatewayExchangeUrl('https://panel.example.test/p/docs/_gateway/exchange')).toBe(true)

    expect(isSafeGatewayExchangeUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeGatewayExchangeUrl('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isSafeGatewayExchangeUrl('https://user:pass@rt9.apps.example.test/_gateway/exchange')).toBe(false)
    expect(isSafeGatewayExchangeUrl('https://rt9.apps.example.test/_gateway/exchange?ticket=leak')).toBe(false)
    expect(isSafeGatewayExchangeUrl('https://rt9.apps.example.test/_gateway/exchange#frag')).toBe(false)
    expect(isSafeGatewayExchangeUrl('https://rt9.apps.example.test/evil/callback')).toBe(false)
  })

  it('GatewayAccess rejects extra query parameters and never stores ticket in storage or URL', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div>home</div>' } },
        { path: '/gateway/access', component: GatewayAccess },
      ],
    })
    await router.push('/gateway/access?intent_id=intent_valid_12345&ticket=injected')
    await router.isReady()

    const wrapper = mount(GatewayAccess, {
      global: {
        plugins: [router, makeTestI18n(), createVuetify()],
      },
    })
    await flushPromises()

    expect(httpMocks.post).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="gateway-access-error-message"]').text()).toBe('非法意图参数')
  })

  it('GatewayAccess submits one-time ticket via ephemeral POST form and keeps storage clean', async () => {
    const submitSpy = vi
      .spyOn(HTMLFormElement.prototype, 'submit')
      .mockImplementation(() => undefined)

    httpMocks.post.mockResolvedValue({
      status: 1,
      data: {
        ticket: 'secret-one-time-ticket-xyz',
        exchange_url: 'https://rt9.apps.example.test/_gateway/exchange',
        expires_at: '2030-01-01T00:00:30Z',
      },
    })

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div>home</div>' } },
        { path: '/gateway/access', component: GatewayAccess },
      ],
    })
    await router.push('/gateway/access?intent_id=intent_ok_12345678')
    await router.isReady()

    mount(GatewayAccess, {
      global: {
        plugins: [router, makeTestI18n(), createVuetify()],
      },
    })
    await flushPromises()

    expect(issueTicket).toBeDefined()
    expect(httpMocks.post).toHaveBeenCalledWith(
      '/api/plugins/gateway/ticket',
      { intent_id: 'intent_ok_12345678' },
      expect.any(Object),
    )
    expect(submitSpy).toHaveBeenCalledTimes(1)

    const submittedForm = document.body.querySelector('form[action="https://rt9.apps.example.test/_gateway/exchange"]') as HTMLFormElement | null
    expect(submittedForm).not.toBeNull()
    expect(submittedForm?.method.toUpperCase()).toBe('POST')
    const ticketField = submittedForm?.querySelector('input[name="ticket"]') as HTMLInputElement | null
    const intentField = submittedForm?.querySelector('input[name="intent_id"]') as HTMLInputElement | null
    expect(ticketField?.value).toBe('secret-one-time-ticket-xyz')
    expect(intentField?.value).toBe('intent_ok_12345678')

    // Ticket must NEVER touch localStorage, sessionStorage, or router URL
    expect(window.localStorage.length).toBe(0)
    expect(window.sessionStorage.length).toBe(0)
    expect(router.currentRoute.value.fullPath).not.toContain('secret-one-time-ticket-xyz')

    submittedForm?.remove()
    submitSpy.mockRestore()
  })
})
