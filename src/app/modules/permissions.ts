import type { RouteLocationNormalized } from 'vue-router'
import { useUserStore } from '../../store/userInfo'
import pinia from '../../plugins/pinia'
import type { PermissionContexts } from '@/types/permission'

type RouteContextExtractor = (to: RouteLocationNormalized) => PermissionContexts | undefined

export function can(...args: Array<string | RouteContextExtractor>) {
  let contextExtractor: RouteContextExtractor | undefined
  const permissions: string[] = []
  for (const arg of args) {
    if (typeof arg === 'function') {
      contextExtractor = arg
    } else if (arg) {
      permissions.push(arg)
    }
  }
  return (to: RouteLocationNormalized) => {
    const userStore = useUserStore(pinia)
    const context = contextExtractor ? contextExtractor(to) : undefined
    return userStore.check_user_permission(permissions, context, 'any')
  }
}

export function canAny(...args: Array<string | RouteContextExtractor>) {
  return can(...args)
}

export function canAll(...args: Array<string | RouteContextExtractor>) {
  let contextExtractor: RouteContextExtractor | undefined
  const permissions: string[] = []
  for (const arg of args) {
    if (typeof arg === 'function') {
      contextExtractor = arg
    } else if (arg) {
      permissions.push(arg)
    }
  }
  return (to: RouteLocationNormalized) => {
    const userStore = useUserStore(pinia)
    const context = contextExtractor ? contextExtractor(to) : undefined
    return userStore.check_user_permission(permissions, context, 'all')
  }
}
