import { ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createVuetify } from 'vuetify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const permState = vi.hoisted(() => ({
  granted: new Set<string>(['plugin.gateway.view']),
}))

const apiMocks = vi.hoisted(() => ({
  listRoutes: vi.fn(),
  getRoute: vi.fn(),
  revokeRoute: vi.fn(),
  listPolicies: vi.fn(),
  getPolicy: vi.fn(),
  createPolicy: vi.fn(),
  patchPolicy: vi.fn(),
}))

const guardMocks = vi.hoisted(() => ({
  run: vi.fn(),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: (code: string) => permState.granted.has(code),
}))

vi.mock('@/shared/api/pluginGateway', async () => {
  const actual = await vi.importActual<typeof import('@/shared/api/pluginGateway')>('@/shared/api/pluginGateway')
  return {
    ...actual,
    listRoutes: apiMocks.listRoutes,
    getRoute: apiMocks.getRoute,
    revokeRoute: apiMocks.revokeRoute,
    listPolicies: apiMocks.listPolicies,
    getPolicy: apiMocks.getPolicy,
    createPolicy: apiMocks.createPolicy,
    patchPolicy: apiMocks.patchPolicy,
  }
})

vi.mock('@/views/guard/composables/useGuard', () => ({
  useGuard: () => ({
    busy: ref(false),
    confirmOpen: ref(false),
    confirmPreflight: ref(null),
    run: guardMocks.run,
    completeConfirm: vi.fn(),
    cancelConfirm: vi.fn(),
  }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showSuccess: vi.fn(),
    showError: vi.fn(),
    showWarning: vi.fn(),
  },
}))

import GatewayPolicyDialog from '@/views/plugin/GatewayPolicyDialog.vue'
import PluginGateway from '@/views/plugin/PluginGateway.vue'
import type { GatewayPolicyItem, GatewayRouteItem } from '@/shared/api/pluginGateway'

const dialogStub = {
  name: 'VDialog',
  props: ['modelValue'],
  template: '<div v-if="modelValue" class="v-dialog-stub"><slot /></div>',
}

function makeI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    missingWarn: false,
    fallbackWarn: false,
    messages: { en: {} },
  })
}

function sampleRoute(overrides: Partial<GatewayRouteItem> = {}): GatewayRouteItem {
  return {
    id: 'rt-active-1',
    policy_id: 'pol-1',
    policy_version: 1,
    owner_plugin_id: 'test_plugin',
    service: 'preview',
    resource_id: 'r42',
    host_ascii: 'rt9.apps.example.test',
    tls_binding: 'apps-wildcard',
    path_prefix: '/',
    url: 'https://rt9.apps.example.test/',
    accessible: true,
    access: 'resource',
    protocols: ['http', 'websocket'],
    version: 2,
    lease_id: 'ls-1',
    expires_at: '2030-01-01T00:00:00Z',
    state: 'active',
    availability: 'ready',
    revision: 81,
    applied_replicas: 2,
    required_replicas: 2,
    replicas: [
      { gateway_id: 'gateway-a', applied_revision: 81 },
      { gateway_id: 'gateway-b', applied_revision: 81 },
    ],
    last_sync_at: '2026-12-30T10:00:00Z',
    outage_mode: 'grace',
    grace_seconds: 60,
    remaining_outage_seconds: 60,
    endpoint: {
      id: 'ep-7',
      binding_name: 'owned_endpoint',
      transport: 'node',
      proof_kind: 'managed',
      node_uuid: '11111111-2222-3333-4444-555555555555',
      instance_id: 'inst-1',
      generation: 3,
      scheme: 'http',
      target_host: '127.0.0.1',
      target_port: 18080,
      readiness_state: 'ready',
      revoked_at: null,
    },
    error_code: null,
    created_at: '2026-12-30T09:50:00Z',
    updated_at: '2026-12-30T10:00:00Z',
    ...overrides,
  }
}

function samplePolicy(overrides: Partial<GatewayPolicyItem> = {}): GatewayPolicyItem {
  return {
    id: 'pol-1',
    owner_plugin_id: 'test_plugin',
    service: 'preview',
    version: 1,
    entry_rules: [{ kind: 'subdomain', binding: 'apps_zone', zone: 'apps.example.test', tls_binding: 'apps-wildcard' }],
    target_rules: [{ binding: 'owned_endpoint', transport: 'node', proof_kind: 'managed', node_scope: ['*'], ports: [18080], scheme: 'http' }],
    allow_public: false,
    outage_mode: 'deny',
    grace_seconds: null,
    enabled: true,
    approval_ref: null,
    created_at: '2026-12-30T09:00:00Z',
    updated_at: '2026-12-30T09:00:00Z',
    ...overrides,
  }
}

