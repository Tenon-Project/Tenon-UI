import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  saveAs: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: (...args: unknown[]) => mocks.get(...args),
    post: (...args: unknown[]) => mocks.post(...args),
  },
}))

vi.mock('file-saver', () => ({
  saveAs: (...args: unknown[]) => mocks.saveAs(...args),
}))

import terminalCommandAudit from './terminal_command_audit'
import terminalReplay from './terminal_replay'

describe('terminal record audit APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.get.mockResolvedValue({ data: [] })
    mocks.post.mockResolvedValue({ data: {} })
  })

  it('uses the audit namespace for terminal record tree and download APIs', async () => {
    await terminalCommandAudit.load_node_list()
    terminalCommandAudit.load_node_terminal_user_list('node-1')
    terminalCommandAudit.load_user_terminal_session_list('node-1', 'user-1')
    mocks.get.mockResolvedValueOnce({ data: new Blob(['cast']) })
    await terminalCommandAudit.open_download_session_window('node-1', 'session-1')

    expect(mocks.get).toHaveBeenNthCalledWith(1, '/api/audit/terminal-records/nodes')
    expect(mocks.get).toHaveBeenNthCalledWith(2, '/api/audit/terminal-records/users', {
      params: { node_uuid: 'node-1' },
    })
    expect(mocks.get).toHaveBeenNthCalledWith(3, '/api/audit/terminal-records/sessions', {
      params: { node_uuid: 'node-1', user_id: 'user-1' },
    })
    expect(mocks.get).toHaveBeenNthCalledWith(4, '/api/audit/terminal-records/download', {
      params: { node_uuid: 'node-1', session_uuid: 'session-1' },
      responseType: 'blob',
    })
    expect(mocks.saveAs).toHaveBeenCalledWith(expect.any(Blob), 'session-1.cast')
  })

  it('uses the audit namespace for terminal replay and analysis APIs', () => {
    terminalReplay.getCast('node-1', 'session-1')
    terminalReplay.getCommands('node-1', 'session-1')
    terminalReplay.getAnalysis('node-1', 'session-1')
    terminalReplay.triggerAnalysis('node-1', 'session-1')
    terminalReplay.askQuestion('node-1', 'session-1', 'what happened?')

    expect(mocks.get).toHaveBeenNthCalledWith(1, '/api/audit/terminal-records/session-1/cast', {
      params: { node_uuid: 'node-1' },
    })
    expect(mocks.get).toHaveBeenNthCalledWith(2, '/api/audit/terminal-records/session-1/commands', {
      params: { node_uuid: 'node-1' },
    })
    expect(mocks.get).toHaveBeenNthCalledWith(3, '/api/audit/terminal-records/session-1/analysis', {
      params: { node_uuid: 'node-1' },
    })
    expect(mocks.post).toHaveBeenNthCalledWith(1, '/api/audit/terminal-records/session-1/analyze', null, {
      params: { node_uuid: 'node-1' },
    })
    expect(mocks.post).toHaveBeenNthCalledWith(2, '/api/audit/terminal-records/session-1/ask', {
      question: 'what happened?',
    }, {
      params: { node_uuid: 'node-1' },
    })
  })
})
