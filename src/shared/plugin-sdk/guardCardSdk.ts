import type { GuardPreviewBlock, GuardPreviewHeadline } from '../api/guard'

export interface GuardCardRenderMessage {
  type: 'guard.render'
  channelId: string
  blocks: GuardPreviewBlock[]
  headline: GuardPreviewHeadline | null
  locale: string
  theme: 'light' | 'dark'
}

export interface GuardCardReadyMessage {
  type: 'guard.ready'
  channelId: string
}

export interface GuardCardResizeMessage {
  type: 'guard.resize'
  channelId: string
  height: number
}

export interface MountGuardCardBridgeOptions {
  onRender: (msg: GuardCardRenderMessage) => void
  targetWindow?: Window
  rootEl?: HTMLElement | null
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseRenderMessage(data: unknown): GuardCardRenderMessage | null {
  if (!isPlainObject(data)) return null
  if (data.type !== 'guard.render') return null
  if (typeof data.channelId !== 'string' || !data.channelId.trim()) return null
  if (!Array.isArray(data.blocks)) return null
  if (!data.blocks.every((block) => isPlainObject(block) && typeof block.type === 'string')) {
    return null
  }
  if (data.headline !== null && data.headline !== undefined && !isPlainObject(data.headline)) {
    return null
  }
  if (typeof data.locale !== 'string') return null
  if (data.theme !== 'light' && data.theme !== 'dark') return null

  return {
    type: 'guard.render',
    channelId: data.channelId,
    blocks: data.blocks as GuardPreviewBlock[],
    headline: (data.headline ?? null) as GuardPreviewHeadline | null,
    locale: data.locale,
    theme: data.theme,
  }
}

/**
 * 在沙箱 iframe 内挂载 Guard 卡片通信桥。
 *
 * 仅接收宿主下发的 `guard.render` 展示载荷，并在握手后通过 `guard.ready` /
 * `guard.resize` 向宿主报告就绪状态与内容高度；不参与任何审批确认提交逻辑。
 */
export function mountGuardCardBridge(options: MountGuardCardBridgeOptions): () => void {
  const win = options.targetWindow ?? (typeof window !== 'undefined' ? window : undefined)
  let activeChannelId: string | null = null
  let disposed = false
  let observer: ResizeObserver | null = null

  const getRootElement = (): HTMLElement | null => (
    options.rootEl ?? win?.document?.documentElement ?? null
  )

  const postToParent = (message: GuardCardReadyMessage | GuardCardResizeMessage): void => {
    if (disposed || !win) return
    const parentWin = win.parent ?? win
    parentWin?.postMessage?.(message, '*')
  }

  const sendResize = (explicitHeight?: number): void => {
    if (disposed || !activeChannelId) return
    const root = getRootElement()
    const rawHeight = explicitHeight ?? root?.getBoundingClientRect?.().height ?? root?.scrollHeight ?? 0
    const height = Math.ceil(Number(rawHeight))
    if (Number.isFinite(height) && height > 0) {
      postToParent({
        type: 'guard.resize',
        channelId: activeChannelId,
        height,
      })
    }
  }

  const handleMessage = (event: MessageEvent): void => {
    if (disposed) return
    if (win?.parent && event.source && event.source !== win.parent) return
    const parsed = parseRenderMessage(event.data)
    if (!parsed) return
    activeChannelId = parsed.channelId
    options.onRender(parsed)
    postToParent({
      type: 'guard.ready',
      channelId: activeChannelId,
    })
    sendResize()
  }

  win?.addEventListener?.('message', handleMessage as EventListener)

  const root = getRootElement()
  const ResizeObserverCtor = (
    win as (Window & { ResizeObserver?: typeof ResizeObserver }) | undefined
  )?.ResizeObserver ?? (typeof ResizeObserver !== 'undefined' ? ResizeObserver : undefined)

  if (ResizeObserverCtor && root) {
    observer = new ResizeObserverCtor((entries) => {
      if (disposed || !activeChannelId) return
      const last = entries[entries.length - 1]
      const contentHeight = last?.contentRect?.height
      if (typeof contentHeight === 'number' && Number.isFinite(contentHeight) && contentHeight > 0) {
        sendResize(contentHeight)
        return
      }
      sendResize()
    })
    observer.observe(root)
  }

  return () => {
    if (disposed) return
    disposed = true
    win?.removeEventListener?.('message', handleMessage as EventListener)
    observer?.disconnect()
    observer = null
    activeChannelId = null
  }
}
