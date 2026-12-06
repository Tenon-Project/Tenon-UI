export interface AgentWindowFrame {
  x: number
  y: number
  width: number
  height: number
  maximized: boolean
  minimized: boolean
}

export const AGENT_WINDOW_STORAGE_KEY = 'agent-core.chat-dock.frame.v5'

/** 浮窗最小化后的固定尺寸，标题栏与外框共用，避免多处硬编码。 */
export const MINIMIZED_FRAME_WIDTH = 360
export const MINIMIZED_FRAME_HEIGHT = 52

/** 浮窗与视口边缘保留的间距。 */
const VIEWPORT_MARGIN = 12

/** 期望的最小可读尺寸；视口更小时按视口收缩，避免 768~860px 区间溢出。 */
const PREFERRED_MIN_WIDTH = 720
const PREFERRED_MIN_HEIGHT = 520

/** 绝对下限，低于此值界面已不可用；仅在视口本身极小时被突破。 */
const ABSOLUTE_MIN_SIZE = 240

function viewportSize() {
  if (typeof window === 'undefined') return { width: 1280, height: 820 }
  return { width: window.innerWidth, height: window.innerHeight }
}

/**
 * 按当前视口计算浮窗可用的最小尺寸。
 *
 * 视口小于期望最小值时（如 800×600 的窄窗）退回视口内可容纳的尺寸，
 * 保证 frame 不会被推到视口外。
 *
 * @returns 最小宽度与高度（像素）。
 */
export function minFrameSize() {
  const viewport = viewportSize()
  // 可用尺寸可能小于硬下限（如 320px 宽视口），此时以视口为准，避免浮窗比屏幕还宽。
  const availableWidth = Math.max(0, viewport.width - VIEWPORT_MARGIN * 2)
  const availableHeight = Math.max(0, viewport.height - VIEWPORT_MARGIN * 2)
  return {
    width: Math.min(availableWidth, Math.max(ABSOLUTE_MIN_SIZE, Math.min(PREFERRED_MIN_WIDTH, availableWidth))),
    height: Math.min(availableHeight, Math.max(ABSOLUTE_MIN_SIZE, Math.min(PREFERRED_MIN_HEIGHT, availableHeight))),
  }
}

export function defaultFrame(): AgentWindowFrame {
  const viewport = viewportSize()
  const minimum = minFrameSize()
  // 预留 80px 让窗口两侧留白；同时不得小于最小可读尺寸。
  const availableWidth = Math.max(minimum.width, viewport.width - VIEWPORT_MARGIN * 2)
  const availableHeight = Math.max(minimum.height, viewport.height - VIEWPORT_MARGIN * 2)
  const width = Math.min(1100, Math.max(minimum.width, viewport.width - 80), availableWidth)
  const height = Math.min(720, Math.max(minimum.height, viewport.height - 80), availableHeight)
  return {
    x: Math.max(VIEWPORT_MARGIN, Math.round((viewport.width - width) / 2)),
    y: Math.max(VIEWPORT_MARGIN, Math.round((viewport.height - height) / 2)),
    width,
    height,
    maximized: false,
    minimized: false,
  }
}

export function keepFrameInViewport(frame: AgentWindowFrame): AgentWindowFrame {
  if (typeof window === 'undefined') return frame
  const viewport = viewportSize()
  if (frame.minimized) {
    const maxX = Math.max(VIEWPORT_MARGIN, viewport.width - MINIMIZED_FRAME_WIDTH - VIEWPORT_MARGIN)
    const maxY = Math.max(VIEWPORT_MARGIN, viewport.height - MINIMIZED_FRAME_HEIGHT - VIEWPORT_MARGIN)
    return {
      ...frame,
      x: Math.min(Math.max(frame.x, VIEWPORT_MARGIN), maxX),
      y: Math.min(Math.max(frame.y, VIEWPORT_MARGIN), maxY),
    }
  }
  const minimum = minFrameSize()
  // 上限必须扣除两侧边距，否则钳位后的 x 加上整视口宽会再次溢出。
  const maxAvailableWidth = Math.max(minimum.width, viewport.width - VIEWPORT_MARGIN * 2)
  const maxAvailableHeight = Math.max(minimum.height, viewport.height - VIEWPORT_MARGIN * 2)
  const width = Math.min(Math.max(frame.width, minimum.width), maxAvailableWidth)
  const height = Math.min(Math.max(frame.height, minimum.height), maxAvailableHeight)
  const maxX = Math.max(VIEWPORT_MARGIN, viewport.width - width - VIEWPORT_MARGIN)
  const maxY = Math.max(VIEWPORT_MARGIN, viewport.height - height - VIEWPORT_MARGIN)
  return {
    ...frame,
    width,
    height,
    x: Math.min(Math.max(frame.x, VIEWPORT_MARGIN), maxX),
    y: Math.min(Math.max(frame.y, VIEWPORT_MARGIN), maxY),
  }
}

export function loadFrame(): AgentWindowFrame {
  if (typeof localStorage === 'undefined') return defaultFrame()
  try {
    const raw = localStorage.getItem(AGENT_WINDOW_STORAGE_KEY)
    if (!raw) return defaultFrame()
    const parsed = JSON.parse(raw) as Partial<AgentWindowFrame>
    return keepFrameInViewport({
      ...defaultFrame(),
      ...parsed,
      maximized: Boolean(parsed.maximized),
      minimized: Boolean(parsed.minimized),
    })
  } catch {
    return defaultFrame()
  }
}

export function saveFrame(frame: AgentWindowFrame) {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(AGENT_WINDOW_STORAGE_KEY, JSON.stringify(frame))
}
