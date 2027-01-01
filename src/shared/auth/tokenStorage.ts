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
const SHARED_SESSION_KEY = 'authSharedSession'
const BOUND_EPOCH_KEY = 'authBoundEpoch'
const GENERATION_KEY = 'authTokenGeneration'
const PERSISTENT_MODE = 'persistent'
const SESSION_MODE = 'session'
const HANDSHAKE_MS = 900

export type AuthStorageMode = typeof PERSISTENT_MODE | typeof SESSION_MODE

type SharedSession = { id: string; epoch: string; generation: string; mode: AuthStorageMode }
type TokenPair = { access: string; refresh: string }
type Handshake = { meta: SharedSession; resolve: (accepted: boolean) => void }
const pending = new Map<string, Handshake>()
let channel: BroadcastChannel | null = null
let boundDocumentEpoch: string | null = null
let observedEpoch = typeof window === 'undefined' ? null : localStorage.getItem(SESSION_EPOCH_KEY)
let resumePromise: { key: string; promise: Promise<boolean> } | null = null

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
function readShared(): SharedSession | null {
  try {
    const meta = JSON.parse(localStorage.getItem(SHARED_SESSION_KEY) || 'null') as SharedSession | null
    if (!meta || typeof meta.id !== 'string' || !meta.id || typeof meta.generation !== 'string' || !meta.generation
      || typeof meta.epoch !== 'string' || !meta.epoch || meta.epoch !== localStorage.getItem(SESSION_EPOCH_KEY)
      || meta.mode !== readMode()) return null
    return meta
  } catch { return null }
}
function sameSession(a: SharedSession | null, b: SharedSession | null): boolean {
  return !!a && !!b && a.id === b.id && a.epoch === b.epoch && a.mode === b.mode
}
function sameGeneration(a: SharedSession | null, b: SharedSession | null): boolean {
  return sameSession(a, b) && a!.generation === b!.generation
}
function matchesBoundSession(store: Storage, meta: SharedSession): boolean {
  return store.getItem(SESSION_ID_KEY) === meta.id && store.getItem(BOUND_EPOCH_KEY) === meta.epoch
}
function validStore(): Storage | null {
  const store = getTokenStore()
  const meta = readShared()
  if (meta) {
    if (boundDocumentEpoch !== null && boundDocumentEpoch !== meta.epoch || !matchesBoundSession(store, meta)) return null
    boundDocumentEpoch = meta.epoch
    return store
  }
  // An inconsistent shared generation is never treated as a legacy session.
  if (localStorage.getItem(SHARED_SESSION_KEY) !== null) return null
  const epoch = localStorage.getItem(SESSION_EPOCH_KEY)
  const bound = store.getItem(BOUND_EPOCH_KEY)
  if (bound !== null && bound !== epoch) return null
  // A pre-upgrade tab can continue its own session, but cannot transfer an
  // unbound credential to another tab until it obtains a new valid token pair.
  if (bound === null && epoch !== null && store.getItem(ACCESS_KEY)) store.setItem(BOUND_EPOCH_KEY, epoch)
  return store
}
function readToken(store: Storage, key: string): string | null {
  const value = store.getItem(key)
  if (value && !isValidJwtFormat(value)) { store.removeItem(key); return null }
  return value
}
function getItem(key: string): string | null {
  const store = validStore()
  return store ? readToken(store, key) : null
}
function currentPair(meta: SharedSession): TokenPair | null {
  const store = meta.mode === PERSISTENT_MODE ? localStorage : sessionStorage
  if (!matchesBoundSession(store, meta) || store.getItem(GENERATION_KEY) !== meta.generation) return null
  const access = readToken(store, ACCESS_KEY), refresh = readToken(store, REFRESH_KEY)
  return access && refresh ? { access, refresh } : null
}
function clearStore(store: Storage) {
  for (const key of [ACCESS_KEY, REFRESH_KEY, LOGIN_STATUS_KEY, SESSION_ID_KEY, BOUND_EPOCH_KEY, GENERATION_KEY]) store.removeItem(key)
}
function writePair(store: Storage, meta: SharedSession, pair: TokenPair) {
  store.setItem(ACCESS_KEY, pair.access)
  store.setItem(REFRESH_KEY, pair.refresh)
  store.setItem(SESSION_ID_KEY, meta.id)
  store.setItem(BOUND_EPOCH_KEY, meta.epoch)
  store.setItem(GENERATION_KEY, meta.generation)
}
function validPair(pair: TokenPair): boolean {
  return !!pair && typeof pair.access === 'string' && typeof pair.refresh === 'string'
    && isValidJwtFormat(pair.access) && isValidJwtFormat(pair.refresh)
}
function adopt(meta: SharedSession, pair: TokenPair): boolean {
  if (meta.mode !== SESSION_MODE || !sameGeneration(meta, readShared()) || !validPair(pair)
      || boundDocumentEpoch !== null && boundDocumentEpoch !== meta.epoch) return false
  const alreadyBound = matchesBoundSession(sessionStorage, meta)
  if (!alreadyBound) clearStore(sessionStorage)
  writePair(sessionStorage, meta, pair)
  boundDocumentEpoch = meta.epoch
  observedEpoch = meta.epoch
  if (!alreadyBound) authRevision.value++
  return true
}
function getChannel(): BroadcastChannel | null {
  // Without cross-tab refresh serialization, don't transfer a rotating token
  // pair into a second session-storage context.
  if (typeof window === 'undefined' || typeof window.BroadcastChannel !== 'function'
      || typeof navigator.locks?.request !== 'function') return null
  if (channel) return channel
  try {
    channel = new window.BroadcastChannel('tenon-auth-session-v1')
    channel.onmessage = ({ data }) => {
      if (!data || typeof data !== 'object') return
      const meta = readShared()
      if (!meta || meta.mode !== SESSION_MODE || !sameGeneration(data.meta, meta)) return
      if (data.type === 'request' && typeof data.requestId === 'string' && data.requestId.length <= 64) {
        const pair = currentPair(meta)
        if (pair) channel?.postMessage({ type: 'response', requestId: data.requestId, meta, pair })
      } else if (data.type === 'response' && typeof data.requestId === 'string') {
        const handshake = pending.get(data.requestId)
        if (handshake && sameGeneration(handshake.meta, meta) && adopt(meta, data.pair)) handshake.resolve(true)
      } else if (data.type === 'renewal' && matchesBoundSession(sessionStorage, meta)) {
        adopt(meta, data.pair)
      }
    }
  } catch { channel = null }
  return channel
}
function resumeSession(): Promise<boolean> {
  const meta = readShared()
  if (!meta) return Promise.resolve(!!getItem(ACCESS_KEY))
  if (boundDocumentEpoch !== null && boundDocumentEpoch !== meta.epoch) return Promise.resolve(false)
  if (currentPair(meta)) { boundDocumentEpoch = meta.epoch; return Promise.resolve(true) }
  if (meta.mode !== SESSION_MODE) return Promise.resolve(false)
  const bus = getChannel()
  if (!bus) return Promise.resolve(false)
  const key = JSON.stringify(meta)
  if (resumePromise?.key === key) return resumePromise.promise
  const requestId = crypto.randomUUID()
  const promise = new Promise<boolean>(resolve => {
    const finish = (accepted: boolean) => {
      clearTimeout(timer); pending.delete(requestId); resolve(accepted)
    }
    const timer = setTimeout(() => finish(false), HANDSHAKE_MS)
    pending.set(requestId, { meta, resolve: finish })
    try { bus.postMessage({ type: 'request', requestId, meta }) } catch { finish(false) }
  }).finally(() => { if (resumePromise?.key === key) resumePromise = null })
  resumePromise = { key, promise }
  return promise
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== SESSION_EPOCH_KEY) return
    const epoch = localStorage.getItem(SESSION_EPOCH_KEY)
    if (event.key !== null && observedEpoch === epoch) return
    observedEpoch = epoch
    if (event.key === null || sessionStorage.getItem(BOUND_EPOCH_KEY) !== epoch) clearStore(sessionStorage)
    for (const request of [...pending.values()]) if (request.meta.epoch !== epoch) request.resolve(false)
    authRevision.value++; externalAuthRevision.value++
  })
  getChannel()
}

