import { describe, expect, it, vi, beforeEach } from 'vitest'

const initDialogMock = vi.fn().mockResolvedValue({ reason: 'closed' })

vi.mock('@/scripts/utils/dialogs', () => ({
  default: {
    init_Dialog: (...args: any[]) => initDialogMock(...args),
  },
}))

vi.mock('@/components/dialogs/message.vue', () => ({
  default: { name: 'MockMessageDialog' },
}))

import message from './message'

describe('message toast normalization', () => {
  beforeEach(() => {
    initDialogMock.mockClear()
  })

  it('resolves backend i18n message objects instead of rendering raw JSON', async () => {
    await message.showError(null, {
      key: 'api.common.serverError',
      fallback: '服务器内部错误',
    })

    expect(initDialogMock).toHaveBeenCalledTimes(1)
    const payload = initDialogMock.mock.calls[0][1]
    expect(typeof payload.text).toBe('string')
    expect(payload.text).not.toContain('{')
    expect(payload.text).toBeTruthy()
  })

  it('preserves plain string messages untouched', async () => {
    await message.showWarning(null, '节点未启用对应安全开关')

    expect(initDialogMock).toHaveBeenCalledTimes(1)
    expect(initDialogMock.mock.calls[0][1].text).toBe('节点未启用对应安全开关')
  })
})
