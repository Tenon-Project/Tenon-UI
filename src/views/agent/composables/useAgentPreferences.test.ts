import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_AGENT_PREFERENCES, useAgentPreferences } from '@/views/agent/composables/useAgentPreferences'
import { getAgentUserPreferences, saveAgentUserPreferences } from '@/views/agent/services/agentConfigApi'

vi.mock('@/views/agent/services/agentConfigApi', () => ({
  getAgentUserPreferences: vi.fn(),
  saveAgentUserPreferences: vi.fn(),
}))

/** store 是模块级单例：每例开始时把状态拨回初始值，避免用例间串扰。 */
const store = useAgentPreferences()

beforeEach(() => {
  vi.clearAllMocks()
  store.state.value = 'idle'
  store.preferences.value = { ...DEFAULT_AGENT_PREFERENCES }
})

describe('Agent 个性化设置共享状态', () => {
  it('初始阶段 dockVisible 为 false，偏好确认前悬浮按钮不渲染', () => {
    expect(store.state.value).toBe('idle')
    expect(store.dockVisible.value).toBe(false)
  })

  it('加载成功后进入 ready 并按 show_dock 决定悬浮按钮可见性', async () => {
    vi.mocked(getAgentUserPreferences).mockResolvedValue({ ...DEFAULT_AGENT_PREFERENCES, show_dock: false, base_style: 'friendly' })

    await store.load()

    expect(store.state.value).toBe('ready')
    expect(store.preferences.value.base_style).toBe('friendly')
    expect(store.dockVisible.value).toBe(false)

    store.preferences.value = { ...store.preferences.value, show_dock: true }
    expect(store.dockVisible.value).toBe(true)
  })

  it('加载失败时状态置 error，悬浮按钮回退为显示', async () => {
    vi.mocked(getAgentUserPreferences).mockRejectedValue(new Error('offline'))

    await expect(store.load()).rejects.toThrow('offline')

    expect(store.state.value).toBe('error')
    expect(store.dockVisible.value).toBe(true)
  })

  it('并发加载以最后一次发起为准，迟到的旧响应不覆盖新状态', async () => {
    let resolveFirst: (value: Awaited<ReturnType<typeof getAgentUserPreferences>>) => void = () => {}
    const first = new Promise<typeof store.preferences.value>(resolve => { resolveFirst = resolve })
    vi.mocked(getAgentUserPreferences)
      .mockImplementationOnce(() => first)
      .mockResolvedValueOnce({ ...DEFAULT_AGENT_PREFERENCES, base_style: 'blunt' })

    const slow = store.load()
    const fast = store.load()
    await fast
    expect(store.preferences.value.base_style).toBe('blunt')

    resolveFirst({ ...DEFAULT_AGENT_PREFERENCES, base_style: 'sarcastic' })
    await slow
    // 迟到的首次响应不覆盖：generation 已被第二次推进。
    expect(store.preferences.value.base_style).toBe('blunt')
    expect(store.state.value).toBe('ready')
  })

  it('保存成功后同步共享状态并返回服务端回包', async () => {
    const payload = { ...DEFAULT_AGENT_PREFERENCES, show_dock: false, custom_instructions: '保持简短。' }
    vi.mocked(saveAgentUserPreferences).mockResolvedValue(payload)

    const saved = await store.save(payload)

    expect(saved.show_dock).toBe(false)
    expect(store.preferences.value.show_dock).toBe(false)
    expect(store.preferences.value.custom_instructions).toBe('保持简短。')
    expect(store.dockVisible.value).toBe(false)
    expect(store.state.value).toBe('ready')
  })

  it('保存失败向上抛出，共享状态保持原值', async () => {
    vi.mocked(saveAgentUserPreferences).mockRejectedValue(new Error('boom'))
    const payload = { ...DEFAULT_AGENT_PREFERENCES, show_dock: false }

    await expect(store.save(payload)).rejects.toThrow('boom')

    expect(store.preferences.value.show_dock).toBe(true)
    expect(store.state.value).toBe('idle')
  })

  it('保存使在途旧 load 失效，迟到响应不覆盖刚保存的值', async () => {
    // 旧 load 在保存之前发起、之后才返回：它代表过期状态，必须被丢弃。
    let resolveStaleLoad: (value: Awaited<ReturnType<typeof getAgentUserPreferences>>) => void = () => {}
    const staleLoad = new Promise<typeof store.preferences.value>(resolve => { resolveStaleLoad = resolve })
    vi.mocked(getAgentUserPreferences).mockImplementationOnce(() => staleLoad)
    vi.mocked(saveAgentUserPreferences).mockImplementation(async (_apiBase, payload) => payload)

    const loadPromise = store.load()
    const savePromise = store.save({ ...DEFAULT_AGENT_PREFERENCES, show_dock: false })
    await savePromise
    expect(store.preferences.value.show_dock).toBe(false)

    resolveStaleLoad({ ...DEFAULT_AGENT_PREFERENCES, show_dock: true })
    await loadPromise

    expect(store.preferences.value.show_dock).toBe(false)
    expect(store.state.value).toBe('ready')
  })
})
