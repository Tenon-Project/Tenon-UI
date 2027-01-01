import axios, { AxiosRequestConfig, AxiosResponse, AxiosError, InternalAxiosRequestConfig, CanceledError } from 'axios'
import message from '@/scripts/utils/message'
import { getStoredLocale } from '@/i18n'
import { isSettingOtpChallenge } from './settingChallenge'
import { getApiMessage } from '@/scripts/utils/apiMessage'
import { apiAuthPath } from '@/shared/api/paths'
import { isPluginActionContinuationResponse } from '@/shared/api/pluginActionResponse'
import { authenticationRevision, isValidJwtFormat, tokenStorage } from '@/shared/auth/tokenStorage'
import { watch } from 'vue'
import {loginRedirectParts} from '@/shared/utils/safeNavigation'

const axiosplus = axios.create()

let isRefreshing = false
let refreshingSession: string | null = null
let refreshingRevision = -1
const refreshControllers = new Map<string, { session: string | null; revision: number; controller: AbortController }>()
type SessionRequestConfig = InternalAxiosRequestConfig & { _authenticationSession?: string | null; _authenticationRevision?: number; _retry?: boolean; suppressErrorToast?: boolean }
type RefreshSubscriber = {
  session: string | null
  revision: number
  resolve: (token: string) => void
  reject: (error: unknown) => void
}

let refreshSubscribers: RefreshSubscriber[] = []

function subscribeTokenRefresh(session: string | null, revision: number, resolve: (token: string) => void, reject: (error: unknown) => void) {
  refreshSubscribers.push({ session, revision, resolve, reject })
}

function onRefreshed(newToken: string, session: string | null, revision: number) {
  const matching = refreshSubscribers.filter(subscriber => subscriber.session === session && subscriber.revision === revision)
  refreshSubscribers = refreshSubscribers.filter(subscriber => subscriber.session !== session || subscriber.revision !== revision)
  matching.forEach(subscriber => {
    if (session === tokenStorage.getSessionId() && revision === authenticationRevision.value) subscriber.resolve(newToken)
    else subscriber.reject(new CanceledError('Authentication session changed'))
  })
}

function onRefreshFailed(error: unknown, session: string | null, revision: number) {
  const matching = refreshSubscribers.filter(subscriber => subscriber.session === session && subscriber.revision === revision)
  refreshSubscribers = refreshSubscribers.filter(subscriber => subscriber.session !== session || subscriber.revision !== revision)
  matching.forEach(subscriber => subscriber.reject(error))
}

watch(authenticationRevision, () => {
  const current = tokenStorage.getSessionId()
  for (const { session, revision, controller } of refreshControllers.values()) {
    if (session !== current || revision !== authenticationRevision.value) {
      controller.abort()
      onRefreshFailed(new CanceledError('Authentication session changed'), session, revision)
    }
  }
}, { flush: 'sync' })

export function getRefreshTokenPair(response: unknown): { access: string; refresh: string } | null {
  const data = (response as { data?: unknown } | null)?.data
  if (!data || typeof data !== 'object') return null
  const { access, refresh } = data as { access?: unknown; refresh?: unknown }
  if (typeof access !== 'string' || typeof refresh !== 'string') return null
  if (!isValidJwtFormat(access) || !isValidJwtFormat(refresh)) return null
  return { access, refresh }
}

function isAuthError(resData: any): boolean {
  return resData && (
    resData.code === 'TOKEN_MISSING' ||
    resData.code === 'TOKEN_EXPIRED' ||
    resData.code === 'TOKEN_REVOKED' ||
    resData.code === 'TOKEN_INVALID' ||
    resData.code === 'ACCOUNT_DISABLED' ||
    resData.code === 'REFRESH_TOKEN_EXPIRED' ||
    resData.code === 'REFRESH_TOKEN_REVOKED' ||
    resData.code === 'REFRESH_TOKEN_INVALID' ||
    resData.code === 'TOKEN_TYPE_MISMATCH' ||
    resData.code === 'NOT_AUTHENTICATED'
  )
}

function clearAuthSession(session = tokenStorage.getSessionId(), revision = authenticationRevision.value) {
  return tokenStorage.clearIfCurrent(session, revision)
}

function getLoginHref(): string {
  const currentPath = window.location.pathname + window.location.search + window.location.hash
  if (!currentPath || currentPath.startsWith('/login')) {
    return currentPath || '/login'
  }
  const {redirect,hash}=loginRedirectParts(currentPath)
  return `/login?redirect=${encodeURIComponent(redirect)}${hash}`
}

