import { computed, ref } from 'vue'

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`).join(',')}}`
}

export function approvalMemoryKey(sessionId: string, toolName: string, args: Record<string, unknown>) {
  return `${sessionId}:${toolName}:${stableStringify(args)}`
}

const allowedKeys = ref<Set<string>>(new Set())

export function useApprovalMemory() {
  const entries = computed(() => Array.from(allowedKeys.value))

  function allowForSession(sessionId: string, toolName: string, args: Record<string, unknown>) {
    const next = new Set(allowedKeys.value)
    next.add(approvalMemoryKey(sessionId, toolName, args))
    allowedKeys.value = next
  }

  function revoke(key: string) {
    const next = new Set(allowedKeys.value)
    next.delete(key)
    allowedKeys.value = next
  }

  function clearSession(sessionId: string) {
    const prefix = `${sessionId}:`
    allowedKeys.value = new Set(Array.from(allowedKeys.value).filter((key) => !key.startsWith(prefix)))
  }

  function isAllowed(sessionId: string, toolName: string, args: Record<string, unknown>) {
    return allowedKeys.value.has(approvalMemoryKey(sessionId, toolName, args))
  }

  return {
    entries,
    allowForSession,
    revoke,
    clearSession,
    isAllowed,
  }
}