export const tokenStorage = {
  getSessionId(): string | null {
    const session = validStore()?.getItem(SESSION_ID_KEY) ?? null, epoch = localStorage.getItem(SESSION_EPOCH_KEY)
    return session === null && epoch === null ? null : JSON.stringify([session, epoch])
  },
  getAccess(): string | null { return getItem(ACCESS_KEY) },
  getRefresh(): string | null { return getItem(REFRESH_KEY) },
  resumeSharedSession: resumeSession,
  async withRefreshLock<T>(session: string | null, signal: AbortSignal, run: () => Promise<T>): Promise<T> {
    if (typeof navigator.locks?.request !== 'function') return run()
    return navigator.locks.request('tenon-auth-refresh:' + (session || 'legacy'), { mode: 'exclusive', signal }, run)
  },
  setTokens(access: string, refresh: string, remember = readMode() === PERSISTENT_MODE, options: { renewal?: boolean } = {}) {
    if (!isValidJwtFormat(access) || !isValidJwtFormat(refresh)) return
    const store = remember ? localStorage : sessionStorage
    const previous = readShared()
    const previousSessionId = validStore() === store ? store.getItem(SESSION_ID_KEY) : null
    const renewal = !!options.renewal && !!previousSessionId
    const epoch = renewal ? (localStorage.getItem(SESSION_EPOCH_KEY) || crypto.randomUUID()) : crypto.randomUUID()
    const meta: SharedSession = { id: renewal ? previousSessionId! : crypto.randomUUID(), epoch,
      generation: crypto.randomUUID(), mode: remember ? PERSISTENT_MODE : SESSION_MODE }
    if (!renewal) { clearStore(sessionStorage); clearStore(localStorage) }
    if (remember) clearStore(sessionStorage)
    else clearStore(localStorage) // ordinary sessions must not leave any persistent credential
    localStorage.setItem(STORAGE_MODE_KEY, meta.mode)
    writePair(store, meta, { access, refresh })
    localStorage.setItem(SHARED_SESSION_KEY, JSON.stringify(meta))
    localStorage.setItem(SESSION_EPOCH_KEY, epoch)
    observedEpoch = epoch
    boundDocumentEpoch = epoch
    if (!renewal) authRevision.value++
    if (renewal && sameSession(previous, meta) && meta.mode === SESSION_MODE) getChannel()?.postMessage({ type: 'renewal', meta, pair: { access, refresh } })
  },
  getLoginStatus(): string | null { return validStore()?.getItem(LOGIN_STATUS_KEY) ?? null },
  setLoginStatus(status: string) { getTokenStore().setItem(LOGIN_STATUS_KEY, status) },
  clearLocal() { clearStore(sessionStorage); authRevision.value++ },
  clearIfCurrent(session: string | null, revision?: number): boolean {
    if (session !== tokenStorage.getSessionId() || revision !== undefined && revision !== authRevision.value) return false
    tokenStorage.clear()
    return true
  },
  clear() {
    clearStore(sessionStorage); clearStore(localStorage)
    localStorage.removeItem(STORAGE_MODE_KEY)
    localStorage.removeItem(SHARED_SESSION_KEY)
    localStorage.setItem(SESSION_EPOCH_KEY, crypto.randomUUID())
    for (const request of [...pending.values()]) request.resolve(false)
    boundDocumentEpoch = null
    observedEpoch = localStorage.getItem(SESSION_EPOCH_KEY)
    authRevision.value++
  },
  isPersistent(): boolean { return readMode() === PERSISTENT_MODE },
}
