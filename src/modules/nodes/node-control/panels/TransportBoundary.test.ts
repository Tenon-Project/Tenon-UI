import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import PerformancePanel from './PerformancePanel.vue'
import processListSource from '../../../../components/nodeControl/processList.vue?raw'
import dockerManagerSource from '../../../../components/nodeControl/nodeDockerManager.vue?raw'

describe('node operation transport boundary', () => {
  it('passes the typed client to a mature panel without requesting a raw websocket', () => {
    const client = {
      subscribe: vi.fn(() => vi.fn()),
      subscribeAll: vi.fn(() => vi.fn()),
      send: vi.fn(() => true),
    }

    const wrapper = mount(PerformancePanel, {
      props: { client: client as never },
      global: {
        stubs: {
          NodePerformanceRecord: {
            name: 'NodePerformanceRecord',
            props: ['client'],
            template: '<div data-testid="mature-performance" />',
          },
          VAlert: { template: '<div><slot /></div>' },
        },
      },
    })

    const maturePanel = wrapper.findComponent({ name: 'NodePerformanceRecord' })
    expect(maturePanel.exists()).toBe(true)
    expect(maturePanel.props('client')).toStrictEqual(client)
    expect('getSocket' in client).toBe(false)
  })

  it('keeps raw websocket access out of every formal operation panel', () => {
    for (const fileName of [
      'PerformancePanel.vue',
      'ProcessPanel.vue',
      'TerminalPanel.vue',
      'FilePanel.vue',
      'DockerPanel.vue',
      'RemoteDesktopPanel.vue',
    ]) {
      const source = readFileSync(fileURLToPath(new URL(fileName, import.meta.url)), 'utf8')
      expect(source, fileName).not.toContain('getSocket')
      expect(source, fileName).not.toContain(':ws=')
      expect(source, fileName).not.toContain('WebSocket')
    }
  })

  it('pauses process-stream liveness while the page is hidden and avoids fixed intervals', () => {
    expect(processListSource).not.toContain('setInterval(')
    expect(processListSource).toContain("document.addEventListener('visibilitychange'")
    expect(processListSource).toContain("document.visibilityState === 'hidden'")
  })

  it('keeps the docker workspace on the typed client instead of a raw socket', () => {
    // Docker 面板的实现在组件目录里，DockerPanel 只是薄壳；
    // 这里直接钉住实现文件，避免薄壳通过而实现私自建连。
    expect(dockerManagerSource).not.toContain('new WebSocket')
    expect(dockerManagerSource).not.toContain('getSocket')
    expect(dockerManagerSource).not.toContain('/ws/')
    expect(dockerManagerSource).toContain("props.client.send('docker:request'")
  })
})
