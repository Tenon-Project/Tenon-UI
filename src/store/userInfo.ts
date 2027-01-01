import {defineStore} from 'pinia'
import message from "@/scripts/utils/message";
import pqcEncrypt from "@/scripts/utils/pqcEncrypt";
import {loginApi, logoutApi, getStatusApi} from "@/shared/api/auth";
import { releaseBrowserPushForLogout } from "@/shared/notifications/browserPush";
import { getInfoApi } from "@/shared/api/users";
import i18n from "@/i18n";
import { getApiMessage } from "@/scripts/utils/apiMessage";
import { authenticationRevision, tokenStorage } from "@/shared/auth/tokenStorage";
import { CanceledError } from "axios";
import type { LoginPayload } from "@/types/auth";
import type { UserGroupBrief, UserProfile } from "@/types/user";
import type { PermissionContexts, UserPermissionSnapshot } from "@/types/permission";
import { hasPermission as evaluateRequirement } from "@/shared/auth/permission";

interface UserInfoState {
  init: boolean
  email: string | null
  phone: string | null
  roleId: number | string | null
  roleIds: Array<number | string>
  roleName: string | null
  groups: UserGroupBrief[]
  isSuperuser: boolean
  maxWeight: number
  permissionSnapshot: UserPermissionSnapshot | null
  id: number | string | null
  enable2FA: boolean
  realName: string | null
  userName: string | null
  avatar: string | null
  isNewUser: boolean
  permissions: string[]
}

function currentBrowserName(): string {
  const ua = navigator.userAgent
  if (ua.includes('Edg/')) return 'Microsoft Edge'
  if (ua.includes('Firefox/')) return 'Firefox'
  if (ua.includes('Chrome/')) return 'Chrome'
  if (ua.includes('Safari/')) return 'Safari'
  return 'Browser'
}

function currentDeviceName(): string {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } }
  const platform = nav.userAgentData?.platform || navigator.platform || 'Unknown device'
  return `${currentBrowserName()} / ${platform}`.slice(0, 128)
}

