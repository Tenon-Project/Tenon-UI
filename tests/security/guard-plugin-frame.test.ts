import { defineComponent, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/api/guard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api/guard')>()
  return {
    ...actual,
    guardPluginCardUi: vi.fn(async (kindId: string) => ({
      kind_id: kindId,
      plugin_id: 'demo-plugin',
      srcdoc: '<!doctype html><html><body><div>Mocked Plugin UI</div></body></html>',
      sha256: 'mock-sha',
    })),
  }
})

import PluginFrameCard from '@/features/guard-cards/core/PluginFrameCard.vue'
import GuardCardShell from '@/features/guard-cards/core/GuardCardShell.vue'
import ConfirmZone from '@/features/guard-cards/core/ConfirmZone.vue'
import GuardApprovalDetail from '@/features/guard-cards/surfaces/GuardApprovalDetail.vue'
import type {
  GuardPluginCardUiPayload,
  GuardPreviewBlock,
  GuardPreviewHeadline,
  GuardRequestItem,
} from '@/shared/api/guard'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

function makePayload(overrides: Partial<GuardPluginCardUiPayload> = {}): GuardPluginCardUiPayload {
  return {
    kind_id: 'plugin.demo.action',
    plugin_id: 'demo-plugin',
    srcdoc: '<!doctype html><html><body><div id="app">Plugin UI</div></body></html>',
    sha256: 'abc123',
    ...overrides,
  }
}

function mountFrameCard(options: {
  pluginId?: string
  kindId?: string
  blocks?: GuardPreviewBlock[]
  headline?: GuardPreviewHeadline | null
  timeoutMs?: number
  loadCard?: (kindId: string, signal?: AbortSignal) => Promise<GuardPluginCardUiPayload>
} = {}) {
  return mount(PluginFrameCard, {
    props: {
      pluginId: options.pluginId ?? 'demo-plugin',
      kindId: options.kindId ?? 'plugin.demo.action',
      blocks: options.blocks ?? [{ type: 'summary', text: '插件操作摘要' }],
      headline: options.headline ?? {
        action: 'execute',
        object_kind: 'plugin',
        object_label: 'demo-plugin',
      },
      timeoutMs: options.timeoutMs ?? 3000,
      loadCard: options.loadCard ?? vi.fn(async () => makePayload()),
    },
    global: {
      plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
    },
  })
}

function attachIframeWindow(wrapper: ReturnType<typeof mount>): {
  postMessage: ReturnType<typeof vi.fn>
  contentWindow: Window
} {
  const iframe = wrapper.find('[data-test="plugin-guard-iframe"]').element as HTMLIFrameElement
  const postMessage = vi.fn()
  const contentWindow = { postMessage } as unknown as Window
  Object.defineProperty(iframe, 'contentWindow', {
    value: contentWindow,
    configurable: true,
  })
  return { postMessage, contentWindow }
}

