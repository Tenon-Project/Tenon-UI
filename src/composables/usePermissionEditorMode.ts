import { ref } from 'vue'

export type PermissionEditorMode = 'simple' | 'pro'

const STORAGE_KEY = 'sm_permission_editor_mode'

function readInitialMode(): PermissionEditorMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved === 'pro' || saved === 'simple') {
      return saved
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
  return 'simple'
}

const sharedMode = ref<PermissionEditorMode>(readInitialMode())

export function usePermissionEditorMode() {
  function setMode(next: PermissionEditorMode): void {
    const normalized: PermissionEditorMode = next === 'pro' ? 'pro' : 'simple'
    sharedMode.value = normalized
    try {
      window.localStorage.setItem(STORAGE_KEY, normalized)
    } catch {
      // ignore storage errors
    }
  }

  return {
    mode: sharedMode,
    setMode,
  }
}