export const responseSuccess = (res: AxiosResponse) => {
  const session = (res.config as SessionRequestConfig | undefined)?._authenticationSession
  const revision = (res.config as SessionRequestConfig | undefined)?._authenticationRevision
  if (revision !== undefined && revision !== authenticationRevision.value) return Promise.reject(new CanceledError('Authentication session changed'))
  if (session !== undefined && session !== tokenStorage.getSessionId()) return Promise.reject(new CanceledError('Authentication session changed'))
  const result = res.data || res
  if (isPluginActionContinuationResponse(result)) {
    return result
  }
  if (result.status === 0 || result.status === -1) {
    if (result.requireOTP) {
      const err = new Error(getApiMessage(result, 'common.feedback.otpRequired'))
      ;(err as any).response = { data: result, status: 400 }
      return Promise.reject(err)
    }
    if (result.requireCaptcha) {
      const err = new Error(getApiMessage(result, 'common.feedback.operationError'))
      ;(err as any).response = { data: result, status: 400 }
      return Promise.reject(err)
    }
    const errMsg = getApiMessage(result, 'common.feedback.operationError')
    const err = new Error(errMsg)
    ;(err as any).response = { data: result, status: 200 }
    return Promise.reject(err)
  }
  return result
}

const responseError = (err: AxiosError) => {
  const requestSession = (err.config as SessionRequestConfig | undefined)?._authenticationSession
  const requestRevision = (err.config as SessionRequestConfig | undefined)?._authenticationRevision
  if (requestRevision !== undefined && requestRevision !== authenticationRevision.value) return Promise.reject(new CanceledError('Authentication session changed'))
  if (requestSession !== undefined && requestSession !== tokenStorage.getSessionId()) return Promise.reject(new CanceledError('Authentication session changed'))
  if (!err.response) {
    return Promise.reject(err)
  }

  const status = err.response.status
  const resData = err.response.data || {}
  const isInstallPage = window.location.pathname === '/install'

  if (isInstallPage) {
    return Promise.reject(err)
  }

  if (err.config?.url === '/api/settings/' && isSettingOtpChallenge(status, resData)) return Promise.reject(err)

  const path = err.config?.url?.split('?')[0]
  const isRefresh = path === apiAuthPath('refresh')
  const isLogin = path === apiAuthPath('login')
  const authCode = (resData as { code?: string }).code
  const authRejected = (status === 401 || status === 403) && isAuthError(resData)

  if (isLogin) return Promise.reject(err)
  // Tenon's backend binds both access and refresh JTIs to the device row.
  // An access issued before another tab's rotation is therefore TOKEN_REVOKED,
  // even though the shared device session remains valid with its newer pair.
  if (authRejected && authCode === 'TOKEN_REVOKED' && !isRefresh) {
    const retryConfig = err.config as SessionRequestConfig | undefined
    const sent = retryConfig?.headers.Authorization
    const session = requestSession ?? tokenStorage.getSessionId()
    const revision = requestRevision ?? authenticationRevision.value
    const currentSession = () => session === tokenStorage.getSessionId() && revision === authenticationRevision.value
    if (retryConfig && !retryConfig._retry && sent && tokenStorage.getRefresh()) {
      retryConfig._retry = true
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 12000)
      return tokenStorage.withRefreshLock(session, controller.signal, async () => {
        if (!currentSession()) throw new CanceledError('Authentication session changed')
        const ready = await tokenStorage.resumeSharedSession()
        if (!currentSession()) throw new CanceledError('Authentication session changed')
        const access = tokenStorage.getAccess()
        return ready && access && sent !== `Bearer ${access}` ? access : null
      }).finally(() => window.clearTimeout(timer)).then(access => {
        if (!currentSession()) throw new CanceledError('Authentication session changed')
        if (access) {
          retryConfig.headers.Authorization = `Bearer ${access}`
          return axiosplus(retryConfig)
        }
        // No proven renewal: respect the server's revocation. Do not refresh it.
        if (clearAuthSession(session, revision) && window.location.pathname !== '/login') window.location.href = getLoginHref()
        return Promise.reject(err)
      })
    }
  }
  if (authRejected && (authCode === 'ACCOUNT_DISABLED' || authCode === 'TOKEN_REVOKED'
    || (isRefresh && (authCode?.startsWith('REFRESH_TOKEN_') || authCode === 'TOKEN_TYPE_MISMATCH')))) {
    if (tokenStorage.getAccess() || tokenStorage.getRefresh()) {
      if (clearAuthSession(requestSession ?? tokenStorage.getSessionId(), requestRevision ?? authenticationRevision.value)
          && window.location.pathname !== '/login') window.location.href = getLoginHref()
    } else {
      tokenStorage.clearLocal()
      if (window.location.pathname !== '/login') window.location.href = getLoginHref()
    }
    return Promise.reject(err)
  }
  if (isRefresh) return Promise.reject(err)

  if (status === 403 && !authRejected && !(err.config as SessionRequestConfig | undefined)?.suppressErrorToast) {
    message.showApiErrorMsg(null, getApiMessage(resData, 'common.feedback.permissionDenied'), status)
  }

  if (authRejected && status === 401) {
    const refreshToken = tokenStorage.getRefresh()
    const retryConfig = err.config as SessionRequestConfig | undefined
    const session = requestSession ?? tokenStorage.getSessionId()
    const revision = requestRevision ?? authenticationRevision.value
    const currentSession = () => session === tokenStorage.getSessionId() && revision === authenticationRevision.value
    if (refreshToken && retryConfig && !retryConfig._retry) {
      retryConfig._retry = true
      if (!isRefreshing || refreshingSession !== session || refreshingRevision !== revision) {
        isRefreshing = true
        refreshingSession = session
        refreshingRevision = revision
        const controller = new AbortController()
        const refreshKey = JSON.stringify([session, revision])
        refreshControllers.set(refreshKey, { session, revision, controller })
        const refreshConfig: AxiosRequestConfig & { _authenticationSession: string | null; _authenticationRevision: number } = { _authenticationSession: session, _authenticationRevision: revision, signal: controller.signal, timeout: 10000 }
        const refreshTimer = window.setTimeout(() => controller.abort(), 12000)
        return tokenStorage.withRefreshLock(session, controller.signal, async () => {
          if (!currentSession()) throw new CanceledError('Authentication session changed')
          // Another tab may have rotated this refresh token while this request
          // waited for the browser-wide lock. Never send the stale credential.
          const ready = await tokenStorage.resumeSharedSession()
          if (!currentSession()) throw new CanceledError('Authentication session changed')
          const access = tokenStorage.getAccess(), refresh = tokenStorage.getRefresh()
          if (!ready || !access || !refresh) throw new Error('Authentication session synchronization unavailable')
          const sent = retryConfig.headers.Authorization
          if (sent && sent !== `Bearer ${access}`) return access
          const res = await axiosplus.post(apiAuthPath('refresh'), { refresh }, refreshConfig)
          if (!currentSession()) throw new CanceledError('Authentication session changed')
          const tokens = getRefreshTokenPair(res)
          if (!tokens) throw new Error('Invalid refresh token response')
          tokenStorage.setTokens(tokens.access, tokens.refresh, undefined, { renewal: true })
          return tokens.access
        }).then(access => {
          if (!currentSession()) throw new CanceledError('Authentication session changed')
          onRefreshed(access, session, revision)
          return access
        }).catch(refreshErr => {
          if (!currentSession()) {
            const cancelled = new CanceledError('Authentication session changed')
            onRefreshFailed(cancelled, session, revision)
            return Promise.reject(cancelled)
          }
          onRefreshFailed(refreshErr, session, revision)
          return Promise.reject(refreshErr)
        }).finally(() => {
          window.clearTimeout(refreshTimer)
          if (refreshControllers.get(refreshKey)?.controller === controller) refreshControllers.delete(refreshKey)
          if (refreshingSession === session && refreshingRevision === revision) { isRefreshing = false; refreshingSession = null; refreshingRevision = -1 }
        }).then(access => {
          if (!currentSession()) throw new CanceledError('Authentication session changed')
          retryConfig.headers.Authorization = `Bearer ${access}`
          return axiosplus(retryConfig)
        })
      } else {
        return new Promise((resolve, reject) => {
          subscribeTokenRefresh(session, revision, (newToken) => {
            if (!currentSession()) { reject(new CanceledError('Authentication session changed')); return }
            retryConfig.headers.Authorization = `Bearer ${newToken}`
            resolve(axiosplus(retryConfig))
          }, error => reject(error))
        })
      }
    }
    const isLoginPage = window.location.pathname === '/login'
    if (!isLoginPage && !refreshToken) {
      // An anonymous tab must not clear another tab's active shared session.
      if (tokenStorage.getAccess()) clearAuthSession(session, revision)
      else tokenStorage.clearLocal()
      window.location.href = getLoginHref()
    }
  }

  if (status === 405) {
    message.showApiErrorMsg(null, getApiMessage(resData, 'common.feedback.requestError'))
  }

  return Promise.reject(err)
}

