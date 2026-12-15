import { animate, stagger, type JSAnimation } from 'animejs'
import { isReducedMotion } from './preference'
import { MOTION_DISTANCE, MOTION_DURATION, MOTION_EASING, MOTION_SCALE, MOTION_STAGGER } from './tokens'

export interface MotionCallbackOptions {
  duration?: number
  distance?: number
  delay?: number
  onComplete?: () => void
}

const activeAnimations = new WeakMap<Element, JSAnimation>()

function cancelActive(el: Element): void {
  const prev = activeAnimations.get(el)
  if (prev) {
    try {
      prev.pause()
      prev.cancel()
    } catch {
      // ignore
    }
    activeAnimations.delete(el)
  }
}

function trackAnimation(el: Element, anim: JSAnimation, onComplete?: () => void): JSAnimation {
  activeAnimations.set(el, anim)
  anim.then(() => {
    if (activeAnimations.get(el) === anim) {
      activeAnimations.delete(el)
    }
    onComplete?.()
  })
  return anim
}

/**
 * 轻柔入场：opacity + 克制微幅 translateY（减弱模式下仅保留 <=110ms 纯 opacity 淡入）。
 */
export function enterFadeSlide(el: HTMLElement, options: MotionCallbackOptions = {}): JSAnimation {
  cancelActive(el)
  const reduced = isReducedMotion()
  const distance = reduced ? 0 : (options.distance ?? MOTION_DISTANCE.sm)
  const duration = reduced ? MOTION_DURATION.reducedFade : (options.duration ?? MOTION_DURATION.enter)

  const anim = animate(el, {
    opacity: [0, 1],
    translateY: reduced ? 0 : [distance, 0],
    duration,
    delay: reduced ? 0 : (options.delay ?? 0),
    ease: reduced ? 'linear' : MOTION_EASING.animeEnter,
  })
  return trackAnimation(el, anim, options.onComplete)
}

/**
 * 干脆退场：opacity + 微幅上移淡出（减弱模式下仅保留 <=110ms 纯 opacity 淡出）。
 */
export function leaveFadeSlide(el: HTMLElement, options: MotionCallbackOptions = {}): JSAnimation {
  cancelActive(el)
  const reduced = isReducedMotion()
  const distance = reduced ? 0 : (options.distance ?? MOTION_DISTANCE.xs)
  const duration = reduced ? MOTION_DURATION.reducedFade : (options.duration ?? MOTION_DURATION.exit)

  const anim = animate(el, {
    opacity: [1, 0],
    translateY: reduced ? 0 : [0, -distance],
    duration,
    delay: 0,
    ease: reduced ? 'linear' : MOTION_EASING.animeExit,
  })
  return trackAnimation(el, anim, options.onComplete)
}

/**
 * 浮层/弹窗轻盈缩放淡入：scale(0.985 -> 1) + opacity。
 */
export function enterScaleFade(el: HTMLElement, options: MotionCallbackOptions = {}): JSAnimation {
  cancelActive(el)
  const reduced = isReducedMotion()
  const duration = reduced ? MOTION_DURATION.reducedFade : (options.duration ?? MOTION_DURATION.short)

  const anim = animate(el, {
    opacity: [0, 1],
    scale: reduced ? 1 : [MOTION_SCALE.surface, 1],
    duration,
    delay: reduced ? 0 : (options.delay ?? 0),
    ease: reduced ? 'linear' : MOTION_EASING.animeEnter,
  })
  return trackAnimation(el, anim, options.onComplete)
}

/**
 * 浮层/弹窗轻盈缩放退场。
 */
export function leaveScaleFade(el: HTMLElement, options: MotionCallbackOptions = {}): JSAnimation {
  cancelActive(el)
  const reduced = isReducedMotion()
  const duration = reduced ? MOTION_DURATION.reducedFade : (options.duration ?? MOTION_DURATION.exit)

  const anim = animate(el, {
    opacity: [1, 0],
    scale: reduced ? 1 : [1, MOTION_SCALE.surface],
    duration,
    ease: reduced ? 'linear' : MOTION_EASING.animeExit,
  })
  return trackAnimation(el, anim, options.onComplete)
}

/**
 * 仅用于首次少量卡片网格的极轻顺次入场：
 * 只对前 maxItems（默认 6 项）执行错峰，超出部分直接立即可见，避免大量卡片集体浮动。
 */
export function staggerCardsEnter(
  elements: Element[] | NodeListOf<Element>,
  options: { maxItems?: number; step?: number; cap?: number; distance?: number } = {},
): JSAnimation | null {
  const list = Array.from(elements).filter((el): el is HTMLElement => el instanceof HTMLElement)
  if (list.length === 0) return null

  const reduced = isReducedMotion()
  const maxItems = options.maxItems ?? 6
  const step = options.step ?? MOTION_STAGGER.step
  const cap = options.cap ?? MOTION_STAGGER.cap
  const distance = reduced ? 0 : (options.distance ?? MOTION_DISTANCE.xs)
  const targetList = list.slice(0, maxItems)

  if (reduced) {
    return animate(targetList, {
      opacity: [0, 1],
      duration: MOTION_DURATION.reducedFade,
      ease: 'linear',
    })
  }

  return animate(targetList, {
    opacity: [0, 1],
    translateY: [distance, 0],
    duration: MOTION_DURATION.enter,
    ease: MOTION_EASING.animeEnter,
    delay: stagger(step, {
      from: 'first',
      modifier: (val: number) => Math.min(val, cap),
    }),
  })
}

/**
 * Apple 经典表单/输入校验轻量水平微摇（±4px, 220ms）；减弱模式下直接静默跳过。
 */
export function shakeElement(el: HTMLElement | null | undefined): JSAnimation | null {
  if (!el || isReducedMotion()) return null
  cancelActive(el)
  const dx = MOTION_DISTANCE.shakeX
  const anim = animate(el, {
    translateX: [0, -dx, dx, -dx / 2, dx / 2, 0],
    duration: MOTION_DURATION.shake,
    ease: MOTION_EASING.animeStandard,
  })
  return trackAnimation(el, anim)
}

/**
 * 数据大屏 SSE 局部变更的克制微提示（仅 opacity 柔和闪动，不重排）。
 */
export function pulseElementOpacity(el: HTMLElement | null | undefined): JSAnimation | null {
  if (!el || isReducedMotion()) return null
  cancelActive(el)
  const anim = animate(el, {
    opacity: [0.62, 1],
    duration: MOTION_DURATION.enter,
    ease: MOTION_EASING.animeStandard,
  })
  return trackAnimation(el, anim)
}

/**
 * 指标数值平滑过渡（纯数值插值，不触发布局动画）；减弱模式下立即赋值。
 */
export function animateNumberValue(
  from: number,
  to: number,
  onUpdate: (value: number) => void,
  duration: number = MOTION_DURATION.numberRoll,
): JSAnimation | null {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to || isReducedMotion()) {
    onUpdate(to)
    return null
  }
  const state = { value: from }
  return animate(state, {
    value: to,
    duration,
    ease: MOTION_EASING.animeEnter,
    onUpdate: () => onUpdate(state.value),
    onComplete: () => onUpdate(to),
  })
}
