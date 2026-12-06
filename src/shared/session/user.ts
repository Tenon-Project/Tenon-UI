import { useUserStore } from "@/store/userInfo"
import type { RouteLocationNormalizedLoaded } from "vue-router"
import pinia from "@/plugins/pinia"
import type { PermissionContexts } from "@/types/permission"

export type PermissionInput = string | string[] | ((to?: RouteLocationNormalizedLoaded) => boolean) | null | undefined

export const useSessionUserStore = () => useUserStore(pinia)

export const hasPermission = (
  permission: PermissionInput,
  route?: RouteLocationNormalizedLoaded,
  context?: PermissionContexts,
  mode: 'any' | 'all' = 'any',
): boolean => {
  if (!permission) return true
  if (typeof permission === 'function') return Boolean(permission(route))
  return useSessionUserStore().check_user_permission(permission, context, mode)
}

export const refreshCurrentUser = () => useSessionUserStore().getUserInfo()

export const loginCurrentUser = (
  username: string,
  password: string,
  twoFactorCode?: string | null,
  captchaPayload: Record<string, unknown> | null = null,
  twoFactorMethod = '',
  remember = false,
) => useSessionUserStore().login(username, password, twoFactorCode, captchaPayload, twoFactorMethod, remember)

export const logoutCurrentUser = () => useSessionUserStore().logout()

export const markCurrentUserInitialized = () => {
  useSessionUserStore().isNewUser = false
}

export const markCurrentUserTwoFactorEnabled = () => {
  useSessionUserStore().enable2FA = true
}

export const currentUserSnapshot = () => {
  const user = useSessionUserStore()
  return {
    id: user.id,
    userName: user.userName,
    realName: user.realName,
    avatar: user.avatar,
    email: user.email,
    phone: user.phone ?? null,
    roleId: user.roleId ?? null,
    roleIds: user.roleIds ?? [],
    roleName: user.roleName ?? null,
    isNewUser: user.isNewUser,
    enable2FA: user.enable2FA,
  }
}