export const useUserStore = defineStore('UserInfo', {
  state: (): UserInfoState => ({
    init: false,
    email: null,
    phone: null,
    roleId: null,
    roleIds: [],
    roleName: null,
    groups: [],
    isSuperuser: false,
    maxWeight: 0,
    permissionSnapshot: null,
    id: null,
    enable2FA: false,
    realName: null,
    userName: null,
    avatar: null,
    isNewUser: false,
    permissions: []
  }),
  actions: {
    getUserInfo(isCurrent: () => boolean = () => true) {
      return new Promise<void>((resolve, reject) => {
        getInfoApi().then(res => {
          if (!isCurrent()) { resolve(); return }
          const data = res.data as UserProfile
          this.id = data.id
          this.userName = data.userName
          this.realName = data.realName
          this.avatar = data.avatar ?? null
          this.enable2FA = Boolean(data.enable2FA)
          this.roleId = data.groupIds?.[0] ?? data.roleId ?? null
          this.roleIds = data.groupIds ?? data.roleIds ?? []
          this.roleName = data.groups?.[0]?.name ?? data.roleName ?? null
          this.groups = data.groups ?? []
          this.isSuperuser = Boolean(data.isSuperuser)
          this.maxWeight = Number(data.maxWeight ?? 0)
          this.permissionSnapshot = data.permissionSnapshot ?? null
          this.email = data.email
          this.phone = data.phone ?? null
          this.permissions = data.permissions ?? []
          // userName 等少量字段会持久化，但权限不会持久化。刷新后必须把
          // 当前会话标记为已 hydration，动态插件路由才能使用真实权限判断。
          this.init = true
          resolve()
        }).catch((err: unknown) => {
          if (!isCurrent()) { resolve(); return }
          const errObj = err as { response?: { status?: number; data?: { code?: string } } }
          const status = errObj?.response?.status
          const code = errObj?.response?.data?.code
          const authFailureCodes = new Set([
            'TOKEN_MISSING',
            'TOKEN_EXPIRED',
            'TOKEN_REVOKED',
            'TOKEN_INVALID',
            'ACCOUNT_DISABLED',
            'NOT_AUTHENTICATED',
          ])
          if (!(status === 401 || (status === 403 && code && authFailureCodes.has(code)))) {
            console.error(err)
          }
          reject(err)
        })
      })
    },
    async login(
      username: string,
      password: string,
      twoFactorCode?: string | null,
      captchaPayload: Record<string, unknown> | null = null,
      twoFactorMethod = "",
      remember = false,
    ) {
      const payload: LoginPayload = { username, device_name: currentDeviceName() }
      if (pqcEncrypt.canUseLoopbackPlaintextLogin()) {
        // 仅内置 WebView 的无随机数 http://localhost 开发入口会进入这里；该来源以外
        // 永远不会把 password 放入请求体。
        payload.password = password
      } else {
        const publicKeyBundle = await pqcEncrypt.getPublicKey()
        payload.encrypted_password = await pqcEncrypt.encryptPassword(password, publicKeyBundle)
      }
      if (twoFactorCode) { payload.two_factor_code = twoFactorCode }
      if (twoFactorMethod) { payload.two_factor_method = twoFactorMethod }
      if (captchaPayload) { payload.captcha = captchaPayload }
      try {
        const rawRes = await loginApi(payload) as unknown as Record<string, unknown>
        const resData = rawRes.data as { access?: string; refresh?: string; user?: UserProfile } | undefined
        if (rawRes.require2FA) {
          throw { require2FA: true }
        }
        if (rawRes.requireCaptcha) {
          throw { requireCaptcha: true, captcha: rawRes.captcha, ...rawRes }
        }
        if (resData?.access) {
          tokenStorage.setTokens(resData.access, resData.refresh ?? '', remember)
          tokenStorage.setLoginStatus("true")
          if (resData.user) {
            const user = resData.user
            this.id = user.id
            this.userName = user.userName
            this.realName = user.realName
            this.avatar = user.avatar ?? null
            this.email = user.email
            this.enable2FA = Boolean(user.enable2FA)
            this.roleId = user.roleId ?? null
            this.roleIds = user.roleIds ?? []
            this.roleName = user.roleName ?? null
            this.permissions = user.permissions ?? []
            this.isSuperuser = Boolean(user.isSuperuser)
            this.maxWeight = Number(user.maxWeight ?? 0)
            this.groups = Array.isArray(user.groups) ? user.groups : []
            this.permissionSnapshot = user.permissionSnapshot ?? null
            this.isNewUser = user.isNewUser ?? false
          }
          this.init = true
        } else {
          message.showWarning(this, getApiMessage(rawRes, 'login.messages.failed'))
          throw new Error(i18n.global.t('login.messages.failed'))
        }
      } catch (err: unknown) {
        const errObj = err as Record<string, unknown> & { response?: { status?: number; data?: Record<string, unknown> } }
        if (errObj.require2FA) {
          throw err
        }
        if (errObj.requireCaptcha) {
          throw err
        }
        if (errObj.response?.data?.require2FA) {
          throw { require2FA: true, twoFactor: errObj.response.data.twoFactor, response: errObj.response }
        }
        if (errObj.response?.data?.requireCaptcha) {
          throw {
            requireCaptcha: true,
            captcha: errObj.response.data.captcha,
            response: errObj.response,
          }
        }
        const lockoutCodes = new Set(['ACCOUNT_LOCKED', 'IP_LOCKED', 'api.auth.accountLocked', 'api.auth.ipLocked'])
        const errorCode = String(errObj.response?.data?.code || '')
        const errorMessageKey = String(errObj.response?.data?.messageKey || errObj.response?.data?.msgKey || '')
        const status = errObj.response?.status
        const credentialFailureCodes = new Set([
          'AUTH_FAILED',
          'INVALID_CREDENTIALS',
          'USERNAME_OR_PASSWORD_INVALID',
          'api.auth.invalidCredentials',
        ])
        const isCredentialFailure = status === 401
          || credentialFailureCodes.has(errorCode)
          || credentialFailureCodes.has(errorMessageKey)
        if (!lockoutCodes.has(errorCode) && !lockoutCodes.has(errorMessageKey)) {
          if (!isCredentialFailure) console.error(err)
          message.showApiErrorMsg(this, err as string)
        }
        throw err
      }
    },
    logout() {
      return new Promise<void>((resolve, reject) => {
        if (!this.userName) {
          reject()
          return
        }
        const session = tokenStorage.getSessionId(), revision = authenticationRevision.value
        const isCurrent = () => session === tokenStorage.getSessionId() && revision === authenticationRevision.value
        const complete = () => {
          if (!tokenStorage.clearIfCurrent(session, revision)) { reject(new CanceledError('Authentication session changed')); return }
          this.$reset()
          resolve()
        }
        releaseBrowserPushForLogout().catch(() => undefined).then(() => {
          if (!isCurrent()) throw new CanceledError('Authentication session changed')
          return logoutApi()
        }).then(complete).catch(err => {
          if (!isCurrent()) { reject(new CanceledError('Authentication session changed')); return }
          if (err.response?.status === 401 || err.response?.status === 403) {
            complete()
          } else {
            console.error(err)
            message.showApiErrorMsg(this, err)
            reject(err)
          }
        })
      })
    },
    async login_status() {
      if (!tokenStorage.getAccess()) await tokenStorage.resumeSharedSession()
      const token = tokenStorage.getAccess()
      if (!token) { tokenStorage.setLoginStatus("false"); return false }
      const cached = tokenStorage.getLoginStatus()
      // 用户资料中的 userName 会持久化，而权限是会话运行时状态。仅凭
      // userName 放行会让刷新后的动态插件页被误判为无权限并落到 404。
      if (cached === 'true' && this.userName && this.init) return true
      const res = await getStatusApi()
      if (res.data?.authenticated === false) {
        tokenStorage.setLoginStatus("false")
        return false
      }
      if (res.data?.authenticated !== true) throw new Error('Invalid authentication status response')
      if (!this.init || !this.userName) await this.getUserInfo()
      tokenStorage.setLoginStatus("true")
      return true
    },
    check_user_permission(
      permission: string | string[],
      context?: PermissionContexts,
      mode: 'any' | 'all' = 'any',
    ) {
      const codes = Array.isArray(permission) ? permission : [permission]
      return evaluateRequirement(
        { mode, codes },
        this.permissions || [],
        this.isSuperuser,
        this.permissionSnapshot,
        context,
      )
    }
  },
  persist: {
    paths: ['id', 'userName', 'realName', 'avatar', 'email', 'enable2FA', 'isNewUser']
  }
})
