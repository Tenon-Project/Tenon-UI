/**
 * 响应式权限判断 Composable，供组件 <script setup> 使用。
 */
import { computed } from 'vue'
import { useUserStore } from '@/store/userInfo'
import type { PermissionContexts } from '@/types/permission'

export function usePermission() {
  const userStore = useUserStore()

  const isSuperuser = computed(() => Boolean(userStore.isSuperuser))
  const groups = computed(() => userStore.groups ?? [])

  const can = (code: string, context?: PermissionContexts): boolean => {
    return userStore.check_user_permission(code, context)
  }

  const canAny = (codes: string[], context?: PermissionContexts): boolean => {
    return userStore.check_user_permission(codes, context, 'any')
  }

  const canAll = (codes: string[], context?: PermissionContexts): boolean => {
    return userStore.check_user_permission(codes, context, 'all')
  }

  const hasGroup = (groupKey: string): boolean => {
    return groups.value.some((g) => g.key === groupKey)
  }

  return {
    isSuperuser,
    groups,
    can,
    canAny,
    canAll,
    hasGroup,
  }
}
