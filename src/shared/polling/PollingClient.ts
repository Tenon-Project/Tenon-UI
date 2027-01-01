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
  private generation = 0

  constructor(
    private fn: (signal: AbortSignal) => Promise<void>,
    private options: PollingOptions
  ) {
    this.currentInterval = options.interval
  }

  /** 启动新轮询代次，可立即执行首次查询。 */
  start(immediate = false) {
    this.stop()
    this.active = true
    this.currentInterval = this.options.interval
    if (immediate) void this._run(this.generation)
    else this._schedule(this.generation)
  }

  stop() {
    this.active = false
    this.generation += 1
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.abortController?.abort()
  }

  private _current(generation: number): boolean {
    return this.active && generation === this.generation
  }

  private _schedule(generation: number) {
    if (!this._current(generation)) return
    this.timer = setTimeout(() => {
      if (!this._current(generation)) return
      this.timer = null
      void this._run(generation)
    }, this.currentInterval)
  }

  private async _run(generation: number): Promise<void> {
    if (!this._current(generation)) return
    if (this.options.enabled && !this.options.enabled()) {
      this._schedule(generation)
      return
    }
    const controller = new AbortController()
    this.abortController = controller
    try {
      await this.fn(controller.signal)
      if (this._current(generation)) this.currentInterval = this.options.interval
    } catch {
      if (this._current(generation)) {
        this.currentInterval = Math.min(
          this.currentInterval * (this.options.backoffMultiplier ?? 2),
          this.options.maxInterval ?? 60000
        )
      }
    }
    if (this._current(generation)) this._schedule(generation)
  }
}
