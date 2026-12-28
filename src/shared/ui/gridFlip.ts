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

import { nextTick } from 'vue'
import { isReducedMotion } from '@/shared/motion/preference'
import { MOTION_DURATION, MOTION_EASING } from '@/shared/motion/tokens'

const running = new WeakMap<HTMLElement, Animation>()

export function cancelFlip(node: HTMLElement): void {
  running.get(node)?.cancel()
  running.delete(node)
}

const DEFAULT_DURATION = MOTION_DURATION.enter
const DEFAULT_EASING = MOTION_EASING.enter

export function prefersReducedMotion(): boolean {
  return isReducedMotion()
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

  const nodes = container.querySelectorAll<HTMLElement>(`[${idAttribute}]`)
  const targets = Array.from(nodes).filter(node => {
    const id = node.getAttribute(idAttribute)
    return id && id !== ignoreId && prevRects.has(id) && typeof node.animate === 'function'
  })
  targets.forEach(cancelFlip)
  const bounds = container.getBoundingClientRect()
  const scaleX = container.offsetWidth && bounds.width ? bounds.width / container.offsetWidth : 1
  const scaleY = container.offsetHeight && bounds.height ? bounds.height / container.offsetHeight : 1
  const frames = targets.map(node => {
    const prev = prevRects.get(node.getAttribute(idAttribute)!)!
    const next = node.getBoundingClientRect()
    return {
      node,
      dx: (prev.left - next.left) / scaleX,
      dy: (prev.top - next.top) / scaleY,
      sx: next.width ? prev.width / next.width : 1,
      sy: next.height ? prev.height / next.height : 1,
    }
  })
  for (const { node, dx, dy, sx, sy } of frames) {
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && sx === 1 && sy === 1) continue
    const animation = node.animate([
      { transformOrigin: '0 0', transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})` },
      { transformOrigin: '0 0', transform: 'none' },
    ], { duration, easing })
    running.set(node, animation)
    animation.onfinish = () => {
      if (running.get(node) === animation) running.delete(node)
    }
  }
}

export function moveGridPreview(container: HTMLElement | null) {
  const idAttribute = 'data-grid-preview'
  const prev = captureFlipRects(container, idAttribute)
  if (prev.size) nextTick(() => playFlipAnimation(container, prev, { idAttribute, duration: 140 }))
}
