import { h } from 'vue'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Component } from 'vue'
import { createTestI18n } from '@/tests/createTestI18n'

type Spec = {
  card_key: string
  kind?: string
  tool_names: string[]
  operation_ids: string[]
  statuses: string[]
  priority: number
  label_key?: string
}

type CardMarker = Component

function markerComponent(className: string, text: string): CardMarker {
  return {
    render: () => h('div', { class: className }, text),
  } as unknown as CardMarker
}

const NODE_LIST_MARKER = 'test-node-list-card'
const NODE_DETAIL_MARKER = 'test-node-detail-card'

const SPEC_NODE_LIST: Spec = {
  card_key: 'NodeListToolCard',
  tool_names: ['node_list'],
  operation_ids: ['list_nodes'],
  statuses: [],
  priority: 100,
}

const SPEC_NODE_LIST_LEGACY: Spec = {
  card_key: 'NodeListToolCard',
  tool_names: [],
  operation_ids: ['list_nodes'],
  statuses: [],
  priority: 100,
}

const SPEC_NODE_DETAIL: Spec = {
  card_key: 'NodeDetailToolCard',
  tool_names: ['node_list'],
  operation_ids: [],
  statuses: [],
  priority: 50,
}

function nodeListCall(overrides: Record<string, unknown> = {}) {
  return {
    tool_name: 'node_list',
    status: 'completed',
    metadata: {
      result: {
        nodes: [
          { uuid: 'n-1', name: 'node-a', online: true, group_names: ['zzeshell'], os: 'LoongArch' },
          { uuid: 'n-2', name: 'node-b', online: false, group_names: [], os: 'x86' },
        ],
      },
    },
    ...overrides,
  }
}

async function renderRenderer(call: Record<string, unknown>, specs: Spec[]) {
  vi.doMock('@/shared/api/http', () => ({
    default: {
      // 响应拦截器已把 axios 层解掉：运行时返回的就是业务信封本身，
      // 成功信封的 `status` 是 1（0/-1 会走拦截器 reject 分支）。
      get: vi.fn().mockResolvedValue({ status: 1, message: '', data: { list: specs } }),
    },
  }))
  vi.doMock('@/components/agent/toolCardsRegistry', () => ({
    resolveToolCardLoader: vi.fn((cardKey: string) => {
      if (cardKey === 'NodeListToolCard') {
        return async () => ({ default: markerComponent(NODE_LIST_MARKER, 'NODE_LIST_CARD') })
      }
      if (cardKey === 'NodeDetailToolCard') {
        return async () => ({ default: markerComponent(NODE_DETAIL_MARKER, 'NODE_DETAIL_CARD') })
      }
      return null
    }),
  }))
  const { default: ToolCallRenderer } = await import(
    '@/views/agent/components/tools/ToolCallRenderer.vue'
  )
  const i18n = createTestI18n()
  return mount(ToolCallRenderer, {
    props: { call },
    global: {
      plugins: [i18n],
      stubs: { 'v-icon': true },
    },
  })
}

beforeEach(() => {
  // loadSpecs 的结果是模块级缓存：重置模块注册表，让每个用例拿到各自
  // mock 的 specs 与全新的 specsPromise。
  vi.resetModules()
  vi.unstubAllGlobals()
})

describe('ToolCallRenderer 专用卡匹配', () => {
  it('tool_names 命中即渲染专用卡（同时声明 operation_ids 不再整体否决）', async () => {
    const wrapper = await renderRenderer(nodeListCall(), [SPEC_NODE_LIST])
    await vi.waitFor(() => expect(wrapper.find('.' + NODE_LIST_MARKER).exists()).toBe(true))
    wrapper.unmount()
  })

  it('工具名未命中时，operation_ids 仍能兜底匹配历史载荷', async () => {
    const wrapper = await renderRenderer(
      nodeListCall({
        tool_name: 'some_legacy_tool',
        metadata: { operation_id: 'list_nodes' },
      }),
      [SPEC_NODE_LIST_LEGACY],
    )
    await vi.waitFor(() => expect(wrapper.find('.' + NODE_LIST_MARKER).exists()).toBe(true))
    wrapper.unmount()
  })

  it('工具名未命中且无 operation_id 时回退通用卡', async () => {
    const wrapper = await renderRenderer(
      { tool_name: 'unrelated_tool', status: 'completed', metadata: {} },
      [SPEC_NODE_LIST],
    )
    // 未匹配时组件保持 GenericToolCard：专用卡标记不应出现。
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.find('.' + NODE_LIST_MARKER).exists()).toBe(false)
    expect(wrapper.find('.' + NODE_DETAIL_MARKER).exists()).toBe(false)
    wrapper.unmount()
  })

  it('多卡都命中时取 priority 最高者', async () => {
    const high: Spec = { ...SPEC_NODE_DETAIL, card_key: 'NodeListToolCard', priority: 200 }
    const low = SPEC_NODE_DETAIL // card_key=NodeDetailToolCard, priority=50
    const wrapper = await renderRenderer(nodeListCall(), [low, high])
    await vi.waitFor(() => expect(wrapper.find('.' + NODE_LIST_MARKER).exists()).toBe(true))
    expect(wrapper.find('.' + NODE_DETAIL_MARKER).exists()).toBe(false)
    wrapper.unmount()
  })

  it('card_key 未编译进宿主时回退通用卡（不崩）', async () => {
    const unknownKey = { ...SPEC_NODE_LIST, card_key: 'NotExistCard' }
    const wrapper = await renderRenderer(nodeListCall(), [unknownKey])
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.find('.' + NODE_LIST_MARKER).exists()).toBe(false)
    wrapper.unmount()
  })

  it('specs 拉取失败时全部退化为通用卡', async () => {
    vi.doMock('@/shared/api/http', () => ({
      default: { get: vi.fn().mockRejectedValue(new Error('network down')) },
    }))
    vi.doMock('@/components/agent/toolCardsRegistry', () => ({
      resolveToolCardLoader: vi.fn().mockReturnValue(null),
    }))
    const { default: ToolCallRenderer } = await import(
      '@/views/agent/components/tools/ToolCallRenderer.vue'
    )
    const i18n = createTestI18n()
    const wrapper = mount(ToolCallRenderer, {
      props: { call: nodeListCall() },
      global: { plugins: [i18n], stubs: { 'v-icon': true } },
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(wrapper.find('.' + NODE_LIST_MARKER).exists()).toBe(false)
    wrapper.unmount()
  })
})