const requestStart = async (config: InternalAxiosRequestConfig) => {
  const scopedConfig = config as SessionRequestConfig
  const path = config.url?.split('?')[0]
  if (scopedConfig._authenticationSession === undefined && !tokenStorage.getAccess()
      && path !== apiAuthPath('login') && path !== apiAuthPath('refresh')) {
    await tokenStorage.resumeSharedSession()
  }
  const session = tokenStorage.getSessionId()
  if (scopedConfig._authenticationRevision !== undefined && scopedConfig._authenticationRevision !== authenticationRevision.value) return Promise.reject(new CanceledError('Authentication session changed'))
  if (scopedConfig._authenticationSession !== undefined && scopedConfig._authenticationSession !== session) return Promise.reject(new CanceledError('Authentication session changed'))
  scopedConfig._authenticationSession = session
  scopedConfig._authenticationRevision = authenticationRevision.value
  const token = tokenStorage.getAccess()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  config.headers['Accept-Language'] = getStoredLocale()
  return config
}

const requestError = (err: any) => {
  return Promise.reject(err)
}

axiosplus.interceptors.response.use(responseSuccess, responseError)
axiosplus.interceptors.request.use(requestStart, requestError)

export type { AxiosRequestConfig, AxiosResponse, AxiosError, InternalAxiosRequestConfig }
export default axiosplus
