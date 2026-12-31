import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  detail: vi.fn(),
  config: vi.fn(),
  load: vi.fn(),
  notifyError: vi.fn(),
}))
vi.mock('@/shared/api/plugins', async importOriginal => ({
  ...await importOriginal<typeof import('@/shared/api/plugins')>(),
  getPluginsApi: (...args: unknown[]) => mocks.list(...args),
  getPluginDetailApi: (...args: unknown[]) => mocks.detail(...args),
  getPluginConfigApi: (...args: unknown[]) => mocks.config(...args),
}))
vi.mock('@/scripts/plugins/runtimeLoader', () => ({
  loadPluginVueComponent: (...args: unknown[]) => mocks.load(...args),
  unloadPluginFrontend: vi.fn(),
}))
vi.mock('@/scripts/utils/apiError', () => ({ showRequestError: mocks.notifyError }))
vi.mock('@/scripts/utils/message', () => ({ default: {} }))
vi.mock('@/scripts/utils/dialogs', () => ({ default: {} }))
vi.mock('@/shared/session/user', async importOriginal => ({ ...await importOriginal<typeof import('@/shared/session/user')>(), hasPermission: () => true }))
vi.mock('vue-i18n', async importOriginal => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('vue-router', async importOriginal => ({ ...await importOriginal<typeof import('vue-router')>(), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/components/dialogs/plugin/SandboxConfirmDialog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/dialogs/plugin/PermissionApproveDialog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/dialogs/plugin/PackageManageDialog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/dialogs/plugin/PluginLogsDialog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/dialogs/plugin/PluginLifecycleDialog.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/editor/CodeEditor.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/common/PluginIcon.vue', () => ({ default: { template: '<span />' } }))
vi.mock('@/components/common/AppSkeleton.vue', () => ({ default: { template: '<span />' } }))
vi.mock('@/components/common/AppEmptyState.vue', () => ({ default: { template: '<span />' } }))
import PluginLayout from './plugin_layout.vue'

const plugin = (id: string) => ({
  id, name: id, group: 'custom', status: 'enabled', desired_status: 'enabled', loaded: true, version: '1.0', config_entry: { entry_file: id + '.vue' },
})
const passthrough = { template: '<div><slot /><slot name="prepend" /><slot name="append" /></div>' }
const stubs: Record<string, import('vue').Component | boolean> = Object.fromEntries([
  'v-text-field', 'v-spacer', 'v-icon', 'v-list', 'v-list-item', 'v-list-item-title', 'v-list-item-subtitle',
  'v-chip', 'v-switch', 'v-divider', 'v-card', 'v-card-title', 'v-card-text', 'v-card-actions', 'v-alert',
  'v-progress-circular', 'v-progress-linear', 'v-form', 'v-checkbox', 'v-select', 'v-textarea', 'v-file-input',
  'v-menu', 'v-tooltip', 'v-list-subheader', 'v-table', 'v-expansion-panels', 'v-expansion-panel',
  'v-expansion-panel-title', 'v-expansion-panel-text', 'v-row', 'v-col', 'v-avatar', 'v-sheet', 'v-label',
].map(name => [name, passthrough]))
stubs['v-dialog'] = { props: ['modelValue'], template: '<section v-if="modelValue"><slot /></section>' }
stubs['v-btn'] = { template: '<button><slot /></button>' }

describe('plugin management latest selected config', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.list.mockResolvedValue({ data: [plugin('plugin-a'), plugin('plugin-b')] })
    mocks.detail.mockImplementation(async (id: string) => ({ data: plugin(id) }))
    mocks.load.mockImplementation(async (_id: string, path: string) => ({
      template: '<p class="fake-config">' + path + '</p>',
    }))
  })

  async function setup() {
    const wrapper = mount(PluginLayout, { global: { stubs, mocks: { $t: (key: string) => key } } })
    await flushPromises()
    async function openPlugin(index: number) {
      await wrapper.findAll('.plugin-list__item')[index].trigger('click')
      await flushPromises()
      const configButton = wrapper.findAll('button').find(button => button.text().includes('plugin.actions.configure'))
      expect(configButton).toBeTruthy()
      await configButton!.trigger('click')
      await flushPromises()
    }
    return { wrapper, openPlugin }
  }

  it('preserves the latest selected detail when an earlier detail request returns late', async () => {
    let resolveOld!: (value: unknown) => void
    mocks.detail.mockImplementation((id: string) => id === 'plugin-a'
      ? new Promise(resolve => { resolveOld = resolve })
      : Promise.resolve({ data: plugin(id) }),
    )
    const { wrapper } = await setup()
    await wrapper.findAll('.plugin-list__item')[0].trigger('click')
    await wrapper.findAll('.plugin-list__item')[1].trigger('click')
    await flushPromises()
    expect(wrapper.find('.plugin-detail__title-row h2').text()).toBe('plugin-b')
    resolveOld({ data: plugin('plugin-a') })
    await flushPromises()
    expect(wrapper.find('.plugin-detail__title-row h2').text()).toBe('plugin-b')
    wrapper.unmount()
  })

  it('keeps the current custom configuration when a previous component load completes late', async () => {
    let resolveOld!: (value: unknown) => void
    mocks.config.mockImplementation(async (id: string) => ({ data: { entry: { entry_file: id + '.vue' } } }))
    mocks.load.mockImplementation((id: string) => id === 'plugin-a'
      ? new Promise(resolve => { resolveOld = resolve })
      : Promise.resolve({ template: '<p class="fake-config">B</p>' }),
    )
    const { wrapper, openPlugin } = await setup()
    await openPlugin(0)
    await wrapper.findAll('button[aria-label="common.actions.close"]')[0].trigger('click')
    await openPlugin(1)
    expect(wrapper.find('.fake-config').text()).toBe('B')
    resolveOld({ template: '<p class="fake-config">A</p>' })
    await flushPromises()
    expect(wrapper.find('.fake-config').text()).toBe('B')
    wrapper.unmount()
  })

  it('does not display an obsolete loading error after the config dialog is closed', async () => {
    let rejectOld!: (value: Error) => void
    mocks.config.mockImplementation(() => new Promise((_resolve, reject) => { rejectOld = reject }))
    const { wrapper, openPlugin } = await setup()
    await openPlugin(0)
    await wrapper.findAll('button[aria-label="common.actions.close"]')[0].trigger('click')
    rejectOld(new Error('late obsolete failure'))
    await flushPromises()
    expect(mocks.notifyError).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not apply a previous plugin config when its metadata arrives after the next plugin', async () => {
    let resolveOld!: (value: unknown) => void
    mocks.config.mockImplementation((id: string) => id === 'plugin-a'
      ? new Promise(resolve => { resolveOld = resolve })
      : Promise.resolve({ data: { entry: { entry_file: 'B.vue' } } }),
    )
    const { wrapper, openPlugin } = await setup()
    await openPlugin(0)
    // Close the loading dialog, then open the next plugin.
    await wrapper.findAll('button[aria-label="common.actions.close"]')[0].trigger('click')
    await openPlugin(1)
    expect(wrapper.find('.fake-config').text()).toBe('B.vue')
    resolveOld({ data: { entry: { entry_file: 'A.vue' } } })
    await flushPromises()
    expect(wrapper.find('.fake-config').text()).toBe('B.vue')
    expect(mocks.load).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
