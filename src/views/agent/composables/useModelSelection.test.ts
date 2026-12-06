import { describe, expect, it, vi } from 'vitest'

import { useModelSelection } from './useModelSelection'
import type { AgentApiClient } from '../types/api'
import type { AgentSession } from '../types/session'

function makeSession(overrides: Partial<AgentSession> = {}): AgentSession {
  return {
    id: 'session-1',
    title: '',
    state: 'open',
    mode: 'build',
    permission_mode: 'accept_edits',
    version: 1,
    provider_key: '',
    model_name: '',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    run_state: null,
    latest_run: null,
    ...overrides,
  }
}

interface SyncHarness {
  updateSessionProvider: ReturnType<typeof vi.fn>
  onProviderReplaced: ReturnType<typeof vi.fn>
  model: ReturnType<typeof useModelSelection>
  setSession: (next: AgentSession | null) => void
}

/**
 * 构造 sync 用例：会话引用可切换（null = 草稿态），api.updateSessionProvider
 * 返回带最新版本号的会话投影，验证版本回写与 provider/model 落库。
 */
function makeSyncHarness(initial: AgentSession | null = null): SyncHarness {
  let current: AgentSession | null = initial
  const updateSessionProvider = vi.fn(async (sessionId: string) => makeSession({
    ...(current ?? {}),
    id: sessionId,
    provider_key: 'deepseek',
    model_name: 'deepseek-chat',
    version: (current?.version ?? 1) + 1,
  }))
  const api = {
    listModels: vi.fn(async () => ({ models: [], default_selection: 'deepseek::deepseek-chat' })),
    updateSessionProvider,
  } as unknown as AgentApiClient
  const onProviderReplaced = vi.fn()
  const model = useModelSelection({
    api,
    session: () => current,
    sessionId: () => current?.id || '',
    onProviderReplaced,
    notify: vi.fn(),
    switchFailedText: '切换模型失败，请重试',
  })
  return {
    updateSessionProvider,
    onProviderReplaced,
    model,
    setSession: (next: AgentSession | null) => { current = next },
  }
}

describe('agent 模型选择的草稿同步', () => {
  it('草稿态（无会话）切换模型只记本地，不发请求', async () => {
    const { updateSessionProvider, model } = makeSyncHarness(null)

    await model.change('deepseek::deepseek-chat')

    expect(model.selected.value).toBe('deepseek::deepseek-chat')
    expect(updateSessionProvider).not.toHaveBeenCalled()
  })

  it('会话物化后 sync 把草稿期选择补写到会话并回写版本号', async () => {
    const harness = makeSyncHarness(null)
    const { model, updateSessionProvider, onProviderReplaced } = harness

    await model.change('deepseek::deepseek-chat')
    expect(updateSessionProvider).not.toHaveBeenCalled()

    harness.setSession(makeSession())
    await model.sync()

    expect(updateSessionProvider).toHaveBeenCalledTimes(1)
    expect(updateSessionProvider.mock.calls[0]?.slice(0, 3)).toEqual(['session-1', 'deepseek::deepseek-chat', 1])
    expect(onProviderReplaced).toHaveBeenCalledWith('session-1', 'deepseek', 'deepseek-chat', expect.objectContaining({ version: 2 }))
  })

  it('会话已有自己的选择时 sync 不覆盖', async () => {
    const { updateSessionProvider, model } = makeSyncHarness(makeSession({ provider_key: 'qwen', model_name: 'qwen-max' }))

    await model.sync()

    expect(updateSessionProvider).not.toHaveBeenCalled()
  })

  it('本地选择与会话一致时 sync 不发无谓请求', async () => {
    const { updateSessionProvider, model } = makeSyncHarness(makeSession({ provider_key: 'deepseek', model_name: 'deepseek-chat' }))
    model.selected.value = 'deepseek::deepseek-chat'

    await model.sync()

    expect(updateSessionProvider).not.toHaveBeenCalled()
  })

  it('无本地选择时 sync 为空操作', async () => {
    const { updateSessionProvider, model } = makeSyncHarness(makeSession())

    await model.sync()

    expect(updateSessionProvider).not.toHaveBeenCalled()
  })
})
