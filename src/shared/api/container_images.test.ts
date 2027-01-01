import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  put: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({
  default: {
    get: mocks.get,
    post: mocks.post,
    patch: mocks.patch,
    delete: mocks.delete,
    put: mocks.put,
  },
}))

import containerImagesApi from './container_images'

describe('container image api', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.patch.mockReset()
    mocks.delete.mockReset()
    mocks.put.mockReset()
  })

  it('builds the registry credential and immutable endpoints', async () => {
    mocks.post.mockResolvedValue({ data: {} })
    mocks.patch.mockResolvedValue({ data: {} })

    await containerImagesApi.issueS3Credentials({
      image_id: 'image-1',
      mode: 'download',
      expires: 3600,
    })
    expect(mocks.post).toHaveBeenCalledWith('/api/container-images/sts', {
      image_id: 'image-1',
      mode: 'download',
      expires: 3600,
    })

    await containerImagesApi.createPullSession({
      image_id: 'image-1',
      expires: 3600,
    })
    expect(mocks.post).toHaveBeenCalledWith('/api/container-images/pull-sessions', {
      image_id: 'image-1',
      expires: 3600,
    })

    await containerImagesApi.toggleImmutable('image-1', { immutable: true })
    expect(mocks.patch).toHaveBeenCalledWith('/api/container-images/image-1/immutable', {
      immutable: true,
    })
  })

  it('builds image, task, push session, and build context endpoints', async () => {
    mocks.get.mockResolvedValue({ data: {} })
    mocks.put.mockResolvedValue({ data: {} })
    mocks.post.mockResolvedValue({ data: {} })

    await containerImagesApi.updateImage('image-1', { description: 'updated' })
    expect(mocks.put).toHaveBeenCalledWith('/api/container-images/image-1', { description: 'updated' })

    await containerImagesApi.getImageDetail('image-1', { include_layers: true, platform_digest: 'sha256:abc' })
    expect(mocks.get).toHaveBeenCalledWith('/api/container-images/image-1', { params: { include_layers: true, platform_digest: 'sha256:abc' } })

    await containerImagesApi.getImportTask('import-1')
    expect(mocks.get).toHaveBeenCalledWith('/api/container-images/imports/import-1')

    await containerImagesApi.getBuildTask('build-1')
    expect(mocks.get).toHaveBeenCalledWith('/api/container-images/builds/build-1')

    await containerImagesApi.listPushSessions({ page: 1, pageSize: 5 })
    expect(mocks.get).toHaveBeenCalledWith('/api/container-images/push-sessions', { params: { page: 1, pageSize: 5 } })

    await containerImagesApi.revokePushSession('session-1')
    expect(mocks.post).toHaveBeenCalledWith('/api/container-images/push-sessions/session-1/revoke')
    await containerImagesApi.getPushSession('session-1')
    expect(mocks.get).toHaveBeenCalledWith('/api/container-images/push-sessions/session-1')

    await containerImagesApi.getBuildContextVersion('context-1', 'version-1', { include_url: true })
    expect(mocks.get).toHaveBeenCalledWith(
      '/api/container-images/build-contexts/context-1/versions/version-1',
      { params: { include_url: true } },
    )

    await containerImagesApi.updateBuildContext('context-1', { name: 'runtime' })
    expect(mocks.put).toHaveBeenCalledWith('/api/container-images/build-contexts/context-1', { name: 'runtime' })
  })
})
