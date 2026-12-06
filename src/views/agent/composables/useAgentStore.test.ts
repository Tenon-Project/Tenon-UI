import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { useAgentStore } from './useAgentStore'
import type { AgentApiClient } from '../types/api'
import type { AgentSession } from '../types/session'

function makeSession(overrides: Partial<AgentSession> = {}): AgentSession {
  return {
    id: `session-${Math.random().toString(36).slice(2, 10)}`,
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

interface StoreApiHarness {
  api: AgentApiClient
  createSession: ReturnType<typeof vi.fn>
}

/** 构造带计数器的假 API：createSession 回显请求体（title/mode），模拟后端创建投影。 */
function makeApi(): StoreApiHarness {
  let counter = 0
  const createSession = vi.fn(async (payload: { title?: string; mode?: string } = {}) => (
    makeSession({ id: `session-${++counter}`, title: payload.title ?? '', mode: (payload.mode as AgentSession['mode']) ?? 'build' })
  ))
  const api = {
    listSessions: vi.fn(async () => ({
      list: [
        makeSession({ id: 'existing-1', title: '已有会话' }),
        makeSession({ id: 'existing-2', title: '更早会话' }),
      ],
      maxPage: 1,
      currentPage: 1,
    })),
    createSession,
    listMessages: vi.fn(async () => ({ list: [], questions: [], latest_event_sequence: 0 })),
    deleteSession: vi.fn(async () => ({})),
  } as unknown as AgentApiClient
  return { api, createSession }
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('agent 草稿会话语义', () => {
  it('点击新会话只进入草稿态，不创建任何会话', () => {
    const { createSession } = makeApi()
    const store = useAgentStore()

    store.enterDraft()

    expect(store.activeSessionId).toBeNull()
    expect(store.sessions).toHaveLength(0)
    expect(createSession).not.toHaveBeenCalled()
  })

  it('草稿态首次物化创建空标题会话并置为激活', async () => {
    const { api, createSession } = makeApi()
    const store = useAgentStore()

    const sessionId = await store.ensureSession(api)

    expect(createSession).toHaveBeenCalledTimes(1)
    expect(createSession.mock.calls[0]?.[0]).toEqual({ title: '', mode: 'build' })
    expect(sessionId).toBe(store.activeSessionId)
    expect(store.sessions).toHaveLength(1)
    expect(store.sessions[0]?.id).toBe(sessionId)
    expect(store.sessions[0]?.title).toBe('')
    expect(store.activeSession?.title).toBe('')
    // 新会话历史为空且已标记完成加载，重连不会重复拉取。
    expect(store.activeEvents).toHaveLength(0)
    expect(store.isHydrated(sessionId)).toBe(false)
  })

  it('并发 ensureSession 共享同一次创建，不会物化两个会话', async () => {
    const { api, createSession } = makeApi()
    const store = useAgentStore()

    const [first, second, third] = await Promise.all([
      store.ensureSession(api),
      store.ensureSession(api),
      store.ensureSession(api),
    ])

    expect(createSession).toHaveBeenCalledTimes(1)
    expect(first).toBe(second)
    expect(second).toBe(third)
    expect(store.sessions).toHaveLength(1)
  })

  it('已有激活会话时 ensureSession 不再发请求', async () => {
    const { api, createSession } = makeApi()
    const store = useAgentStore()
    const created = await store.ensureSession(api)
    createSession.mockClear()

    const again = await store.ensureSession(api)

    expect(createSession).not.toHaveBeenCalled()
    expect(again).toBe(created)
    expect(store.sessions).toHaveLength(1)
  })

  it('物化失败后可重试，不会留下半初始化状态', async () => {
    const { api, createSession } = makeApi()
    createSession.mockRejectedValueOnce(new Error('网络错误'))
    const store = useAgentStore()

    await expect(store.ensureSession(api)).rejects.toThrow('网络错误')
    expect(store.activeSessionId).toBeNull()
    expect(store.sessions).toHaveLength(0)

    const sessionId = await store.ensureSession(api)
    expect(createSession).toHaveBeenCalledTimes(2)
    expect(sessionId).toBe(store.activeSessionId)
    expect(store.sessions).toHaveLength(1)
  })

  it('enterDraft 继承切换前会话的档位', async () => {
    const { api } = makeApi()
    const store = useAgentStore()
    await store.ensureSession(api)
    store.setMode(store.activeSessionId ?? '', 'plan')

    store.enterDraft()

    expect(store.activeSessionId).toBeNull()
    expect(store.activeMode).toBe('plan')
  })

  it('草稿态的档位修改在物化时随会话一起创建', async () => {
    const { api, createSession } = makeApi()
    const store = useAgentStore()

    store.enterDraft()
    store.setDraftMode('plan')
    expect(store.activeMode).toBe('plan')

    await store.ensureSession(api)

    expect(createSession.mock.calls[0]?.[0]).toEqual({ title: '', mode: 'plan' })
    expect(store.activeMode).toBe('plan')
  })

  it('删除激活会话后回到草稿态', async () => {
    const { api } = makeApi()
    const store = useAgentStore()
    const sessionId = await store.ensureSession(api)
    const session = store.sessions.find((item) => item.id === sessionId)
    if (!session) throw new Error('会话未进入列表')

    await store.deleteSession(api, sessionId)

    expect(store.activeSessionId).toBeNull()
    expect(store.sessions).toHaveLength(0)
    expect(store.activeEvents).toHaveLength(0)
  })

  it('同一生命周期内重复 loadSessions 不打断草稿态', async () => {
    const { api } = makeApi()
    const store = useAgentStore()
    await store.loadSessions(api)
    expect(store.activeSessionId).toBe(store.sessions[0]?.id ?? null)

    store.enterDraft()
    await store.loadSessions(api)

    // 浮窗等第二实例挂载时再次加载列表：草稿态不被自动选中打断。
    expect(store.activeSessionId).toBeNull()
    expect(store.sessions.length).toBeGreaterThan(0)
  })

  it('loadSessions 失败后重试仍允许自动选中', async () => {
    const { api } = makeApi()
    const listSessions = api.listSessions as unknown as ReturnType<typeof vi.fn>
    listSessions.mockRejectedValueOnce(new Error('网络错误'))
    const store = useAgentStore()

    await store.loadSessions(api)
    expect(store.activeSessionId).toBeNull()

    await store.loadSessions(api)
    expect(store.activeSessionId).toBe(store.sessions[0]?.id ?? null)
    expect(store.sessions.length).toBeGreaterThan(0)
  })
})

describe('agent 工作区草稿接线（静态契约）', () => {
  const workspaceSource = readFileSync(resolve(__dirname, '../workspace/AgentWorkspace.vue'), 'utf-8')

  it('新会话按钮走草稿态，不再直接创建会话', () => {
    expect(workspaceSource).toContain('store.enterDraft()')
    expect(workspaceSource).not.toContain("store.createSession(api, t('agent.workspace.sidebar.newSession'))")
    // 发送链路在草稿态下先物化并等待连接就绪。
    expect(workspaceSource).toContain('await materializeSession()')
    expect(workspaceSource).toContain('await agentWs.ensureConnected(')
  })

  it('草稿态下输入区与模型选择不被禁用，归档会话除外', () => {
    expect(workspaceSource).toContain('const composerDisabled = computed(() => store.activeSession?.state===\'archived\' || Boolean(store.activeSessionId) && store.activeConnection !== \'open\')')
    expect(workspaceSource).toContain(':disabled="composerDisabled"')
    expect(workspaceSource).toContain(':models-disabled="store.isBusy || composerDisabled"')
  })

  it('物化的模型补写做单飞，避免并发 PATCH 版本冲突', () => {
    expect(workspaceSource).toContain('pendingModelSync ??= syncSelectedModel().finally(() => { pendingModelSync = null })')
  })

  it('删除会话走 SessionActions 回执，不断开当前连接', () => {
    // 删除由 SessionActions 组件执行并 emit('deleted')；工作区只清理内存
    // 状态，连接由 activeSessionId 的 watch 收敛，不再无条件关闭。
    const deletedHandler = workspaceSource.slice(
      workspaceSource.indexOf('function handleDeletedSession'),
      workspaceSource.indexOf('async function handlePermissionModeChange'),
    )
    expect(deletedHandler).not.toContain('agentWs.close()')
    expect(deletedHandler).toContain('store.forgetSession(id)')
    expect(workspaceSource).toContain('@deleted="handleDeletedSession"')
  })
})
