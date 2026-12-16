import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import PerformancePanel from './PerformancePanel.vue'
import processListSource from '../../../../components/nodeControl/processList.vue?raw'
import dockerManagerSource from '../../../../components/nodeControl/nodeDockerManager.vue?raw'
import terminalSource from '../../../../components/nodeControl/nodeTerminal.vue?raw'
import fileManagerSource from '../../../../components/nodeControl/nodeFileManager.vue?raw'
import performanceRecordSource from '../../../../components/nodeControl/nodePerformanceRecord.vue?raw'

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

  it('pauses process-stream polling while the page is hidden and uses PollingClient without fixed intervals', () => {
    expect(processListSource).not.toContain('setInterval(')
    expect(processListSource).toContain('PollingClient')
    expect(processListSource).toContain('v-data-table-virtual')
    expect(processListSource).toContain("document.addEventListener('visibilitychange'")
    expect(processListSource).toContain("document.visibilityState === 'hidden'")
  })

  it('routes low-frequency Docker, file, process, and performance controls through REST APIs without raw sockets', () => {
    for (const [name, source] of [
      ['nodeDockerManager.vue', dockerManagerSource],
      ['nodeFileManager.vue', fileManagerSource],
      ['processList.vue', processListSource],
      ['nodePerformanceRecord.vue', performanceRecordSource],
      ['nodeTerminal.vue', terminalSource],
    ] as const) {
      expect(source, name).not.toContain('new WebSocket')
      expect(source, name).not.toContain('getSocket')
      expect(source, name).not.toContain('/ws/')
      expect(source, name).not.toContain("from 'axios'")
      expect(source, name).not.toContain('from "axios"')
    }
    expect(dockerManagerSource).not.toContain("props.client.send('docker:request'")
    expect(dockerManagerSource).toContain('@/shared/api/node_docker')
    expect(fileManagerSource).toContain('@/shared/api/node_manager')
    expect(performanceRecordSource).toContain('@/shared/api/node_manager')
    expect(terminalSource).toContain('createNodeWebSocket')
  })
})
