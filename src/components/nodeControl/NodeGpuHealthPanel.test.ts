import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  collectNodeGpuHealthApi: vi.fn(),
  getNodeGpuHealthApi: vi.fn(),
}))

vi.mock('@/shared/api/node_manager', () => api)
vi.mock('@/scripts/utils/message', () => ({ default: { showSuccess: vi.fn(), showError: vi.fn() } }))
// 面板只用到 i18n 的值，这里回显 key 尾部便于断言而无需加载四份语料。
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key.split('.').pop() }) }))

import NodeGpuHealthPanel from './NodeGpuHealthPanel.vue'

const stubs = {
  VAlert: { template: '<div class="alert"><slot /></div>' },
  VIcon: true,
  VChip: { template: '<span class="chip"><slot /></span>' },
  VBtnToggle: { props: ['modelValue'], emits: ['update:modelValue'], template: '<div><slot /></div>' },
  // 只透传 click，避免把 variant/size 等属性当作事件监听器绑定。
  VBtn: {
    props: ['disabled', 'loading'],
    emits: ['click'],
    template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
}

/** 面板使用 v-permission 隐藏采集按钮；测试中该指令无副作用。 */
const directives = { permission: {} }

const device = (overrides: Record<string, unknown> = {}) => ({
  gpu_index: 0,
  gpu_uuid: 'GPU-aaa',
  name: 'NVIDIA H100 80GB HBM3',
  ecc_mode: 'enabled',
  ecc: { corrected_volatile: 0, uncorrected_volatile: 0, corrected_aggregate: 3, uncorrected_aggregate: 0 },
  temperature_c: 45,
  power_w: 120,
  power_limit_w: 700,
  pstate: 'P0',
  health: { level: 'warning', reasons: ['ecc_corrected_increased'] },
  ecc_delta: { corrected: 2, uncorrected: 0, comparable: true },
  ...overrides,
})

const snapshot = (overrides: Record<string, unknown> = {}) => ({
  snapshot_id: 'snapshot-1',
  collected_at: '2026-11-07T00:00:00Z',
  supported: true,
  source: 'nvidia-smi',
  driver_version: '550.54.15',
  devices: [device()],
  topology: {
    labels: ['GPU0', 'GPU1'],
    matrix: [['X', 'NV12'], ['NV12', 'X']],
    links: [{ source: 0, target: 1, kind: 'NV12', link_count: 12 }],
    nic_links: [],
  },
  ...overrides,
})

describe('NodeGpuHealthPanel', () => {
  beforeEach(() => {
    api.getNodeGpuHealthApi.mockReset()
    api.collectNodeGpuHealthApi.mockReset()
    api.getNodeGpuHealthApi.mockResolvedValue({ data: { data: snapshot() } })
    api.collectNodeGpuHealthApi.mockResolvedValue({ data: { data: { request_id: 'request-1' } } })
  })

  it('renders device health, ECC counters and the ECC delta', async () => {
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs, directives },
    })
    await flushPromises()

    expect(api.getNodeGpuHealthApi).toHaveBeenCalledWith('node-1')
    const text = wrapper.text()
    expect(text).toContain('NVIDIA H100 80GB HBM3')
    expect(text).toContain('3 / 0')
    expect(text).toContain('+2')
    expect(text).toContain('45℃')
    expect(text).toContain('ecc_corrected_increased')
  })

  it('renders the topology graph and affinity matrix', async () => {
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs, directives },
    })
    await flushPromises()

    expect(wrapper.find('svg').exists()).toBe(true)
    expect(wrapper.findAll('line')).toHaveLength(1)
    expect(wrapper.text()).toContain('GPU0 ↔ GPU1 · NV12 · 12')
    ;(wrapper.vm as unknown as { topologyView: 'graph' | 'matrix' }).topologyView = 'matrix'
    await flushPromises()
    expect(wrapper.text()).toContain('NV12')
    expect(wrapper.find('.node-gpu-health__matrix-cell.is-nvlink').exists()).toBe(true)
  })

  it('renders PHB+SYS topology grouped by host-bridge domain with a no-direct-link notice', async () => {
    api.getNodeGpuHealthApi.mockResolvedValue({
      data: {
        data: snapshot({
          topology: {
            labels: ['GPU0', 'GPU1', 'GPU2', 'GPU3', 'GPU4'],
            matrix: [
              ['X', 'PHB', 'PHB', 'SYS', 'SYS'],
              ['PHB', 'X', 'PHB', 'SYS', 'SYS'],
              ['PHB', 'PHB', 'X', 'SYS', 'SYS'],
              ['SYS', 'SYS', 'SYS', 'X', 'PHB'],
              ['SYS', 'SYS', 'SYS', 'PHB', 'X'],
            ],
            links: [
              { source: 0, target: 1, kind: 'PHB', link_count: 0 },
              { source: 0, target: 2, kind: 'PHB', link_count: 0 },
              { source: 1, target: 2, kind: 'PHB', link_count: 0 },
              { source: 3, target: 4, kind: 'PHB', link_count: 0 },
              { source: 0, target: 3, kind: 'SYS', link_count: 0 },
              { source: 0, target: 4, kind: 'SYS', link_count: 0 },
              { source: 1, target: 3, kind: 'SYS', link_count: 0 },
              { source: 1, target: 4, kind: 'SYS', link_count: 0 },
              { source: 2, target: 3, kind: 'SYS', link_count: 0 },
              { source: 2, target: 4, kind: 'SYS', link_count: 0 },
            ],
            nic_links: [],
          },
        }),
      },
    })
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs, directives },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="gpu-topology-no-direct"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="gpu-topology-domain-0"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="gpu-topology-domain-1"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('GPU0–GPU2')
    expect(wrapper.text()).toContain('GPU3–GPU4')
    expect(wrapper.text()).toContain('GPU0–GPU2 ↔ GPU3–GPU4 · SYS')

    ;(wrapper.vm as unknown as { topologyView: 'graph' | 'matrix' }).topologyView = 'matrix'
    await flushPromises()
    expect(wrapper.findAll('.node-gpu-health__matrix-cell.is-pcie')).toHaveLength(8)
    expect(wrapper.findAll('.node-gpu-health__matrix-cell.is-system')).toHaveLength(12)
  })

  it('shows the ECC-unsupported notice instead of zero counters', async () => {
    api.getNodeGpuHealthApi.mockResolvedValue({
      data: {
        data: snapshot({
          devices: [device({ ecc_mode: 'unsupported', ecc: undefined, health: { level: 'unknown', reasons: [] } })],
        }),
      },
    })
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs, directives },
    })
    await flushPromises()

    // 不支持 ECC 时必须明确写"不支持"，不能用 0 冒充健康。
    expect(wrapper.text()).toContain('eccUnsupported')
  })

  it('shows the empty state when no snapshot exists', async () => {
    api.getNodeGpuHealthApi.mockResolvedValue({ data: { data: { status: 'none' } } })
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs, directives },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('empty')
    expect(wrapper.find('[data-testid="gpu-health-empty-state"]').exists()).toBe(true)
    expect(wrapper.find('.alert').exists()).toBe(false)
    expect(wrapper.find('svg').exists()).toBe(false)
  })

  it('explains that GPU health is unsupported without an NVIDIA driver', async () => {
    api.getNodeGpuHealthApi.mockResolvedValue({
      data: { data: { supported: false, devices: [], topology: null, collected_at: '2026-11-07T00:00:00Z' } },
    })
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs, directives },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('unsupported')
    expect(wrapper.find('[data-testid="gpu-health-unsupported-state"]').exists()).toBe(true)
    expect(wrapper.find('.alert').exists()).toBe(false)
  })

  it('formats raw ISO collected_at timestamps for browser display', async () => {
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs, directives },
    })
    await flushPromises()
    expect(wrapper.text()).not.toContain('2026-11-07T00:00:00Z')
  })

  it('reports a load failure instead of rendering stale data', async () => {
    api.getNodeGpuHealthApi.mockRejectedValue(new Error('boom'))
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs, directives },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('loadFailed')
  })

  it('dispatches a collection with a generated idempotency key', async () => {
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { stubs, directives },
    })
    await flushPromises()

    await wrapper.find('[data-testid="gpu-health-collect"]').trigger('click')
    await flushPromises()

    expect(api.collectNodeGpuHealthApi).toHaveBeenCalledTimes(1)
    const [nodeUuid, idempotencyKey] = api.collectNodeGpuHealthApi.mock.calls[0]
    expect(nodeUuid).toBe('node-1')
    expect(idempotencyKey).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('refuses to collect while the node is offline', async () => {
    const wrapper = mount(NodeGpuHealthPanel, {
      props: { nodeUuid: 'node-1', online: false },
      global: { stubs, directives },
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="gpu-health-collect"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('offline')
  })

  it('does not poll on a timer', async () => {
    vi.useFakeTimers()
    try {
      mount(NodeGpuHealthPanel, {
        props: { nodeUuid: 'node-1', online: true },
        global: { stubs, directives },
      })
      await vi.advanceTimersByTimeAsync(60_000)
      // 挂载时读取一次，之后不得有任何周期性请求。
      expect(api.getNodeGpuHealthApi).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})