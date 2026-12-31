import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { Component } from 'vue'

const mocks = vi.hoisted(() => ({
  listGroups: vi.fn(), listPreheats: vi.fn(), getUsage: vi.fn(), artifacts: vi.fn(),
  getPreheatDetail: vi.fn(), createPreheat: vi.fn(), lockArtifact: vi.fn(), unlockArtifact: vi.fn(),
  showSuccess: vi.fn(), showRequestError: vi.fn(),
}))
vi.mock('@/shared/api/package_proxy', () => ({
  default: {
    listGroups: mocks.listGroups, listPreheats: mocks.listPreheats, getUsage: mocks.getUsage,
    artifacts: mocks.artifacts, getPreheatDetail: mocks.getPreheatDetail,
    createPreheat: mocks.createPreheat, lockArtifact: mocks.lockArtifact, unlockArtifact: mocks.unlockArtifact,
  },
}))
vi.mock('@/shared/session/user', () => ({ hasPermission: () => true }))
vi.mock('@/shared/polling', () => ({ PollingClient: class { start() {} stop() {} } }))
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: mocks.showSuccess } }))
vi.mock('@/scripts/utils/apiError', () => ({ showRequestError: mocks.showRequestError }))
vi.mock('@/components/common/StateIllustration.vue', () => ({ default: { template: '<div />' } }))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? [key, ...Object.values(params)].join(' ') : key,
  }),
}))

import PackageProxy from './PackageProxy.vue'
const t = (key: string, params?: Record<string, unknown>) => params ? [key, ...Object.values(params)].join(' ') : key
const pass = { template: '<div><slot /></div>' }
const field = {
  props: ['modelValue', 'disabled', 'label'],
  emits: ['update:modelValue'],
  template: '<input :aria-label="label" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
}
const stubs: Record<string, Component> = {
  VAlert: pass, VBtn: {
    props: ['disabled', 'loading', 'type'],
    template: '<button :type="type || \'button\'" :disabled="disabled || loading"><slot /></button>',
  },
  VCard: pass, VCardActions: pass, VCardText: pass, VCardTitle: pass, VChip: pass,
  VDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
  VDivider: pass, VForm: { template: '<form><slot /></form>' }, VIcon: pass,
  VList: pass, VListItem: pass, VListItemTitle: pass, VMenu: pass,
  VProgressLinear: pass, VSkeletonLoader: pass, VSpacer: pass, VSwitch: pass,
  VTab: pass, VTabs: pass, VTextField: field, VTextarea: field, VWindow: pass, VWindowItem: pass,
  VSelect: {
    props: ['modelValue', 'items', 'label', 'disabled'],
    emits: ['update:modelValue'],
    template: '<select :aria-label="label" :value="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="item in items" :key="item.value || item" :value="item.value || item">{{ item.title || item }}</option></select>',
  },
  VDataTableServer: {
    props: ['items'],
    template: '<div v-for="item in items" :key="item.job_id"><slot name="item.progress" :item="item" /><slot name="item.actions" :item="item" /></div>',
  },
}
function render() {
  return mount(PackageProxy, { global: { stubs, mocks: { $t: t } } })
}
const job = {
  job_id: 'job-1', status: 'succeeded', requested_by: 'plugin:fixture-plugin',
  requested_by_display: 'Fixture Plugin', created_at: '2026-12-30T00:00:00Z',
  requirements: [{ name: 'requests', version: '==2.31.0', direct: false }],
  progress: { stage: 'fetch_file', package: 'stale-package', filename: 'stale-package.whl', source: 'source-host', downloaded_bytes: 10, total_bytes: 10 },
  file_total: 1, file_ready: 1,
  items: [{ id: 'wheel-1', filename: 'requests-2.31.0.whl', canonical_name: 'requests', result: 'succeeded' }],
  technical_code: 'technical-id',
}

