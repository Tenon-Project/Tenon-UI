import { describe, expect, it, vi } from 'vitest'

import { debounce } from './debounce'

describe('debounce', () => {
  it('cancels a pending invocation', () => {
    vi.useFakeTimers()
    try {
      const callback = vi.fn()
      const debounced = debounce(callback, 100)

      debounced('value')
      debounced.cancel()
      vi.advanceTimersByTime(100)

      expect(callback).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
