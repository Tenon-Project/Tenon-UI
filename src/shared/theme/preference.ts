import { computed, readonly, ref, watch } from 'vue'

export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = Exclude<ThemePreference, 'system'>
export const THEME_STORAGE_KEY = 'tenon-theme'
const COLOR_SCHEME_QUERY = '(prefers-color-scheme: dark)'

type ThemeBrowser = Pick<Window, 'localStorage' | 'matchMedia'>

/** Keep the saved preference separate from the actual color scheme. */
export function createThemePreference(browser?: ThemeBrowser) {
  let saved: ThemePreference = 'system'
  try {
    const value = browser?.localStorage.getItem(THEME_STORAGE_KEY)
    if (value === 'light' || value === 'dark' || value === 'system') saved = value
  } catch {
    // Storage can be unavailable in restricted browsers.
  }

  let media: MediaQueryList | undefined
  try {
    media = browser?.matchMedia?.(COLOR_SCHEME_QUERY)
  } catch {
    // No preference detection: use the light default.
  }

  const preference = ref<ThemePreference>(saved)
  const systemDark = ref(media?.matches ?? false)
  const resolved = computed<ResolvedTheme>(() =>
    preference.value === 'system' ? (systemDark.value ? 'dark' : 'light') : preference.value,
  )

  function setPreference(next: ThemePreference): void {
    preference.value = next
    try {
      browser?.localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // The current tab can still change its theme.
    }
  }

  /** Bind once at application boot, including pages without a theme menu. */
  function connect(apply: (theme: ResolvedTheme) => void): () => void {
    const onChange = (event: MediaQueryListEvent) => { systemDark.value = event.matches }
    if (media) {
      systemDark.value = media.matches
      if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange)
      else media.addListener?.(onChange)
    }
    const stop = watch(resolved, apply, { immediate: true, flush: 'sync' })
    return () => {
      stop()
      if (typeof media?.removeEventListener === 'function') media.removeEventListener('change', onChange)
      else media?.removeListener?.(onChange)
    }
  }

  return { preference: readonly(preference), resolved, setPreference, connect }
}

export const themePreference = createThemePreference(typeof window === 'undefined' ? undefined : window)
