interface PollingOptions {
  interval: number
  backoffMultiplier?: number
  maxInterval?: number
  enabled?: () => boolean
}

export class PollingClient {
  private timer: ReturnType<typeof setTimeout> | null = null
  private currentInterval: number
  private abortController: AbortController | null = null
  private active = false

  constructor(
    private fn: (signal: AbortSignal) => Promise<void>,
    private options: PollingOptions
  ) {
    this.currentInterval = options.interval
  }

  start() {
    this.stop()
    this.active = true
    this.currentInterval = this.options.interval
    this._schedule()
  }

  stop() {
    this.active = false
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.abortController?.abort()
  }

  private _schedule() {
    if (!this.active) return
    this.timer = setTimeout(async () => {
      if (!this.active) return
      if (this.options.enabled && !this.options.enabled()) {
        this._schedule()
        return
      }
      this.abortController = new AbortController()
      try {
        await this.fn(this.abortController.signal)
        this.currentInterval = this.options.interval
      } catch {
        this.currentInterval = Math.min(
          this.currentInterval * (this.options.backoffMultiplier ?? 2),
          this.options.maxInterval ?? 60000
        )
      }
      if (this.active) this._schedule()
    }, this.currentInterval)
  }
}
