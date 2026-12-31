import { flushPromises, mount } from '@vue/test-utils'
import { ref, type Component } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  permissions: new Set<string>(),
  getPolicy: vi.fn(),
  updatePolicy: vi.fn(),
  triggerCleanup: vi.fn(),
  cleanupResult: vi.fn(),
  run: vi.fn(),
  showSuccess: vi.fn(),
  showRequestError: vi.fn(),
  confirm: vi.fn(),
  poll: undefined as undefined | ((signal: AbortSignal) => Promise<void>),
}))

vi.mock('@/shared/session/user', () => ({
  hasPermission: (permission: string) => mocks.permissions.has(permission),
}))
vi.mock('@/shared/api/package_proxy', () => ({
  default: {
    getPolicy: mocks.getPolicy, updatePolicy: mocks.updatePolicy,
    triggerCleanup: mocks.triggerCleanup, cleanupResult: mocks.cleanupResult,
  },
}))
vi.mock('@/shared/polling', () => ({
  PollingClient: class {
    constructor(callback: (signal: AbortSignal) => Promise<void>) { mocks.poll = callback }
    start() {}
    stop() {}
  },
}))
vi.mock('@/views/guard/composables/useGuard', () => ({
  useGuard: () => ({
    run: mocks.run, confirmPreflight: ref(null), confirmOpen: ref(false),
    completeConfirm: vi.fn(), cancelConfirm: vi.fn(),
  }),
}))
vi.mock('@/features/guard-cards/surfaces/GuardConfirmDialog.vue', () => ({
  default: { template: '<div />' },
}))
vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: mocks.showSuccess },
}))
vi.mock('@/scripts/utils/dialogs', () => ({
  default: { confirm: mocks.confirm },
}))
vi.mock('@/scripts/utils/apiError', () => ({
  showRequestError: mocks.showRequestError,
}))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

import PackageProxyCacheSettings from './PackageProxyCacheSettings.vue'

const pass = { template: '<div><slot /><slot name="append" /></div>' }
const field = {
  props: ['modelValue', 'disabled'],
  emits: ['update:modelValue'],
  template: '<input :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', Number($event.target.value))" />',
}
const stubs: Record<string, Component> = {
  VAlert: pass, VProgressLinear: pass, VDivider: pass, VSpacer: pass, VIcon: pass,
  VCard: pass, VCardTitle: pass, VCardText: pass, VCardActions: pass,
  VDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
  VTextField: field,
  VSwitch: {
    props: ['modelValue', 'disabled'],
    emits: ['update:modelValue'],
    template: '<input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  VForm: { template: '<form><slot /></form>' },
  VBtn: { props: ['disabled', 'loading'], template: '<button :disabled="disabled || loading"><slot /></button>' },
}
function render() {
  return mount(PackageProxyCacheSettings, { global: { stubs } })
}

describe('PyPI cache System Settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.permissions = new Set()
    mocks.getPolicy.mockResolvedValue({ data: { max_cache_bytes: 20 * 1024 ** 3, lru_eviction_enabled: true } })
    mocks.updatePolicy.mockResolvedValue({ data: {} })
    mocks.triggerCleanup.mockResolvedValue({ data: { accepted: true, ticket: 'ticket' } })
  })

  it('does not load or permit actions without package read access', async () => {
    mocks.permissions.add('package_proxy.configure')
    mocks.permissions.add('package_proxy.cleanup')
    const wrapper = render()
    await flushPromises()
    expect(mocks.getPolicy).not.toHaveBeenCalled()
    expect(wrapper.find('[data-test="package-cache-save"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="package-cache-cleanup"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('loads policy as read-only without configure or cleanup permissions', async () => {
    mocks.permissions.add('package_proxy.read')
    const wrapper = render()
    await flushPromises()
    expect(mocks.getPolicy).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-test="package-cache-capacity"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-test="package-cache-save"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="package-cache-cleanup"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('preserves byte conversion and only changes the two policy fields', async () => {
    mocks.permissions = new Set(['package_proxy.read', 'package_proxy.configure'])
    const wrapper = render()
    await flushPromises()
    expect((wrapper.get('[data-test="package-cache-capacity"]').element as HTMLInputElement).value).toBe('20')
    await wrapper.get('[data-test="package-cache-capacity"]').setValue('24')
    await wrapper.get('[data-test="package-cache-autoclean"]').setValue(false)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.updatePolicy).toHaveBeenCalledWith({ max_cache_bytes: 24 * 1024 ** 3, lru_eviction_enabled: false })
    expect(wrapper.find('[data-test="package-cache-cleanup"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('requires Guard receipt, preserves exact cleanup bytes and polls the task ticket', async () => {
    mocks.permissions = new Set(['package_proxy.read', 'package_proxy.cleanup'])
    mocks.run.mockImplementation(async ({ submit }) => {
      await submit({ token: 'guard-receipt' })
      return { state: 'done' }
    })
    mocks.cleanupResult.mockResolvedValue({ data: { status: 'done', evicted: 2, freed_bytes: 2048, failed_skipped: 0 } })
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-test="package-cache-cleanup"]').trigger('click')
    expect(mocks.triggerCleanup).not.toHaveBeenCalled()
    await wrapper.get('[data-test="package-cache-cleanup-size"]').setValue('5')
    await wrapper.get('[data-test="package-cache-cleanup-confirm"]').trigger('click')
    await flushPromises()
    expect(mocks.run).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'package_proxy.cleanup', payload: { target_free_bytes: 5 * 1024 ** 2 },
    }))
    expect(mocks.triggerCleanup).toHaveBeenCalledWith({ target_free_bytes: 5 * 1024 ** 2 }, 'guard-receipt')
    await mocks.poll?.(new AbortController().signal)
    expect(mocks.cleanupResult).toHaveBeenCalledWith('ticket', expect.any(AbortSignal))
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, 'packageProxy.cleanupResult')
    wrapper.unmount()
  })

  it('submits approval requests, but does not pretend they have a cleanup ticket', async () => {
    mocks.permissions = new Set(['package_proxy.read', 'package_proxy.cleanup'])
    mocks.triggerCleanup.mockResolvedValue({ data: { pending_approval: true } })
    mocks.run.mockImplementation(async ({ submitPending }) => {
      await submitPending()
      return { state: 'pending_approval' }
    })
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-test="package-cache-cleanup"]').trigger('click')
    await wrapper.get('[data-test="package-cache-cleanup-confirm"]').trigger('click')
    await flushPromises()
    expect(mocks.triggerCleanup).toHaveBeenCalledWith({ target_free_bytes: 0 }, undefined)
    expect(mocks.showSuccess).toHaveBeenCalledWith(null, 'packageProxy.pendingApproval')
    expect(mocks.cleanupResult).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not submit cleanup when Guard denies the operation', async () => {
    mocks.permissions = new Set(['package_proxy.read', 'package_proxy.cleanup'])
    mocks.run.mockResolvedValue({ state: 'denied', message: 'denied' })
    const wrapper = render()
    await flushPromises()
    await wrapper.get('[data-test="package-cache-cleanup"]').trigger('click')
    await wrapper.get('[data-test="package-cache-cleanup-confirm"]').trigger('click')
    await flushPromises()
    expect(mocks.triggerCleanup).not.toHaveBeenCalled()
    expect(mocks.showRequestError).toHaveBeenCalled()
    wrapper.unmount()
  })
})
