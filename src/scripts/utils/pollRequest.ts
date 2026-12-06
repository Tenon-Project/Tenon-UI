import axios, { AxiosResponse } from '@/shared/api/http'

interface PollRequestConfig {
  url: string
  method?: string
  interval: number
  onSuccess: (data: any) => void
  onError: (error: any) => void
  retryOnFailure?: boolean
  hiddenInterval?: number
  maxRetryInterval?: number
}

export function pollRequest(config: PollRequestConfig) {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let controller: AbortController | null = null
  let failureCount = 0

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  const nextDelay = (failed = false) => {
    const baseDelay = document.hidden
      ? config.hiddenInterval ?? Math.max(config.interval, 15)
      : config.interval

    if (!failed) {
      return baseDelay
    }

    const maxRetryInterval = config.maxRetryInterval ?? 30
    const retryDelay = Math.max(2, baseDelay) * Math.pow(2, Math.min(failureCount, 4))
    return Math.min(maxRetryInterval, retryDelay)
  }

  const schedule = (seconds: number) => {
    clearTimer()
    if (!stopped) {
      timer = setTimeout(sendRequest, seconds * 1000)
    }
  }

  function sendRequest() {
    if (stopped) {
      return
    }

    controller?.abort()
    controller = new AbortController()

    axios({
      method: config.method || 'GET',
      url: config.url,
      signal: controller.signal,
    })
      .then((response: AxiosResponse) => {
        failureCount = 0
        config.onSuccess(response.data)
        schedule(nextDelay(false))
      })
      .catch((error: any) => {
        if (stopped || error?.name === 'CanceledError' || error?.name === 'AbortError') {
          return
        }

        failureCount += 1
        config.onError(error)

        if (config.retryOnFailure !== false) {
          schedule(nextDelay(true))
        }
      })
  }

  const onVisibilityChange = () => {
    if (stopped) {
      return
    }

    clearTimer()
    schedule(document.hidden ? config.hiddenInterval ?? Math.max(config.interval, 15) : config.interval)
  }

  document.addEventListener('visibilitychange', onVisibilityChange)
  sendRequest()

  return {
    stop: () => {
      stopped = true
      clearTimer()
      controller?.abort()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    },
    start: () => {
      if (!stopped) {
        return
      }

      stopped = false
      failureCount = 0
      document.addEventListener('visibilitychange', onVisibilityChange)
      sendRequest()
    },
  }
}
