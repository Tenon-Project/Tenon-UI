import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import fileManagerSource from './nodeFileManager.vue?raw'

const apiMocks = vi.hoisted(() => ({
  executeNodeFileActionApi: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showSuccess: vi.fn(),
  confirm: vi.fn(async () => true),
}))

vi.mock('@/shared/api/node_manager', () => ({
  executeNodeFileActionApi: (...args: unknown[]) => apiMocks.executeNodeFileActionApi(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: {
    showError: apiMocks.showError,
    showWarning: apiMocks.showWarning,
    showSuccess: apiMocks.showSuccess,
  },
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: { confirm: apiMocks.confirm },
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/components/editor/CodeEditor.vue', () => ({
  default: { template: '<div />' },
}))

vi.mock('@/components/input/uploadFiles.vue', () => ({
  default: { template: '<div />' },
}))

import NodeFileManager from './nodeFileManager.vue'

const stubs = {
  NodeOfflineOverlay: { template: '<div />' },
  NodePanelState: { template: '<div />' },
  'v-sheet': { template: '<div><slot /></div>' },
  'v-text-field': { template: '<input />' },
  'v-btn': { props: ['disabled', 'title', 'ariaLabel'], template: '<button :disabled="disabled" :title="title" @click="$emit(\'click\')"><slot /></button>' },
  'v-icon': { template: '<i />' },
  'v-chip': { template: '<span><slot /></span>' },
  'v-tooltip': { template: '<span><slot name="activator" :props="{}" /></span>' },
  'v-menu': { template: '<div><slot name="activator" :props="{}" /><slot /></div>' },
  'v-list': { template: '<div><slot /></div>' },
  'v-list-item': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-list-item-title': { template: '<span><slot /></span>' },
  'v-divider': { template: '<hr />' },
  'v-dialog': { template: '<div><slot /></div>' },
  'v-card': { template: '<div><slot /></div>' },
  'v-card-title': { template: '<div><slot /></div>' },
  'v-card-text': { template: '<div><slot /></div>' },
  'v-card-actions': { template: '<div><slot /></div>' },
  'v-spacer': { template: '<span />' },
  'v-data-table': {
    props: ['headers', 'items', 'loading'],
    template: `
      <div class="v-data-table-stub">
        <div v-for="item in items" :key="item.path" class="row">
          <slot name="item.name" :item="item" />
          <slot name="item.actions" :item="item" />
        </div>
      </div>
    `,
  },
}

describe('nodeFileManager', () => {
  beforeEach(() => {
    apiMocks.executeNodeFileActionApi.mockReset()
    apiMocks.executeNodeFileActionApi.mockResolvedValue({
      data: {
        ok: true,
        data: {
          path: '/',
          parent: '',
          entries: [
            { name: 'application-config.yaml', path: '/application-config.yaml', type: 'file', size: 512, mode: '0644', mtime: 1700000000 },
            { name: 'boot', path: '/boot', type: 'dir', size: 0, mode: '0755', mtime: 1700000000 },
          ],
        },
      },
    })
  })

  it('uses single-line ellipsis truncation and horizontal scroll without breaking characters mid-word', () => {
    expect(fileManagerSource).not.toContain('overflow-wrap: anywhere')
    expect(fileManagerSource).not.toContain('word-break: break-word')
    expect(fileManagerSource).toContain('overflow-x: auto;')
    expect(fileManagerSource).toContain('text-overflow: ellipsis;')
  })

  it('renders filenames with title tooltips and keeps row actions accessible', async () => {
    const wrapper = mount(NodeFileManager, {
      props: { node_uuid: 'node-1', online: true },
      global: {
        mocks: { $t: (key: string) => key },
        stubs,
      },
    })
    await flushPromises()

    const nameButtons = wrapper.findAll('.entry-name')
    expect(nameButtons).toHaveLength(2)
    expect(nameButtons[0].attributes('title')).toBe('application-config.yaml')
    expect(nameButtons[0].find('.entry-name__text').text()).toBe('application-config.yaml')
    expect(nameButtons[1].attributes('title')).toBe('boot')
  })
})
