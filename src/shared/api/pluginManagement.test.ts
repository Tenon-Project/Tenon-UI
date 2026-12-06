import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  get: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    post: mocks.post,
    get: mocks.get,
  },
}))

import { deletePluginApi, getPluginPurgeProgressApi, purgePluginDataApi, reloadPluginApi, unloadPluginApi } from './plugins'

describe('plugin management API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends backend delete confirmation payload', async () => {
    mocks.post.mockResolvedValue({ data: { status: 1 } })

    await deletePluginApi('example-agent')

    expect(mocks.post).toHaveBeenCalledWith('/api/plugins/example-agent/delete', {
      confirm: true,
      plugin_id: 'example-agent',
      cleanup_options: {},
    })
  })

  it('posts reload requests through the modern plugin API', async () => {
    mocks.post.mockResolvedValue({ data: { status: 1 } })

    await reloadPluginApi('example-agent', true)

    expect(mocks.post).toHaveBeenCalledWith('/api/plugins/example-agent/reload', {
      confirm_sandbox_disable: true,
    })
  })

  it('posts unload requests through the modern plugin API', async () => {
    mocks.post.mockResolvedValue({ data: { status: 1 } })

    await unloadPluginApi('example-agent')

    expect(mocks.post).toHaveBeenCalledWith('/api/plugins/example-agent/unload')
  })

  it('sends backend purge confirmation payload for builtin plugin data cleanup', async () => {
    mocks.post.mockResolvedValue({ data: { status: 1, data: { plugin_id: 'example-agent', status: 'purging' } } })

    await purgePluginDataApi('example-agent', { registered_data: true, local_data: true })

    expect(mocks.post).toHaveBeenCalledWith('/api/plugins/example-agent/data/purge', {
      confirm: true,
      plugin_id: 'example-agent',
      cleanup_options: { registered_data: true, local_data: true },
    })
  })

  it('defaults purge cleanup options to an empty set of switches', async () => {
    mocks.post.mockResolvedValue({ data: { status: 1 } })

    await purgePluginDataApi('example-agent')

    expect(mocks.post).toHaveBeenCalledWith('/api/plugins/example-agent/data/purge', {
      confirm: true,
      plugin_id: 'example-agent',
      cleanup_options: {},
    })
  })

  it('polls builtin plugin purge progress through the modern plugin API', async () => {
    mocks.get.mockResolvedValue({
      data: { status: 1, data: { plugin_id: 'example-agent', status: 'running', progress: 25 } },
    })

    await getPluginPurgeProgressApi('example-agent')

    expect(mocks.get).toHaveBeenCalledWith('/api/plugins/example-agent/data/purge/progress')
  })
})
