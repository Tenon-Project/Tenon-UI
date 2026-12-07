import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

const xtermMocks = vi.hoisted(() => ({
  disposed: vi.fn(),
  written: vi.fn(),
  showError: vi.fn(),
  createNodeWebSocket: vi.fn(),
}))

vi.mock('@xterm/xterm', () => ({
  Terminal: class TerminalMock {
    cols = 80
    rows = 24
    element: HTMLElement | undefined

    loadAddon() {}
    open(element: HTMLElement) { this.element = element }
    onKey() { return { dispose: vi.fn() } }
    write(data: string) { xtermMocks.written(data) }
    dispose() { xtermMocks.disposed() }
  },
}))

vi.mock('xterm-addon-fit', () => ({
  FitAddon: class FitAddonMock {
    fit() {}
  },
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showError: xtermMocks.showError },
}))

vi.mock('@/shared/realtime/client', () => ({
  createNodeWebSocket: xtermMocks.createNodeWebSocket,
}))

import NodeTerminal from './nodeTerminal.vue'

interface FakeTerminalWs {
  readonly sent: Array<{ action: string; data?: unknown }>
  readonly closed: { value: boolean }
  open: () => void
  emitServerFrame: (action: string, data?: unknown) => void
}

function createFakeWsHarness() {
  const created: FakeTerminalWs[] = []
  xtermMocks.createNodeWebSocket.mockImplementation(async (
    _nodeUuid: string,
    _payload: unknown,
    config: {
      onopen?: (client: unknown) => void
      onmessage?: (ev: MessageEvent) => void
    } = {},
  ) => {
    const sent: Array<{ action: string; data?: unknown }> = []
    const closed = { value: false }
    const wsClient = {
      readyState: 1,
      send: vi.fn((raw: string) => { sent.push(JSON.parse(raw)) }),
      sendJson: vi.fn((payload: { action: string; data?: unknown }) => { sent.push(payload) }),
      onMessage: vi.fn(),
      offMessage: vi.fn(),
      close: vi.fn(() => { closed.value = true }),
    }
    const harness: FakeTerminalWs = {
      sent,
      closed,
      open: () => config.onopen?.(wsClient),
      emitServerFrame: (action: string, data?: unknown) => {
        config.onmessage?.(new MessageEvent('message', { data: JSON.stringify({ action, data }) }))
      },
    }
    created.push(harness)
    return wsClient
  })
  return { created }
}

const globalOptions = {
  mocks: { $t: (key: string) => key },
  stubs: {
    VSheet: { template: '<section><slot /></section>' },
    VRow: { template: '<div><slot /></div>' },
    VCol: { template: '<div><slot /></div>' },
    VTextField: { template: '<input />' },
    VBtn: { template: '<button><slot /></button>' },
    NodeOfflineOverlay: { template: '<div />' },
    TerminalLogin: {
      props: ['sendRequest'],
      template: `
        <div>
          <button data-testid="login" @click="sendRequest('terminal:login', { username: 'root' })">login</button>
          <button data-testid="close" @click="sendRequest('terminal:close', {})">close</button>
        </div>
      `,
    },
  },
}

describe('nodeTerminal session lifecycle', () => {
  beforeEach(() => {
    xtermMocks.disposed.mockReset()
    xtermMocks.written.mockReset()
    xtermMocks.showError.mockReset()
    xtermMocks.createNodeWebSocket.mockReset()
  })

  it('does not open a ws or close a server terminal when no login was requested', () => {
    const { created } = createFakeWsHarness()
    const wrapper = mount(NodeTerminal, {
      props: { node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })

    wrapper.unmount()

    expect(created).toHaveLength(0)
    expect(xtermMocks.disposed).toHaveBeenCalledOnce()
  })

  it('keeps a failed automatic Windows ticket login idle and does not invent a close', async () => {
    xtermMocks.createNodeWebSocket.mockRejectedValueOnce(new Error('ticket failed'))
    const wrapper = mount(NodeTerminal, {
      props: { node_uuid: 'node-1', online: true, os: 'Windows' },
      global: globalOptions,
    })

    await flushPromises()
    wrapper.unmount()

    expect(xtermMocks.createNodeWebSocket).toHaveBeenCalledWith(
      'node-1',
      { kind: 'terminal', cols: 80, rows: 24 },
      expect.any(Object),
    )
    expect(xtermMocks.showError).toHaveBeenCalled()
  })

  it('opens a dedicated terminal ws with one-time ticket on login and closes cleanly on panel switch', async () => {
    const { created } = createFakeWsHarness()
    const showTerminal = ref(true)
    const Harness = defineComponent({
      setup() {
        return () => showTerminal.value
          ? h(NodeTerminal, {
              node_uuid: 'node-1',
              online: true,
              os: 'Linux',
            })
          : h('div', { 'data-testid': 'other-panel' })
      },
    })
    const wrapper = mount(Harness, { global: globalOptions })

    await wrapper.get('[data-testid="login"]').trigger('click')
    await flushPromises()
    expect(xtermMocks.createNodeWebSocket).toHaveBeenCalledWith(
      'node-1',
      { kind: 'terminal', username: 'root', cols: 80, rows: 24 },
      expect.any(Object),
    )
    created[0].open()
    expect(created[0].sent.map(item => item.action)).toEqual(['terminal:login'])

    created[0].emitServerFrame('terminal:ready', { session_id: 'sess-1' })
    created[0].emitServerFrame('terminal:output', 'hello')
    expect(xtermMocks.written).toHaveBeenCalledWith('hello')

    showTerminal.value = false
    await nextTick()
    expect(created[0].sent.filter(item => item.action === 'terminal:close')).toHaveLength(1)
    expect(created[0].closed.value).toBe(true)

    wrapper.unmount()
  })

  it('closes an opening session once on rapid cancel and handles login_failed cleanly', async () => {
    const { created } = createFakeWsHarness()
    const wrapper = mount(NodeTerminal, {
      props: { node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })

    await wrapper.get('[data-testid="login"]').trigger('click')
    await flushPromises()
    created[0].open()
    await wrapper.get('[data-testid="close"]').trigger('click')
    wrapper.unmount()

    expect(created[0].sent.map(item => item.action)).toEqual(['terminal:login', 'terminal:close'])

    const second = mount(NodeTerminal, {
      props: { node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })
    await second.get('[data-testid="login"]').trigger('click')
    await flushPromises()
    created[1].open()
    created[1].emitServerFrame('terminal:login_failed', { reason: 'bad user' })
    second.unmount()

    expect(created[1].sent.map(item => item.action)).toEqual(['terminal:login'])
    expect(created[1].closed.value).toBe(true)
    expect(xtermMocks.showError).toHaveBeenCalled()
  })

  it('surfaces a rejected input or resize operation from the gateway', async () => {
    const { created } = createFakeWsHarness()
    const wrapper = mount(NodeTerminal, {
      props: { node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })

    await wrapper.get('[data-testid="login"]').trigger('click')
    await flushPromises()
    created[0].emitServerFrame('terminal:error', {
      code: 'NODE_BACKPRESSURE_LIMIT_EXCEEDED',
      operation: 'input_command',
    })

    expect(xtermMocks.showError).toHaveBeenCalledWith(
      null,
      'node.control.terminal.operationFailed',
    )
    wrapper.unmount()
  })
})
