import { readonly, ref } from 'vue'

const authRevision = ref(0)
export const authenticationRevision = readonly(authRevision)
const externalAuthRevision = ref(0)
export const externalAuthenticationRevision = readonly(externalAuthRevision)

const ACCESS_KEY = 'accessToken'
const REFRESH_KEY = 'refreshToken'
const LOGIN_STATUS_KEY = 'loginStatus'
const STORAGE_MODE_KEY = 'authStorageMode'
const SESSION_ID_KEY = 'authSessionId'
const SESSION_EPOCH_KEY = 'authSessionEpoch'
const PERSISTENT_MODE = 'persistent'
const SESSION_MODE = 'session'

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === null || [SESSION_ID_KEY, SESSION_EPOCH_KEY, LOGIN_STATUS_KEY, STORAGE_MODE_KEY].includes(event.key)) {
      authRevision.value++; externalAuthRevision.value++
    }
  })
}

export type AuthStorageMode = typeof PERSISTENT_MODE | typeof SESSION_MODE

// Basic JWT structure validation: 3 base64url-encoded segments separated by dots.
// This prevents storing clearly malformed tokens (e.g. from XSS injection).
const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/

export function isValidJwtFormat(token: string): boolean {
  return JWT_PATTERN.test(token)
}

function readMode(): AuthStorageMode {
  return localStorage.getItem(STORAGE_MODE_KEY) === PERSISTENT_MODE ? PERSISTENT_MODE : SESSION_MODE
}

function getTokenStore(): Storage {
  return readMode() === PERSISTENT_MODE ? localStorage : sessionStorage
}

function getItem(key: string): string | null {
  const value = getTokenStore().getItem(key)
  if (value && !isValidJwtFormat(value)) {
    // Token fails basic structure validation — treat as absent
    getTokenStore().removeItem(key)
    return null
  }
  return value
}

function clearTokensOnly() {
  sessionStorage.removeItem(ACCESS_KEY)
  sessionStorage.removeItem(REFRESH_KEY)
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
}

export const tokenStorage = {
  getSessionId(): string | null {
    const session = getTokenStore().getItem(SESSION_ID_KEY), epoch = localStorage.getItem(SESSION_EPOCH_KEY)
    return session === null && epoch === null ? null : JSON.stringify([session, epoch])
  },
  getAccess(): string | null {
    return getItem(ACCESS_KEY)
  },
  getRefresh(): string | null {
    return getItem(REFRESH_KEY)
  },
  setTokens(access: string, refresh: string, remember = readMode() === PERSISTENT_MODE, options: { renewal?: boolean } = {}) {
    if (!isValidJwtFormat(access) || !isValidJwtFormat(refresh)) {
      // Refuse to store malformed tokens
      return
    }
    const store = remember ? localStorage : sessionStorage
    const previousSessionId = store.getItem(SESSION_ID_KEY)
    const sessionId = options.renewal && previousSessionId ? previousSessionId : crypto.randomUUID()
    if (!options.renewal) localStorage.setItem(SESSION_EPOCH_KEY, crypto.randomUUID())
    clearTokensOnly()
    localStorage.setItem(STORAGE_MODE_KEY, remember ? PERSISTENT_MODE : SESSION_MODE)
    store.setItem(ACCESS_KEY, access)
    store.setItem(REFRESH_KEY, refresh)
    store.setItem(SESSION_ID_KEY, sessionId)
    if (!options.renewal || !previousSessionId) authRevision.value++
  },
  getLoginStatus(): string | null {
    return getTokenStore().getItem(LOGIN_STATUS_KEY)
  },
  setLoginStatus(status: string) {
    getTokenStore().setItem(LOGIN_STATUS_KEY, status)
  },
  clear() {
    localStorage.setItem(SESSION_EPOCH_KEY, crypto.randomUUID())
    clearTokensOnly()
    sessionStorage.removeItem(SESSION_ID_KEY)
    localStorage.removeItem(SESSION_ID_KEY)
    sessionStorage.removeItem(LOGIN_STATUS_KEY)
    localStorage.removeItem(LOGIN_STATUS_KEY)
    localStorage.removeItem(STORAGE_MODE_KEY)
    authRevision.value++
  },
  isPersistent(): boolean {
    return readMode() === PERSISTENT_MODE
  },
}