describe('PluginFrameCard zero-trust sandbox boundary', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('renders strict sandbox="allow-scripts" and no-referrer inside plugin watermark container', async () => {
    const loadCard = vi.fn(async () => makePayload())
    const wrapper = mountFrameCard({ loadCard })
    await flushPromises()

    const watermark = wrapper.find('[data-test="plugin-card-watermark"]')
    expect(watermark.exists()).toBe(true)
    expect(wrapper.find('[data-test="plugin-card-badge"]').exists()).toBe(false)

    const iframe = wrapper.find('[data-test="plugin-guard-iframe"]')
    expect(iframe.exists()).toBe(true)
    const sandbox = iframe.attributes('sandbox') || ''
    expect(sandbox).toBe('allow-scripts')
    expect(sandbox).not.toContain('allow-same-origin')
    expect(sandbox).not.toContain('allow-forms')
    expect(sandbox).not.toContain('allow-popups')
    expect(sandbox).not.toContain('allow-top-navigation')
    expect(sandbox).not.toContain('allow-modals')
    expect(iframe.attributes('referrerpolicy')).toBe('no-referrer')
    expect(iframe.attributes('srcdoc')).toContain('Plugin UI')
  })

  it('posts only guard.render with whitelisted fields and never leaks receipt/token/confirm_phrase/challenge_id', async () => {
    const loadCard = vi.fn(async () => makePayload())
    const leakyHeadline = {
      action: 'deploy',
      object_kind: 'plugin',
      object_label: 'demo',
      token: 'secret-token',
      receipt: { token: 'r-secret' },
      confirm_phrase: 'DANGER',
      challenge_id: 'ch-secret',
      step_up_required: true,
    } as unknown as GuardPreviewHeadline

    const wrapper = mountFrameCard({
      loadCard,
      headline: leakyHeadline,
      blocks: [{ type: 'key_values', items: [['env', 'prod']] }],
    })
    await flushPromises()

    const { postMessage } = attachIframeWindow(wrapper)
    await wrapper.find('[data-test="plugin-guard-iframe"]').trigger('load')

    expect(postMessage).toHaveBeenCalledTimes(1)
    const [sentPayload, targetOrigin] = postMessage.mock.calls[0]
    expect(targetOrigin).toBe('*')
    expect(Object.keys(sentPayload).sort()).toEqual([
      'blocks',
      'channelId',
      'headline',
      'locale',
      'theme',
      'type',
    ])
    expect(sentPayload.type).toBe('guard.render')
    expect(typeof sentPayload.channelId).toBe('string')
    expect(sentPayload.channelId.length).toBeGreaterThan(0)
    expect(sentPayload.locale).toBe('zh-CN')
    expect(['light', 'dark']).toContain(sentPayload.theme)

    const serialized = JSON.stringify(sentPayload)
    expect(serialized).not.toContain('secret-token')
    expect(serialized).not.toContain('r-secret')
    expect(serialized).not.toContain('DANGER')
    expect(serialized).not.toContain('ch-secret')
    expect(serialized).not.toContain('step_up')
    expect(serialized).not.toContain('receipt')
    expect(serialized).not.toContain('confirm_phrase')
    expect(serialized).not.toContain('challenge_id')
  })

  it('drops forged origin, forged source, mismatched channelId, and forged confirm/approve messages', async () => {
    const loadCard = vi.fn(async () => makePayload())
    const wrapper = mountFrameCard({ loadCard, timeoutMs: 3000 })
    await flushPromises()

    const { postMessage, contentWindow } = attachIframeWindow(wrapper)
    await wrapper.find('[data-test="plugin-guard-iframe"]').trigger('load')
    const channelId = postMessage.mock.calls[0][0].channelId as string

    // 1. Forged origin (not 'null')
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'https://evil.example',
      source: contentWindow,
      data: { type: 'guard.resize', channelId, height: 420 },
    }))
    // 2. Forged source (wrong window)
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'null',
      source: window,
      data: { type: 'guard.resize', channelId, height: 420 },
    }))
    // 3. Mismatched channelId
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'null',
      source: contentWindow,
      data: { type: 'guard.resize', channelId: 'forged-channel', height: 420 },
    }))
    // 4. Forged privileged action messages even with valid origin/source/channelId
    for (const forgedType of ['guard.confirm', 'guard.approve', 'guard.submit']) {
      window.dispatchEvent(new MessageEvent('message', {
        origin: 'null',
        source: contentWindow,
        data: { type: forgedType, channelId },
      }))
    }
    await flushPromises()

    // Height stays at default 180px and timeout is NOT cleared by forged messages.
    const iframeStyle = wrapper.find('[data-test="plugin-guard-iframe"]').attributes('style') || ''
    expect(iframeStyle).toContain('height: 180px')

    vi.advanceTimersByTime(3000)
    await flushPromises()
    expect(wrapper.find('[data-test="plugin-card-fallback"]').exists()).toBe(true)
  })

  it('accepts valid guard.ready to cancel timeout and clamps guard.resize height to [80, 640]', async () => {
    const loadCard = vi.fn(async () => makePayload())
    const wrapper = mountFrameCard({ loadCard, timeoutMs: 3000 })
    await flushPromises()

    const { postMessage, contentWindow } = attachIframeWindow(wrapper)
    await wrapper.find('[data-test="plugin-guard-iframe"]').trigger('load')
    const channelId = postMessage.mock.calls[0][0].channelId as string

    window.dispatchEvent(new MessageEvent('message', {
      origin: 'null',
      source: contentWindow,
      data: { type: 'guard.ready', channelId },
    }))

    vi.advanceTimersByTime(5000)
    await flushPromises()
    expect(wrapper.find('[data-test="plugin-card-fallback"]').exists()).toBe(false)

    // Too small -> 80
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'null',
      source: contentWindow,
      data: { type: 'guard.resize', channelId, height: 12 },
    }))
    await flushPromises()
    expect(wrapper.find('[data-test="plugin-guard-iframe"]').attributes('style')).toContain('height: 80px')

    // Valid middle -> 360
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'null',
      source: contentWindow,
      data: { type: 'guard.resize', channelId, height: 360 },
    }))
    await flushPromises()
    expect(wrapper.find('[data-test="plugin-guard-iframe"]').attributes('style')).toContain('height: 360px')

    // Too large -> 640
    window.dispatchEvent(new MessageEvent('message', {
      origin: 'null',
      source: contentWindow,
      data: { type: 'guard.resize', channelId, height: 2400 },
    }))
    await flushPromises()
    expect(wrapper.find('[data-test="plugin-guard-iframe"]').attributes('style')).toContain('height: 640px')

    // Invalid height values ignored -> remains 640
    for (const badHeight of [0, -50, Number.NaN, Number.POSITIVE_INFINITY, '300']) {
      window.dispatchEvent(new MessageEvent('message', {
        origin: 'null',
        source: contentWindow,
        data: { type: 'guard.resize', channelId, height: badHeight },
      }))
    }
    await flushPromises()
    expect(wrapper.find('[data-test="plugin-guard-iframe"]').attributes('style')).toContain('height: 640px')
  })

  it('falls back to GenericCard on request failure, empty srcdoc, iframe error, and 3000ms timeout', async () => {
    // 1. Request failure
    const failLoader = vi.fn(async () => {
      throw new Error('network error')
    })
    const failWrapper = mountFrameCard({
      loadCard: failLoader,
      blocks: [{ type: 'summary', text: '失败降级摘要' }],
    })
    await flushPromises()
    expect(failWrapper.find('[data-test="plugin-card-fallback"]').exists()).toBe(true)
    expect(failWrapper.find('[data-test="generic-guard-card"]').text()).toContain('失败降级摘要')
    expect(failWrapper.find('[data-test="plugin-guard-iframe"]').exists()).toBe(false)

    // 2. Empty srcdoc
    const emptyLoader = vi.fn(async () => makePayload({ srcdoc: '   ' }))
    const emptyWrapper = mountFrameCard({
      loadCard: emptyLoader,
      blocks: [{ type: 'summary', text: '空文档降级摘要' }],
    })
    await flushPromises()
    expect(emptyWrapper.find('[data-test="plugin-card-fallback"]').exists()).toBe(true)
    expect(emptyWrapper.find('[data-test="generic-guard-card"]').text()).toContain('空文档降级摘要')

    // 3. Iframe @error
    const errWrapper = mountFrameCard({
      loadCard: vi.fn(async () => makePayload()),
      blocks: [{ type: 'summary', text: '错误降级摘要' }],
    })
    await flushPromises()
    await errWrapper.find('[data-test="plugin-guard-iframe"]').trigger('error')
    await flushPromises()
    expect(errWrapper.find('[data-test="plugin-card-fallback"]').exists()).toBe(true)

    // 4. 3000ms timeout
    const timeoutWrapper = mountFrameCard({
      loadCard: vi.fn(async () => makePayload()),
      timeoutMs: 3000,
      blocks: [{ type: 'summary', text: '超时降级摘要' }],
    })
    await flushPromises()
    expect(timeoutWrapper.find('[data-test="plugin-guard-iframe"]').exists()).toBe(true)
    vi.advanceTimersByTime(3000)
    await flushPromises()
    expect(timeoutWrapper.find('[data-test="plugin-card-fallback"]').exists()).toBe(true)
    expect(timeoutWrapper.find('[data-test="generic-guard-card"]').text()).toContain('超时降级摘要')
  })

  it('aborts in-flight card fetch when kindId changes or component unmounts', async () => {
    const signals: AbortSignal[] = []
    const loadCard = vi.fn((_kindId: string, signal?: AbortSignal) => {
      if (signal) signals.push(signal)
      return new Promise<GuardPluginCardUiPayload>(() => {})
    })

    const wrapper = mountFrameCard({ kindId: 'plugin.a.op', loadCard })
    expect(signals).toHaveLength(1)
    expect(signals[0].aborted).toBe(false)

    await wrapper.setProps({ kindId: 'plugin.b.op' })
    expect(signals[0].aborted).toBe(true)
    expect(signals).toHaveLength(2)
    expect(signals[1].aborted).toBe(false)

    wrapper.unmount()
    expect(signals[1].aborted).toBe(true)
  })

  it('keeps ConfirmZone outside the plugin iframe and omits iframe on confirm step in GuardCardShell', async () => {
    const Harness = defineComponent({
      components: { GuardCardShell, ConfirmZone },
      setup() {
        const phrase = ref('')
        const code = ref('')
        const method = ref('totp')
        return { phrase, code, method }
      },
      template: `
        <GuardCardShell
          kind-id="plugin.demo.action"
          :risk="2"
          confirm-strength="type_phrase"
          confirm-phrase="CONFIRM-DEMO"
          :preview="{ blocks: [{ type: 'summary', text: '插件自定义内容' }] }"
          :plugin-card-ui="{ plugin_id: 'demo-plugin', kind_id: 'plugin.demo.action' }"
        >
          <template #confirm="{ mode }">
            <ConfirmZone
              v-model:phrase="phrase"
              v-model:step-up-code="code"
              v-model:step-up-method="method"
              :mode="mode"
              confirm-strength="type_phrase"
              confirm-phrase="CONFIRM-DEMO"
            />
          </template>
        </GuardCardShell>
      `,
    })

    const wrapper = mount(Harness, {
      global: {
        plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
      },
    })
    await flushPromises()

    // Content step renders PluginFrameCard watermark container, ConfirmZone is not inside it.
    const watermark = wrapper.find('[data-test="plugin-card-watermark"]')
    expect(watermark.exists()).toBe(true)
    expect(watermark.find('[data-test="confirm-zone"]').exists()).toBe(false)
    expect(watermark.find('[data-test="guard-confirm-btn"]').exists()).toBe(false)

    // Advance to confirm step: PluginFrameCard must NOT render in confirm step; ConfirmZone renders outside any iframe.
    await wrapper.find('[data-test="wizard-next-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="plugin-card-watermark"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="confirm-zone"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="guard-confirm-btn"]').exists()).toBe(true)
  })

  it('renders PluginFrameCard instead of #empty fallback in GuardApprovalDetail when plugin_card_ui is set with empty blocks', async () => {
    const request: GuardRequestItem = {
      id: 'req-plugin-1',
      kind_id: 'plugin.demo.action',
      requester_user_id: 1,
      scope_kind: 'plugin',
      scope_id: 'demo-plugin',
      risk: 2,
      revision: 1,
      payload_hash: 'h1',
      status: 'pending',
      current_stage: 0,
      summary: '插件审批',
      created_at: '2026-12-13T08:00:00Z',
      updated_at: '2026-12-13T08:00:00Z',
      decided_at: null,
      stages: [],
      preview: { blocks: [] },
      plugin_card_ui: { plugin_id: 'demo-plugin', kind_id: 'plugin.demo.action' },
      payload: { target: 'demo' },
    }

    const wrapper = mount(GuardApprovalDetail, {
      props: { request },
      global: {
        plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
      },
    })
    await flushPromises()

    expect(wrapper.find('[data-test="plugin-card-watermark"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="approval-detail-fallback"]').exists()).toBe(false)
  })
})
