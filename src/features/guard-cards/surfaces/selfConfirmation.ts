import { shallowRef } from 'vue'
import { guardConfirmations, guardReissueConfirmationLink } from '@/shared/api/guard'
import { currentUserSnapshot, hasPermission } from '@/shared/session/user'
import { authenticationRevision } from '@/shared/auth/tokenStorage'

export type SelfConfirmationResult = 'succeeded' | 'pending' | 'cancelled' | 'failed' | 'unavailable'
interface ActiveConfirmation { id: string; ticket: string }
interface Request {
  id: string
  scope: string
  controller: AbortController
  onFailure?: (reason: string) => void
  resolve: (result: SelfConfirmationResult) => void
}

const active = shallowRef<ActiveConfirmation | null>(null)
export const selfConfirmation = active
let request: Request | null = null

function scope(): string {
  return JSON.stringify([currentUserSnapshot().id, authenticationRevision.value, location.pathname, location.search, location.hash])
}

function finish(current: Request, result: SelfConfirmationResult): void {
  if (request !== current) return
  request = null
  active.value = null
  current.controller.abort()
  current.resolve(result)
}

function isCurrent(current: Request): boolean {
  return request === current && !current.controller.signal.aborted && current.scope === scope()
}

/** Only the server's self/async eligibility flag permits a local confirmation. */
export function openSelfConfirmation(id: string, onFailure?: (reason: string) => void): Promise<SelfConfirmationResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    || request || !hasPermission('guard.center.access') || !currentUserSnapshot().id) return Promise.resolve('pending')
  return new Promise(resolve => {
    const current: Request = { id, scope: scope(), controller: new AbortController(), onFailure, resolve }
    request = current
    void (async () => {
      try {
        const { items } = await guardConfirmations({ page: 1, pageSize: 100 }, current.controller.signal)
        if (!isCurrent(current)) return finish(current, 'pending')
        if (!items.some(item => item.id === id && item.mode === 'async' && item.status === 'challenged' && item.can_reissue === true)) {
          return finish(current, 'pending')
        }
        const { ticket } = await guardReissueConfirmationLink(id, current.controller.signal)
        if (!isCurrent(current)) return finish(current, 'pending')
        if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]+$/.test(ticket)) return finish(current, 'unavailable')
        active.value = { id, ticket }
      } catch {
        finish(current, 'unavailable')
      }
    })()
  })
}

export function closeSelfConfirmationOnContextChange(): void {
  if (request && !isCurrent(request)) finish(request, 'pending')
}

export function selfConfirmationDeferred(id: string): void {
  if (request?.id === id) finish(request, 'pending')
}

export function selfConfirmationCancelled(id: string): void {
  if (request?.id === id) finish(request, 'cancelled')
}

function delay(signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (signal.aborted) return resolve()
    const onAbort = () => { clearTimeout(timer); resolve() }
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve() }, 1000)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** Receipt is not execution success; reconcile the exact confirmation status. */
export async function selfConfirmationAccepted(id: string): Promise<void> {
  const current = request
  if (!current || current.id !== id || active.value?.id !== id) return
  active.value = null
  try {
    for (let attempt = 0; attempt < 30 && isCurrent(current); attempt++) {
      const { items } = await guardConfirmations({ page: 1, pageSize: 100 }, current.controller.signal)
      if (!isCurrent(current)) break
      const item = items.find(row => row.id === id)
      if (item?.status === 'succeeded') return finish(current, 'succeeded')
      if (item && ['failed', 'expired', 'invalidated'].includes(item.status)) {
        const reason = item.result?.message
        if (typeof reason === 'string' && reason.trim()) current.onFailure?.(reason.trim().slice(0, 500))
        return finish(current, 'failed')
      }
      if (item?.status === 'cancelled') return finish(current, 'cancelled')
      await delay(current.controller.signal)
    }
  } catch {
    // Confirmation was accepted; the result may still arrive asynchronously.
  }
  finish(current, 'pending')
}
