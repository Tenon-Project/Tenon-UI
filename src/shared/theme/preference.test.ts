import { describe, expect, it, vi } from 'vitest'
import { createThemePreference, THEME_STORAGE_KEY } from './preference'

function fixture(stored: string | null, dark: boolean) {
  const read = vi.fn(() => stored), write = vi.fn()
  let listener: ((event: MediaQueryListEvent) => void) | undefined
  const media = {
    matches: dark,
    addEventListener: vi.fn((_type, fn) => { listener = fn }),
    removeEventListener: vi.fn(),
  }
  const browser = { localStorage: { getItem: read, setItem: write }, matchMedia: () => media } as unknown as Pick<Window, 'localStorage' | 'matchMedia'>
  const updateOS = (value: boolean) => {
    media.matches = value
    listener?.({ matches: value } as MediaQueryListEvent)
  }
  return { controller: createThemePreference(browser), write, updateOS, media }
}

describe('theme preference', () => {
  it.each(['light','dark'] as const)('preserves an existing manual %s preference', value => {
    const { controller, write, updateOS } = fixture(value, value === 'light')
    const apply = vi.fn()
    controller.connect(apply)
    expect(controller.preference.value).toBe(value)
    expect(controller.resolved.value).toBe(value)
    updateOS(value === 'dark')
    expect(apply).toHaveBeenCalledTimes(1)
    expect(write).not.toHaveBeenCalled()
  })

  it.each([null,'invalid','system'])('starts in system mode when storage is %s and follows live changes', stored => {
    const { controller, write, updateOS, media } = fixture(stored, true)
    const apply = vi.fn()
    const disconnect = controller.connect(apply)
    expect(controller.preference.value).toBe('system')
    expect(apply.mock.lastCall?.[0]).toBe('dark')
    updateOS(false)
    expect(apply.mock.lastCall?.[0]).toBe('light')
    expect(write).not.toHaveBeenCalled()
    disconnect()
    expect(media.removeEventListener).toHaveBeenCalledTimes(1)
  })

  it('persists chosen system rather than the resolved color and keeps manual choices independent', () => {
    const { controller, write, updateOS } = fixture('light', true)
    const apply = vi.fn()
    controller.connect(apply)
    controller.setPreference('system')
    expect(apply.mock.lastCall?.[0]).toBe('dark')
    expect(write).toHaveBeenLastCalledWith(THEME_STORAGE_KEY, 'system')
    updateOS(false)
    expect(apply.mock.lastCall?.[0]).toBe('light')
    expect(write).toHaveBeenCalledTimes(1)
    controller.setPreference('dark')
    expect(apply.mock.lastCall?.[0]).toBe('dark')
    updateOS(true)
    updateOS(false)
    expect(controller.resolved.value).toBe('dark')
    expect(write).toHaveBeenLastCalledWith(THEME_STORAGE_KEY, 'dark')
  })

  it('continues in light when neither storage nor media detection is available', () => {
    const controller = createThemePreference(undefined)
    expect(controller.preference.value).toBe('system')
    expect(controller.resolved.value).toBe('light')
    controller.setPreference('dark')
    expect(controller.resolved.value).toBe('dark')
  })
})
