import type { Directive, DirectiveBinding } from 'vue'
import { hasPermission, type PermissionInput } from '@/shared/session/user'
import type { PermissionContexts } from '@/types/permission'

export interface PermissionDirectiveObjectValue {
  code: string | string[]
  mode?: 'any' | 'all'
  context?: PermissionContexts
}

export type PermissionDirectiveValue = PermissionInput | PermissionDirectiveObjectValue

function isDirectiveObject(val: unknown): val is PermissionDirectiveObjectValue {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val) && 'code' in val)
}

function checkAndApply(el: HTMLElement, binding: DirectiveBinding<PermissionDirectiveValue>) {
  const val = binding.value
  let allowed = true

  if (isDirectiveObject(val)) {
    const mode = binding.modifiers.all ? 'all' : (val.mode ?? 'any')
    allowed = hasPermission(val.code, undefined, val.context, mode)
  } else {
    const mode = binding.modifiers.all ? 'all' : 'any'
    allowed = hasPermission(val, undefined, undefined, mode)
  }

  if (allowed) {
    if ((el as any)._perm_hidden) {
      el.style.display = ''
      ;(el as any)._perm_hidden = false
    }
  } else {
    el.style.display = 'none'
    ;(el as any)._perm_hidden = true
  }
}

export const permissionDirective: Directive<HTMLElement, PermissionDirectiveValue> = {
  mounted: checkAndApply,
  updated: checkAndApply,
}
