/**
 * 轻量级 CSS Grid FLIP 布局动画工具。
 *
 * CSS Grid 的 grid-column / grid-row 变化是瞬时跳变的，无法直接通过 CSS transition 过渡。
 * 通过在布局变更前捕获每个网格项的 DOMRect，变更后计算位置/尺寸差值并以 GPU transform
 * 平滑过渡，实现拖拽挤开、缩放让位、自动排列、恢复默认等场景下的丝滑动画。
 */

export interface FlipRect {
  left: number
  top: number
  width: number
  height: number
}

export interface FlipPlayOptions {
  /** 正在拖拽中的元素 ID（其自身由指针跟手 transform 控制，不参与 FLIP） */
  ignoreId?: string | null
  /** 过渡时长（ms） */
  duration?: number
  /** 缓动曲线 */
  easing?: string
  /** 属性名，默认 data-flip-id */
  idAttribute?: string
}

const DEFAULT_DURATION = 260
const DEFAULT_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)'

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/**
 * 捕获容器内所有带 [data-flip-id] 元素的当前视口几何位置。
 */
export function captureFlipRects(
  container: HTMLElement | null | undefined,
  idAttribute = 'data-flip-id',
): Map<string, FlipRect> {
  const map = new Map<string, FlipRect>()
  if (!container || prefersReducedMotion()) return map
  const nodes = container.querySelectorAll<HTMLElement>(`[${idAttribute}]`)
  nodes.forEach((node) => {
    const id = node.getAttribute(idAttribute)
    if (!id) return
    const rect = node.getBoundingClientRect()
    if (rect.width <= 0 && rect.height <= 0) return
    map.set(id, {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    })
  })
  return map
}

/**
 * 在 DOM 更新后播放 FLIP 位置过渡动画。
 */
export function playFlipAnimation(
  container: HTMLElement | null | undefined,
  prevRects: Map<string, FlipRect>,
  options: FlipPlayOptions = {},
): void {
  if (!container || prevRects.size === 0 || prefersReducedMotion()) return
  const {
    ignoreId = null,
    duration = DEFAULT_DURATION,
    easing = DEFAULT_EASING,
    idAttribute = 'data-flip-id',
  } = options

  const animatedNodes: Array<{ node: HTMLElement; dx: number; dy: number }> = []
  const nodes = container.querySelectorAll<HTMLElement>(`[${idAttribute}]`)

  nodes.forEach((node) => {
    const id = node.getAttribute(idAttribute)
    if (!id || (ignoreId && id === ignoreId)) return
    const prev = prevRects.get(id)
    if (!prev) return
    const next = node.getBoundingClientRect()
    const dx = prev.left - next.left
    const dy = prev.top - next.top
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
    animatedNodes.push({ node, dx, dy })
  })

  if (animatedNodes.length === 0) return

  // First -> Invert：立即反向定位到旧坐标
  animatedNodes.forEach(({ node, dx, dy }) => {
    node.style.transition = 'none'
    node.style.transform = `translate3d(${dx}px, ${dy}px, 0)`
    node.style.willChange = 'transform'
  })

  // 强制一次同步回流，确保初始 transform 生效
  void container.offsetWidth

  // Play：在下一帧平滑过渡到目标槽位
  const raf = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16)

  raf(() => {
    animatedNodes.forEach(({ node }) => {
      node.style.transition = `transform ${duration}ms ${easing}`
      node.style.transform = ''
      const cleanup = () => {
        node.style.transition = ''
        node.style.willChange = ''
        node.removeEventListener('transitionend', cleanup)
      }
      node.addEventListener('transitionend', cleanup, { once: true })
      setTimeout(cleanup, duration + 60)
    })
  })
}
