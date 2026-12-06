import { beforeEach, describe, expect, it, vi } from 'vitest'
import CustomDashboard from './CustomDashboard.vue'
import { readAllApi } from '@/shared/api/message'

vi.mock('@/shared/api/message', () => ({
  readAllApi: vi.fn(),
}))

describe('CustomDashboard module actions', () => {
  beforeEach(() => {
    vi.mocked(readAllApi).mockReset()
    vi.mocked(readAllApi).mockResolvedValue({} as never)
  })

  it('marks message modules read locally without refreshing every dashboard module', async () => {
    const methods = (CustomDashboard as any).methods
    const context = {
      layout: {
        modules: [
          { id: 'messages.1', moduleType: 'builtin.messages' },
          { id: 'statistics.1', moduleType: 'builtin.statistics' },
        ],
      },
      moduleData: {
        'messages.1': {
          summary: { total: 2, unread: 2, read: 0 },
          items: [{ id: 1, read: false }, { id: 2, read: false }],
        },
        'statistics.1': { summary: { API_Speed: { 60: 4 } } },
      },
      loadModuleData: vi.fn(),
      showFeedback: vi.fn(),
      markMessagesReadLocally: methods.markMessagesReadLocally,
    }

    await methods.handleModuleAction.call(context, { action: 'mark-messages-read' })

    expect(readAllApi).toHaveBeenCalledTimes(1)
    expect(context.loadModuleData).not.toHaveBeenCalled()
    expect(context.moduleData['messages.1'].summary).toMatchObject({ total: 2, unread: 0, read: 2 })
    expect(context.moduleData['messages.1'].items.every((item: any) => item.read)).toBe(true)
    expect(context.moduleData['statistics.1'].summary.API_Speed[60]).toBe(4)
  })

  it('debounces dashboard SSE refreshes and preserves paused live modules', async () => {
    vi.useFakeTimers()
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    })
    const methods = (CustomDashboard as any).methods
    const context = {
      activeConfig: { id: 1 },
      dataLoading: false,
      dashboardStreamClient: {},
      dashboardStreamRefreshTimer: null,
      loadModuleData: vi.fn().mockResolvedValue(undefined),
      scheduleDashboardStreamRefresh: methods.scheduleDashboardStreamRefresh,
    }

    try {
      methods.handleDashboardStreamEvent.call(context, { type: 'dashboard:node_count_change' })
      methods.handleDashboardStreamEvent.call(context, { type: 'dashboard:alarm_count_change' })

      await vi.advanceTimersByTimeAsync(250)

      expect(context.loadModuleData).toHaveBeenCalledTimes(1)
      expect(context.loadModuleData).toHaveBeenCalledWith({
        background: true,
        respectPaused: true,
      })
    } finally {
      delete (document as any).visibilityState
      vi.useRealTimers()
    }
  })
})