describe('PluginGateway & GatewayPolicyDialog views', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    permState.granted = new Set(['plugin.gateway.view'])
    apiMocks.listRoutes.mockResolvedValue({
      status: 1,
      data: {
        items: [
          sampleRoute({ id: 'rt-published', accessible: true, state: 'active', availability: 'ready' }),
          sampleRoute({ id: 'rt-pending', accessible: false, state: 'pending', availability: 'syncing' }),
        ],
        total: 2,
        page: 1,
        page_size: 20,
        head_revision: 81,
      },
    })
    apiMocks.listPolicies.mockResolvedValue({
      status: 1,
      data: { items: [samplePolicy()], total: 1, page: 1, page_size: 20 },
    })
  })

  it('hides unpublished entry links and hides manage/revoke controls for view-only users', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/plugins', component: { template: '<div>plugins</div>' } },
        { path: '/plugins/gateway', component: PluginGateway },
      ],
    })
    await router.push('/plugins/gateway')
    await router.isReady()

    const wrapper = mount(PluginGateway, {
      global: {
        plugins: [router, makeI18n(), createVuetify()],
        stubs: { GuardConfirmDialog: true, VDialog: dialogStub },
      },
    })
    await flushPromises()

    // Published route renders external link; pending/unpublished route renders plain text only!
    expect(wrapper.find('[data-testid="route-open-link-rt-published"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="route-open-link-rt-pending"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="route-unpublished-url-rt-pending"]').exists()).toBe(true)

    // View-only user must NOT see create policy or revoke route buttons
    expect(wrapper.find('[data-testid="create-policy-btn"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="route-revoke-btn-rt-published"]').exists()).toBe(false)

    wrapper.unmount()
  })

  it('executes guarded route revocation with expected_version when plugin.gateway.revoke is granted', async () => {
    permState.granted = new Set(['plugin.gateway.view', 'plugin.gateway.manage', 'plugin.gateway.revoke'])
    apiMocks.revokeRoute.mockResolvedValue({ status: 1, data: sampleRoute({ state: 'revoked', accessible: false }) })
    guardMocks.run.mockImplementation(async (opts: { submit: (r: { token: string }) => Promise<unknown> }) => ({
      state: 'done',
      value: await opts.submit({ token: 'guard-receipt-revoke-1' }),
    }))

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/plugins/gateway', component: PluginGateway }],
    })
    await router.push('/plugins/gateway')
    await router.isReady()

    const wrapper = mount(PluginGateway, {
      global: {
        plugins: [router, makeI18n(), createVuetify()],
        stubs: { GuardConfirmDialog: true, VDialog: dialogStub },
      },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="create-policy-btn"]').exists()).toBe(true)
    const revokeBtn = wrapper.find('[data-testid="route-revoke-btn-rt-published"]')
    expect(revokeBtn.exists()).toBe(true)

    await revokeBtn.trigger('click')
    await flushPromises()

    const confirmBtn = wrapper.find('[data-testid="route-revoke-confirm-btn"]')
    expect(confirmBtn.exists()).toBe(true)
    await confirmBtn.trigger('click')
    await flushPromises()

    expect(apiMocks.revokeRoute).toHaveBeenCalledWith(
      'rt-published',
      expect.objectContaining({
        expected_version: 2,
      }),
      'guard-receipt-revoke-1',
    )

    wrapper.unmount()
  })

  it('GatewayPolicyDialog preserves user input on 409 conflict and reloads latest version on demand', async () => {
    const conflictErr = Object.assign(new Error('Conflict'), {
      response: { status: 409, data: { code: 'stale_version' } },
    })
    apiMocks.patchPolicy.mockRejectedValueOnce(conflictErr)
    apiMocks.getPolicy.mockResolvedValueOnce({
      status: 1,
      data: samplePolicy({ version: 5 }),
    })
    apiMocks.patchPolicy.mockResolvedValueOnce({
      status: 1,
      data: samplePolicy({ version: 6, outage_mode: 'grace', grace_seconds: 120 }),
    })
    guardMocks.run.mockImplementation(async (opts: { submit: (r: { token: string }) => Promise<unknown> }) => ({
      state: 'done',
      value: await opts.submit({ token: 'receipt-pol-5' }),
    }))

    const wrapper = mount(GatewayPolicyDialog, {
      props: {
        modelValue: true,
        policy: samplePolicy({ version: 1 }),
      },
      global: {
        plugins: [makeI18n(), createVuetify()],
        stubs: { GuardConfirmDialog: true, VDialog: dialogStub },
      },
    })
    await flushPromises()

    const saveBtn = wrapper.find('[data-testid="policy-save-btn"]')
    expect(saveBtn.exists()).toBe(true)
    await saveBtn.trigger('click')
    await flushPromises()

    // 409 conflict banner appears while dialog remains open
    expect(wrapper.find('[data-testid="policy-conflict-banner"]').exists()).toBe(true)

    // Reload latest version updates expected_version to 5 and clears banner, allowing retry to succeed
    const reloadBtn = wrapper.find('[data-testid="policy-reload-latest-btn"]')
    expect(reloadBtn.exists()).toBe(true)
    await reloadBtn.trigger('click')
    await flushPromises()

    await saveBtn.trigger('click')
    await flushPromises()

    expect(apiMocks.patchPolicy).toHaveBeenLastCalledWith(
      'pol-1',
      expect.objectContaining({ expected_version: 5 }),
      'receipt-pol-5',
    )

    wrapper.unmount()
  })
})
