import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n, type SupportedLocale } from '@/i18n'
import { useWorkspaceRuntimeInventory } from './useWorkspaceRuntimeInventory'

const mocks = vi.hoisted(() => ({
  showDialog: vi.fn().mockResolvedValue({ reason: 'closed' }),
  setPoolDrain: vi.fn().mockResolvedValue({}),
  setHostDrain: vi.fn().mockResolvedValue({}),
}))

vi.mock('@/scripts/utils/dialogs', () => ({
  default: { init_Dialog: mocks.showDialog },
}))
vi.mock('@/components/dialogs/message.vue', () => ({
  default: { name: 'MockMessageDialog' },
}))
vi.mock('@/shared/api/workspace_runtime', () => ({
  listRuntimeHostsApi: vi.fn().mockResolvedValue({ data: [] }),
  listRuntimePoolsApi: vi.fn().mockResolvedValue({ data: [] }),
  listRuntimePlacementTargetsApi: vi.fn().mockResolvedValue({ data: { nodes: [], node_groups: [] } }),
  listRuntimeReadyImagesApi: vi.fn().mockResolvedValue({ data: [] }),
  createRuntimeHostApi: vi.fn(), updateRuntimeHostApi: vi.fn(),
  issueRuntimeEnrollmentApi: vi.fn(), revokeRuntimeHostApi: vi.fn(),
  createRuntimePoolApi: vi.fn(), updateRuntimePoolApi: vi.fn(),
  setRuntimePoolDrainApi: mocks.setPoolDrain, setRuntimeHostDrainApi: mocks.setHostDrain,
}))

describe('runtime inventory mutation notifications', () => {
  const originalLocale = i18n.global.locale.value
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => { i18n.global.locale.value = originalLocale })

  it.each([
    ['zh-CN', '运行时配置已保存'],
    ['zh-TW', '執行環境設定已儲存'],
    ['en', 'Runtime configuration saved'],
    ['ja', 'ランタイム設定を保存しました'],
  ] as const)('localizes actual pause and resume success messages in %s', async (locale, expected) => {
    i18n.global.locale.value = locale as SupportedLocale
    const inventory = useWorkspaceRuntimeInventory()
    const pool = { id: 'pool-id', draining: false } as Parameters<typeof inventory.setPoolDrain>[0]
    await inventory.setPoolDrain(pool)
    await inventory.setPoolDrain({ ...pool, draining: true })
    expect(mocks.setPoolDrain).toHaveBeenNthCalledWith(1, 'pool-id', true, expect.any(String))
    expect(mocks.setPoolDrain).toHaveBeenNthCalledWith(2, 'pool-id', false, '')
    expect(mocks.showDialog).toHaveBeenCalledTimes(2)
    for (const [, payload] of mocks.showDialog.mock.calls) {
      expect(payload).toMatchObject({ type: 'success', text: expected })
    }
  })
})
