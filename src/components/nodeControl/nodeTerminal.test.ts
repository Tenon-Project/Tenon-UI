import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

const xtermMocks = vi.hoisted(() => ({
  disposed: vi.fn(),
  written: vi.fn(),
  showError: vi.fn(),
  createNodeWebSocket: vi.fn(),
  onData: vi.fn(),
  attachCustomKeyEventHandler: vi.fn(),
}))

vi.mock('@xterm/xterm', () => ({
  Terminal: class TerminalMock {
    cols = 80
    rows = 24
    options: Record<string, unknown> = { fontSize: 14 }
    element: HTMLElement | undefined

    loadAddon() {}
    open(element: HTMLElement) { this.element = element }
    onData(handler: (data: string) => void) { xtermMocks.onData(handler); return { dispose: vi.fn() } }
    attachCustomKeyEventHandler(handler: (event: KeyboardEvent) => boolean) { xtermMocks.attachCustomKeyEventHandler(handler) }
    write(data: string) { xtermMocks.written(data) }
    clear() {}
    focus() {}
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
  triggerError: () => void
  triggerClose: () => void
}

function createFakeWsHarness() {
  const created: FakeTerminalWs[] = []
  xtermMocks.createNodeWebSocket.mockImplementation(async (
    _nodeUuid: string,
    _payload: unknown,
    config: {
      onopen?: (client: unknown) => void
      onmessage?: (ev: MessageEvent) => void
      onerror?: (client: unknown) => void
      onclose?: (client: unknown) => void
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
      triggerError: () => config.onerror?.(wsClient),
      triggerClose: () => config.onclose?.(wsClient),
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
    VCard: { template: '<div><slot /></div>' },
    VCardText: { template: '<div><slot /></div>' },
    VAvatar: { template: '<div><slot /></div>' },
    VChip: { template: '<span><slot /></span>' },
    VIcon: { template: '<i />' },
    VTextField: {
      props: ['modelValue'],
      emits: ['update:modelValue'],
      template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
    },
    VBtn: { template: '<button><slot /></button>' },
    NodeOfflineOverlay: { template: '<div />' },
  },
}

describe('nodeTerminal pure local PTY session lifecycle', () => {
  beforeEach(() => {
    xtermMocks.disposed.mockReset()
    xtermMocks.written.mockReset()
    xtermMocks.showError.mockReset()
    xtermMocks.createNodeWebSocket.mockReset()
    xtermMocks.onData.mockReset()
    xtermMocks.attachCustomKeyEventHandler.mockReset()
  })

  it('does not open a ws or close a server terminal when no connect was requested on Linux', () => {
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
    expect(xtermMocks.showError).toHaveBeenCalledWith(null, 'ticket failed')
  })

  it('opens a pure local PTY ws without SSH password and closes cleanly on panel switch', async () => {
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

    await wrapper.get('[data-testid="terminal-username-input"]').setValue('ops')
    await wrapper.get('[data-testid="terminal-connect"]').trigger('click')
    await flushPromises()
    expect(xtermMocks.createNodeWebSocket).toHaveBeenCalledWith(
      'node-1',
      { kind: 'terminal', os_user: 'ops', cols: 80, rows: 24 },
      expect.any(Object),
    )
    created[0].open()
    expect(created[0].sent.map(item => item.action)).toEqual(['terminal:login'])
    expect(created[0].sent[0].data).toEqual({ os_user: 'ops', cols: 80, rows: 24 })

    created[0].emitServerFrame('terminal:ready', { session_id: 'sess-1' })
    created[0].emitServerFrame('terminal:output', 'hello')
    expect(xtermMocks.written).toHaveBeenCalledWith('hello')

    showTerminal.value = false
    await nextTick()
    expect(created[0].sent.filter(item => item.action === 'terminal:close')).toHaveLength(1)
    expect(created[0].closed.value).toBe(true)

    wrapper.unmount()
  })

  it('closes an opening session once on disconnect and handles login_failed cleanly', async () => {
    const { created } = createFakeWsHarness()
    const wrapper = mount(NodeTerminal, {
      props: { node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })

    await wrapper.get('[data-testid="terminal-connect"]').trigger('click')
    await flushPromises()
    created[0].open()
    await wrapper.get('[data-testid="terminal-disconnect"]').trigger('click')
    wrapper.unmount()

    expect(created[0].sent.map(item => item.action)).toEqual(['terminal:login', 'terminal:close'])

    const second = mount(NodeTerminal, {
      props: { node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })
    await second.get('[data-testid="terminal-connect"]').trigger('click')
    await flushPromises()
    created[1].open()
    created[1].emitServerFrame('terminal:login_failed', { reason: 'bad user' })
    await nextTick()
    expect(second.find('[data-testid="terminal-error"]').text()).toContain('bad user')
    second.unmount()

    expect(created[1].sent.map(item => item.action)).toEqual(['terminal:login'])
    expect(created[1].closed.value).toBe(true)
    expect(xtermMocks.showError).toHaveBeenCalledWith(null, 'bad user')
  })

  it('resets connecting state and surfaces error when ws closes or errors before terminal:ready', async () => {
    const { created } = createFakeWsHarness()
    const wrapper = mount(NodeTerminal, {
      props: { node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })

    await wrapper.get('[data-testid="terminal-connect"]').trigger('click')
    await flushPromises()
    expect((wrapper.vm as any).connecting).toBe(true)

    created[0].triggerError()
    created[0].triggerClose()
    await nextTick()

    expect((wrapper.vm as any).connecting).toBe(false)
    expect(created[0].closed.value).toBe(true)
    expect(xtermMocks.showError).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="terminal-error"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('surfaces a rejected input or resize operation from the gateway', async () => {
    const { created } = createFakeWsHarness()
    const wrapper = mount(NodeTerminal, {
      props: { node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })

    await wrapper.get('[data-testid="terminal-connect"]').trigger('click')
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
  it('uses xterm data once, refuses oversized frames and retains unsent draft', async () => {
    const { created } = createFakeWsHarness()
    const wrapper = mount(NodeTerminal, { props: { node_uuid: 'node-1', online: true, os: 'Linux' }, global: globalOptions })
    await wrapper.get('[data-testid="terminal-connect"]').trigger('click')
    await flushPromises()
    created[0].open()
    created[0].emitServerFrame('terminal:ready', { session_id: 'sess-1' })
    await nextTick()
    expect(xtermMocks.onData).toHaveBeenCalledOnce()
    const data = xtermMocks.onData.mock.calls[0][0] as (value: string) => void
    data('中文\rtext')
    data('\u0003')
    // 180K NULs become >1MiB after JSON escaping; do not send a partial command.
    data('\u0000'.repeat(180_000))
    expect(created[0].sent.filter(frame => frame.action === 'terminal:input').map(frame => frame.data)).toEqual(['中文\rtext', '\u0003'])
    expect(xtermMocks.showError).toHaveBeenCalledWith(null, 'node.control.terminal.inputTooLarge')
    const command = wrapper.get('.terminal-input-bar input')
    await command.setValue('retained')
    const vm = wrapper.vm as unknown as { connecting: boolean }
    expect(vm.connecting).toBe(false)
    await wrapper.get('[data-testid="terminal-disconnect"]').trigger('click')
    await command.trigger('keydown', { key: 'Enter' })
    expect((command.element as HTMLInputElement).value).toBe('retained')
    data('late-input')
    expect(created[0].sent.filter(frame => frame.action === 'terminal:input')).toHaveLength(2)
    wrapper.unmount()
  })

})
