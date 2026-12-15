import { computed, ref } from 'vue'

export type MotionPreference = 'system' | 'full' | 'reduced'

export const MOTION_STORAGE_KEY = 'tenon-motion-preference'

const preference = ref<MotionPreference>('system')
const systemReduced = ref<boolean>(false)
let initialized = false
let mediaQuery: MediaQueryList | null = null

function readStoredPreference(): MotionPreference {
  if (typeof window === 'undefined') return 'system'
  try {
    const raw = window.localStorage.getItem(MOTION_STORAGE_KEY)
    if (raw === 'system' || raw === 'full' || raw === 'reduced') {
      return raw
    }
  } catch {
    // 忽略受限环境 localStorage 异常
  }
  return 'system'
}

function readSystemReduced(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function applyDocumentAttribute(pref: MotionPreference): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (!root) return
  root.dataset.motion = pref
}

export function initMotionPreference(): MotionPreference {
  preference.value = readStoredPreference()
  systemReduced.value = readSystemReduced()
  applyDocumentAttribute(preference.value)

  if (!initialized && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    initialized = true
    try {
      mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
      const onChange = (event: MediaQueryListEvent) => {
        systemReduced.value = event.matches
      }
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', onChange)
      }
    } catch {
      // ignore
    }
  }

  return preference.value
}

export function setMotionPreference(next: MotionPreference): void {
  preference.value = next
  applyDocumentAttribute(next)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MOTION_STORAGE_KEY, next)
    } catch {
      // ignore
    }
  }
}

export function cycleMotionPreference(): MotionPreference {
  const order: MotionPreference[] = ['system', 'full', 'reduced']
  const idx = order.indexOf(preference.value)
  const next = order[(idx + 1) % order.length]
  setMotionPreference(next)
  return next
}

/**
 * 当前是否处于减弱动效状态（响应用户手动覆盖与系统 prefers-reduced-motion）。
 */
export function isReducedMotion(): boolean {
  if (preference.value === 'reduced') return true
  if (preference.value === 'full') return false
  return readSystemReduced()
}

export function useMotionPreference() {
  if (!initialized && typeof window !== 'undefined') {
    initMotionPreference()
  }
  const effectiveReduced = computed<boolean>(() => {
    if (preference.value === 'reduced') return true
    if (preference.value === 'full') return false
    return systemReduced.value
  })

  return {
    preference,
    systemReduced,
    effectiveReduced,
    setMotionPreference,
    cycleMotionPreference,
  }
}
