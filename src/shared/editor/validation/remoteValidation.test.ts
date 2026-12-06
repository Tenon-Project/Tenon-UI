import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpMock = vi.hoisted(() => ({
  post: vi.fn(),
}))

vi.mock('@/shared/api/http', () => ({ default: httpMock }))

import { isKnownValidationStrategy, runRemoteValidation } from '@/shared/editor/validation/remoteValidation'

describe('isKnownValidationStrategy', () => {
  it('只认注册过的策略名', () => {
    expect(isKnownValidationStrategy('shell-command')).toBe(true)
    expect(isKnownValidationStrategy('docker-daemon-config')).toBe(true)
    expect(isKnownValidationStrategy('arbitrary-request')).toBe(false)
    expect(isKnownValidationStrategy('')).toBe(false)
    expect(isKnownValidationStrategy(null)).toBe(false)
    expect(isKnownValidationStrategy(undefined)).toBe(false)
  })

  it('不接受原型链上的键', () => {
    expect(isKnownValidationStrategy('toString')).toBe(false)
    expect(isKnownValidationStrategy('constructor')).toBe(false)
  })
})

describe('runRemoteValidation', () => {
  beforeEach(() => {
    httpMock.post.mockReset()
  })

  it('未知策略直接返回空诊断且不发请求', async () => {
    const result = await runRemoteValidation('unknown-strategy', 'anything', { requestId: 1 })
    expect(result).toEqual({ diagnostics: [] })
    expect(httpMock.post).not.toHaveBeenCalled()
  })

  it('空命令不发起校验', async () => {
    const result = await runRemoteValidation('shell-command', '   ', { requestId: 1 })
    expect(result.diagnostics).toEqual([])
    expect(httpMock.post).not.toHaveBeenCalled()
  })

  it('命令命中禁用列表时转成 error 诊断', async () => {
    httpMock.post.mockResolvedValue({
      data: { code: 0, message: '命令已禁用', data: null },
    })
    const result = await runRemoteValidation('shell-command', 'rm -rf /', { requestId: 1 })
    expect(result.diagnostics).toHaveLength(1)
    expect(result.diagnostics[0].severity).toBe('error')
    expect(result.diagnostics[0].message).toBe('命令已禁用')
    expect(httpMock.post).toHaveBeenCalledWith(
      '/api/group-tasks/command-legal',
      { command: 'rm -rf /' },
      expect.objectContaining({ timeout: 8000 }),
    )
  })

  it('命令命中警告列表时转成 warning 诊断', async () => {
    httpMock.post.mockResolvedValue({
      data: { code: 1, message: '命令在警告列表中', data: true },
    })
    const result = await runRemoteValidation('shell-command', 'systemctl restart docker', { requestId: 2 })
    expect(result.diagnostics).toHaveLength(1)
    expect(result.diagnostics[0].severity).toBe('warning')
  })

  it('通过校验时不产生诊断', async () => {
    httpMock.post.mockResolvedValue({ data: { code: 1, message: '', data: true } })
    const result = await runRemoteValidation('shell-command', 'ls -al', { requestId: 3 })
    expect(result.diagnostics).toEqual([])
  })

  it('403 视为无权限，静默跳过且不标记不可用', async () => {
    httpMock.post.mockRejectedValue({ response: { status: 403 } })
    const result = await runRemoteValidation('shell-command', 'ls', { requestId: 4 })
    expect(result).toEqual({ diagnostics: [] })
  })

  it('401 同样静默跳过', async () => {
    httpMock.post.mockRejectedValue({ response: { status: 401 } })
    const result = await runRemoteValidation('shell-command', 'ls', { requestId: 5 })
    expect(result).toEqual({ diagnostics: [] })
  })

  it('服务异常时标记在线校验不可用', async () => {
    httpMock.post.mockRejectedValue({ response: { status: 500 } })
    const result = await runRemoteValidation('shell-command', 'ls', { requestId: 6 })
    expect(result.diagnostics).toEqual([])
    expect(result.unavailableReason).toBe('validation-unavailable')
  })

  it('网络错误同样标记不可用', async () => {
    httpMock.post.mockRejectedValue(new Error('Network Error'))
    const result = await runRemoteValidation('shell-command', 'ls', { requestId: 7 })
    expect(result.unavailableReason).toBe('validation-unavailable')
  })

  it('daemon.json 校验缺少 nodeUuid 时不发请求', async () => {
    const result = await runRemoteValidation('docker-daemon-config', '{}', { requestId: 8 })
    expect(result.diagnostics).toEqual([])
    expect(httpMock.post).not.toHaveBeenCalled()
  })

  it('daemon.json 校验按节点接口下发', async () => {
    httpMock.post.mockResolvedValue({ data: { code: 1, message: '', data: { valid: true } } })
    const result = await runRemoteValidation('docker-daemon-config', '{"debug":true}', {
      nodeUuid: 'node-uuid-1',
      requestId: 9,
    })
    expect(result.diagnostics).toEqual([])
    expect(httpMock.post).toHaveBeenCalledWith(
      '/api/nodes/node-uuid-1/docker/config/validate',
      { daemon_json: '{"debug":true}' },
      expect.objectContaining({ timeout: 8000 }),
    )
  })

  it('daemon.json 校验失败时把后端信息转成 error 诊断', async () => {
    httpMock.post.mockResolvedValue({ data: { code: 0, message: 'daemon配置必须为JSON对象' } })
    const result = await runRemoteValidation('docker-daemon-config', '[]', {
      nodeUuid: 'node-uuid-1',
      requestId: 10,
    })
    expect(result.diagnostics).toHaveLength(1)
    expect(result.diagnostics[0].severity).toBe('error')
    expect(result.diagnostics[0].message).toBe('daemon配置必须为JSON对象')
  })
})