describe('PyPI preheat and cache page', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    mocks.listGroups.mockResolvedValue({ data: [] })
    mocks.listPreheats.mockResolvedValue({ data: [] })
    mocks.getUsage.mockResolvedValue({ data: { max_cache_bytes: 1024, used_bytes: 0, ready_files: 4, locked_files: 2 } })
    mocks.artifacts.mockResolvedValue({ data: [] })
    mocks.createPreheat.mockResolvedValue({ data: {} })
    mocks.lockArtifact.mockResolvedValue({ data: {} })
    mocks.unlockArtifact.mockResolvedValue({ data: {} })
  })
  afterEach(() => vi.restoreAllMocks())

  it('shows the plugin display name and retains lock protection, with older ID-only responses supported', async () => {
    mocks.artifacts.mockResolvedValue({ data: [
      { id: '1', filename: 'one.whl', size: 100, locked: false, locked_by_plugins: ['fixture-plugin'], locked_by_plugin_names: ['Fixture Plugin'] },
      { id: '2', filename: 'two.whl', size: 100, locked: false, locked_by_plugins: ['legacy-plugin'] },
      { id: '3', filename: 'three.whl', size: 100, locked: true },
      { id: '4', filename: 'four.whl', size: 100, locked: false },
    ] })
    const wrapper = render()
    await flushPromises()
    await wrapper.get('.pp-cache-toggle').trigger('click')
    await flushPromises()
    const labels = wrapper.findAll('[data-test="package-cache-plugin-lock"]')
    expect(labels.map(label => label.text())).toEqual([
      'packageProxy.cacheSection.pluginLock Fixture Plugin',
      'packageProxy.cacheSection.pluginLock legacy-plugin',
    ])
    const actions = wrapper.findAll('[data-test="package-cache-lock-action"]')
    expect(actions[0].attributes('disabled')).toBeDefined()
    expect(actions[1].attributes('disabled')).toBeDefined()
    expect(actions[2].attributes('disabled')).toBeUndefined()
    await actions[0].trigger('click')
    expect(mocks.lockArtifact).not.toHaveBeenCalled()
    await actions[2].trigger('click')
    await flushPromises()
    expect(mocks.unlockArtifact).toHaveBeenCalledWith('3')
    await actions[3].trigger('click')
    await flushPromises()
    expect(mocks.lockArtifact).toHaveBeenCalledWith('4')
    wrapper.unmount()
  })

  it('hides stale current-download and technical details for completed jobs, retaining the files', async () => {
    mocks.listPreheats.mockResolvedValue({ data: [job] })
    mocks.getPreheatDetail.mockResolvedValue({ data: job })
    const wrapper = render()
    await flushPromises()
    const detail = wrapper.findAll('button').find(button => button.text() === 'packageProxy.details')!
    await detail.trigger('click')
    await flushPromises()
    expect(mocks.getPreheatDetail).toHaveBeenCalledWith('job-1', expect.any(AbortSignal))
    expect(wrapper.find('[data-test="package-preheat-progress"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('stale-package')
    expect(wrapper.text()).not.toContain('packageProxy.preheats.technical')
    expect(wrapper.text()).toContain('requests-2.31.0.whl')
    expect(wrapper.text()).toContain('Fixture Plugin')
    wrapper.unmount()
  })

  it('retains visible progress and diagnostics on unsuccessful jobs but no technical disclosure', async () => {
    const failed = { ...job, status: 'failed', failure_code: 'timeout', failure_detail: 'source unavailable' }
    mocks.listPreheats.mockResolvedValue({ data: [failed] })
    mocks.getPreheatDetail.mockResolvedValue({ data: failed })
    const wrapper = render()
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === 'packageProxy.details')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-test="package-preheat-progress"]').text()).toContain('stale-package')
    expect(wrapper.text()).toContain('packageProxy.preheats.errors.timeout')
    expect(wrapper.text()).toContain('source unavailable')
    expect(wrapper.text()).not.toContain('packageProxy.preheats.technical')
    expect(wrapper.text()).toContain('requests-2.31.0.whl')
    wrapper.unmount()
  })

  it('creates a single idempotent request for multiple platform/architecture targets', async () => {
    const wrapper = render()
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === 'packageProxy.preheats.create')!.trigger('click')
    await wrapper.findAll('button').find(button => button.text() === 'packageProxy.preheats.addTarget')!.trigger('click')
    await wrapper.findAll('select[aria-label="packageProxy.preheats.fields.platform"]')[1].setValue('windows')
    await wrapper.findAll('input[aria-label="Python"]')[1].setValue('3.12')
    await wrapper.get('input[aria-label="packageProxy.preheats.fields.glibc"]').setValue('2.28')
    await wrapper.get('input[aria-label="packageProxy.preheats.fields.requirements"]').setValue('six==1.17.0')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.createPreheat).toHaveBeenCalledTimes(1)
    expect(mocks.createPreheat).toHaveBeenCalledWith({
      targets: [
        { platform: 'linux', architecture: 'x86_64', python_version: '3.11', glibc_version: '2.28' },
        { platform: 'windows', architecture: 'aarch64', python_version: '3.12' },
      ],
      requirements_text: 'six==1.17.0',
      idempotency_key: expect.any(String),
    })
    wrapper.unmount()
  })
})
