import { computed, ref } from 'vue'
import { exchangeOAuth2LoginTicketApi, getOAuth2LoginMethodsApi, getPluginLoginMethodsApi } from '@/shared/api/auth'
import { getStoredLocale, i18n } from '@/i18n'
import message from '@/scripts/utils/message'
import { tokenStorage } from '@/shared/auth/tokenStorage'
import { safeInternalRedirect } from '@/shared/utils/safeNavigation'

export interface LoginMethod {
  id: string
  pluginId: string
  type: string
  provider: string
  name: string
  description: string
  icon: string
  action: string
  url: string
  enabled: boolean
  configured: boolean
  available: boolean
  missingConfig: string[]
  unavailableReason: string
  order: number
  data: Record<string, any>
}

interface UseLoginMethodsOptions {
  userStore?: any
  router?: any
  route?: any
}

function normalizeApiData(res: any): any[] {
  if (Array.isArray(res?.data)) {
    return res.data
  }
  return []
}

function normalizeProviderName(method: any, id: string): string {
  const provider = String(method.provider || method.data?.provider || '').trim().toLowerCase()
  const brandNames: Record<string, string> = {
    google: 'Google',
    github: 'GitHub',
    microsoft: 'Microsoft',
  }
  const name = String(method.name || '').trim()
  if (!name || name.toLowerCase() === provider) {
    return brandNames[provider] || name || id
  }
  return name
}

function normalizeMethod(method: any): LoginMethod | null {
  if (!method) {
    return null
  }
  const id = String(method.id || '').trim()
  const url = String(method.url || '').trim()
  if (!id || !url) {
    return null
  }
  return {
    id,
    pluginId: method.plugin_id || method.pluginId || '',
    type: method.type || 'plugin',
    provider: method.provider || method.data?.provider || '',
    name: normalizeProviderName(method, id),
    description: method.description || '',
    icon: method.icon || 'mdi-login-variant',
    action: method.action || 'redirect',
    url,
    enabled: method.enabled !== false,
    configured: method.configured !== false,
    available: method.available !== false && method.enabled !== false && method.configured !== false,
    missingConfig: Array.isArray(method.missing_config) ? method.missing_config : [],
    unavailableReason: method.unavailable_reason || '',
    order: Number(method.order || 100),
    data: method.data || {},
  }
}

function appendQuery(url: string, params: Record<string, any>): string {
  if (!url || /^https?:\/\//i.test(url)) {
    return url
  }
  const target = new URL(url, window.location.origin)
  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== '') {
      target.searchParams.set(key, value)
    }
  })
  return `${target.pathname}${target.search}${target.hash}`
}

export function useLoginMethods(options: UseLoginMethodsOptions = {}) {
  const methods = ref<LoginMethod[]>([])
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<any>(null)
  const userStore = options.userStore || null
  const router = options.router || null
  const route = options.route || null

  const visibleMethods = computed(() => methods.value.filter(Boolean))
  const hasLoginMethods = computed(() => visibleMethods.value.length > 0)

  const getRedirect = () => safeInternalRedirect(route?.query?.redirect) || '/'

  async function loadLoginMethods() {
    loading.value = true
    error.value = null
    try {
      const params = {
        next: `/login?redirect=${encodeURIComponent(getRedirect())}`,
        lang: getStoredLocale(),
      }
      const responses = await Promise.allSettled([
        getOAuth2LoginMethodsApi(params),
        getPluginLoginMethodsApi(params),
      ])
      const successful = responses
        .filter((item): item is PromiseFulfilledResult<any> => item.status === 'fulfilled')
        .flatMap((item) => normalizeApiData(item.value))
      if (successful.length === 0 && responses.some((item) => item.status === 'rejected')) {
        const failed = responses.find((item): item is PromiseRejectedResult => item.status === 'rejected')
        throw failed?.reason
      }
      methods.value = (successful
        .map(normalizeMethod)
        .filter(Boolean) as LoginMethod[])
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    } catch (err) {
      error.value = err
      methods.value = []
    } finally {
      loaded.value = true
      loading.value = false
    }
  }

  async function completeTokenLogin(): Promise<boolean> {
    const hashParams = new URLSearchParams(String(route?.hash || '').replace(/^#/, ''))
    const ticket = hashParams.get('oauth2_login_ticket') || route?.query?.oauth2_login_ticket
    if (typeof ticket !== 'string' || !ticket) {
      return false
    }
    const res = await exchangeOAuth2LoginTicketApi(ticket)
    const payload = res?.data || {}
    const access = payload.access
    const refresh = payload.refresh
    if (typeof access !== 'string' || typeof refresh !== 'string') {
      return false
    }
    tokenStorage.setTokens(access, refresh, false)
    tokenStorage.setLoginStatus('true')
    if (userStore?.getUserInfo) {
      await userStore.getUserInfo()
    }
    const redirect = getRedirect()
    const target = safeInternalRedirect(redirect) || '/'
    if (router?.replace) {
      await router.replace(target)
    } else {
      window.location.href = target
    }
    return true
  }

  function startLoginMethod(method: LoginMethod | null): void {
    if (!method || method.action !== 'redirect') {
      return
    }
    if (!method.available) {
      message.showWarning(null, i18n.global.t('login.loginMethods.unavailable', { name: method.name }))
      return
    }
    const url = appendQuery(method.url, {
      lang: getStoredLocale(),
      next: `/login?redirect=${encodeURIComponent(getRedirect())}`,
    })
    window.location.href = url
  }

  return {
    methods: visibleMethods,
    loading,
    loaded,
    error,
    hasLoginMethods,
    loadLoginMethods,
    completeTokenLogin,
    startLoginMethod,
  }
}
