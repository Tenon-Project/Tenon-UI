import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ createNodeSbomArtifactApi: vi.fn(), downloadNodeSbomArtifactApi: vi.fn(), listNodeSbomArtifactsApi: vi.fn() }))
vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

import NodeSbomPanel from './NodeSbomPanel.vue'

const stubs = {
  VCard: { template: '<section><slot /></section>' }, VCardTitle: { template: '<h3><slot /></h3>' },
  VCardText: { template: '<div><slot /></div>' }, VAlert: { template: '<div><slot /></div>' },
  VList: { template: '<div><slot /></div>' }, VListItem: { template: '<div><slot /><slot name="title" /><slot name="subtitle" /></div>' },
  VListItemTitle: { template: '<strong><slot /></strong>' }, VListItemSubtitle: { template: '<small><slot /></small>' },
  VSelect: { props: ['modelValue'], template: '<select :value="modelValue"><slot /></select>' },
  VBtn: { template: '<button @click="$emit(\'click\')"><slot /></button>' },
  VTooltip: { template: '<span><slot name="activator" :props="{}" /><slot /></span>' },
  VIcon: true,
}

describe('NodeSbomPanel', () => {
  beforeEach(() => {
    api.listNodeSbomArtifactsApi.mockResolvedValue({ data: { data: { items: [] } } })
    api.createNodeSbomArtifactApi.mockResolvedValue({ data: { data: {
      artifact_id: 'artifact-1', node_uuid: 'node-1', package_snapshot_id: 'snapshot-1', format: 'spdx-json',
      content_sha256: 'a'.repeat(64), created_at: '2026-07-16T00:00:00Z',
    } } })
  })

  it('loads and generates SBOM only through the shared node API', async () => {
    const wrapper = mount(NodeSbomPanel, { props: { nodeUuid: 'node-1' }, global: { stubs, mocks: { $t: (key: string) => key } } })
    await flushPromises()
    expect(api.listNodeSbomArtifactsApi).toHaveBeenCalledWith('node-1')
    await wrapper.find('[data-testid="sbom-generate"]').trigger('click')
    await flushPromises()
    expect(api.createNodeSbomArtifactApi).toHaveBeenCalledWith('node-1', 'spdx-json')
    expect(wrapper.text()).toContain('SPDX 2.3')
  })
})
