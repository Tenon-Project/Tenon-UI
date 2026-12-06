import { describe, expect, it } from 'vitest'
import { resolveConfirmText } from './dialogs'

describe('dialogs.confirm compatibility', () => {
  it('does not render legacy severity levels as confirm button text', () => {
    expect(resolveConfirmText('warning')).toBeNull()
    expect(resolveConfirmText('error')).toBeNull()
    expect(resolveConfirmText('primary')).toBeNull()
  })

  it('keeps explicit confirm button text', () => {
    expect(resolveConfirmText('立即删除')).toBe('立即删除')
  })
})
