import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'

const xtermMocks = vi.hoisted(() => ({
  disposed: vi.fn(),
  showError: vi.fn(),
}))

vi.mock('@xterm/xterm', () => ({
  Terminal: class TerminalMock {
    cols = 80
    rows = 24
    element: HTMLElement | undefined

    loadAddon() {}
    open(element: HTMLElement) { this.element = element }
    onKey() { return { dispose: vi.fn() } }
    write() {}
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

import NodeTerminal from './nodeTerminal.vue'

type Handler = (data?: unknown) => void

const createClient = () => {
  const handlers = new Map<string, Set<Handler>>()
  const client = {
    send: vi.fn((_action: string, _data?: unknown) => true),
    subscribe: vi.fn((action: string, handler: Handler) => {
      const actionHandlers = handlers.get(action) || new Set<Handler>()
      actionHandlers.add(handler)
      handlers.set(action, actionHandlers)
      return () => actionHandlers.delete(handler)
    }),
    subscribeAll: vi.fn(() => vi.fn()),
  }
  return {
    client,
    emit(action: string, data?: unknown) {
      handlers.get(action)?.forEach(handler => handler(data))
    },
  }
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
    xtermMocks.showError.mockReset()
  })

  it('does not close a server terminal when no login was requested', () => {
    const { client } = createClient()
    const wrapper = mount(NodeTerminal, {
      props: { client, node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })

    wrapper.unmount()

    expect(client.send).not.toHaveBeenCalledWith('terminal:close')
    expect(xtermMocks.disposed).toHaveBeenCalledOnce()
  })

  it('keeps a rejected automatic login idle and does not invent a close', () => {
    const { client } = createClient()
    client.send.mockReturnValue(false)
    const wrapper = mount(NodeTerminal, {
      props: { client, node_uuid: 'node-1', online: true, os: 'Windows' },
      global: globalOptions,
    })

    wrapper.unmount()

    expect(client.send.mock.calls.map(([action]) => action)).toEqual(['terminal:login'])
  })

  it('closes each ready session once when switching terminal to another panel and back', async () => {
    const { client, emit } = createClient()
    const showTerminal = ref(true)
    const Harness = defineComponent({
      setup() {
        return () => showTerminal.value
          ? h(NodeTerminal, {
              client,
              node_uuid: 'node-1',
              online: true,
              os: 'Linux',
            })
          : h('div', { 'data-testid': 'other-panel' })
      },
    })
    const wrapper = mount(Harness, { global: globalOptions })

    emit('terminal:ready')
    showTerminal.value = false
    await nextTick()
    expect(client.send.mock.calls.filter(([action]) => action === 'terminal:close')).toHaveLength(1)

    showTerminal.value = true
    await nextTick()
    emit('terminal:ready')
    showTerminal.value = false
    await nextTick()
    expect(client.send.mock.calls.filter(([action]) => action === 'terminal:close')).toHaveLength(2)

    wrapper.unmount()
    expect(client.send.mock.calls.filter(([action]) => action === 'terminal:close')).toHaveLength(2)
  })

  it('closes an opening session on a rapid switch but never closes it twice', async () => {
    const { client, emit } = createClient()
    const wrapper = mount(NodeTerminal, {
      props: { client, node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })

    await wrapper.get('[data-testid="login"]').trigger('click')
    await wrapper.get('[data-testid="close"]').trigger('click')
    wrapper.unmount()

    expect(client.send.mock.calls.find(([action]) => action === 'terminal:close')).toEqual([
      'terminal:close',
    ])
    expect(client.send.mock.calls.map(([action]) => action)).toEqual([
      'terminal:login',
      'terminal:close',
    ])

    const second = mount(NodeTerminal, {
      props: { client, node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })
    await second.get('[data-testid="login"]').trigger('click')
    emit('terminal:login_failed')
    second.unmount()

    expect(client.send.mock.calls.map(([action]) => action)).toEqual([
      'terminal:login',
      'terminal:close',
      'terminal:login',
    ])
  })

  it('surfaces a rejected input or resize operation from the backend', () => {
    const { client, emit } = createClient()
    const wrapper = mount(NodeTerminal, {
      props: { client, node_uuid: 'node-1', online: true, os: 'Linux' },
      global: globalOptions,
    })

    emit('terminal:error', {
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
