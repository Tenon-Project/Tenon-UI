import { onBeforeUnmount } from 'vue'
import { isReducedMotion } from '@/shared/motion/preference'
import { MOTION_EASING } from '@/shared/motion/tokens'

export function containsPointer(canvas: HTMLElement | null, event: PointerEvent) {
  if (!canvas) return false
  const rect = canvas.getBoundingClientRect()
  return event.clientX >= rect.left && event.clientX < rect.right &&
    event.clientY >= rect.top && event.clientY < rect.bottom
}

export function useLibraryDrag() {
  let cancel: (() => void) | null = null
  onBeforeUnmount(() => cancel?.())

  return (
    start: PointerEvent,
    preview: (event: PointerEvent) => void,
    finish: (event: PointerEvent | null) => DOMRect | null | Promise<DOMRect | null>,
  ) => {
    if (cancel || !start.isPrimary || start.button !== 0 || !(start.currentTarget instanceof HTMLElement)) return
    const source = start.currentTarget
    const origin = source.getBoundingClientRect()
    const controller = new AbortController()
    const { signal } = controller
    let card: HTMLElement | null = null
    const reduced = isReducedMotion()
    source.setPointerCapture(start.pointerId)

    function move(event: PointerEvent) {
      if (event.pointerId !== start.pointerId) return
      const dx = event.clientX - start.clientX
      const dy = event.clientY - start.clientY
      if (!card) {
        if (Math.hypot(dx, dy) < 5) return
        card = source.cloneNode(true) as HTMLElement
        card.classList.add('library-drag-preview')
        card.inert = true
        card.setAttribute('aria-hidden', 'true')
        Object.assign(card.style, {
          position: 'fixed', pointerEvents: 'none', zIndex: '3200',
          top: origin.top + 'px', left: origin.left + 'px',
          width: origin.width + 'px', height: origin.height + 'px',
          margin: '0', opacity: '0.96', transition: 'none',
          color: getComputedStyle(source).color,
          backgroundColor: 'rgb(var(--v-theme-surface))',
          boxShadow: '0 10px 28px rgba(0,0,0,.24)',
        })
        document.body.append(card)
        if (!reduced) card.animate([{ scale: '0.96', opacity: 0.55 }, { scale: '1', opacity: 0.96 }],
          { duration: 160, easing: MOTION_EASING.enter })
      }
      card.style.transform = `translate3d(${dx}px, ${dy}px, 0)`
      preview(event)
    }

    async function stop(event: PointerEvent | null) {
      if (event && event.pointerId !== start.pointerId) return
      controller.abort()
      cancel = null
      if (!card) return
      const preventClick = (click: MouseEvent) => {
        click.preventDefault()
        click.stopImmediatePropagation()
      }
      source.addEventListener('click', preventClick, { once: true, capture: true })
      const clearClick = () => source.removeEventListener('click', preventClick, true)
      if (source.hasPointerCapture(start.pointerId) && !event) {
        source.addEventListener('lostpointercapture', () => setTimeout(clearClick, 0), { once: true })
      } else setTimeout(clearClick, 0)
      const target = await finish(event)
      const floating = card
      if (reduced) return floating.remove()
      const current = floating.getBoundingClientRect()
      const dx = target ? target.left + target.width / 2 - current.left - current.width / 2 : origin.left - current.left
      const dy = target ? target.top + target.height / 2 - current.top - current.height / 2 : origin.top - current.top
      const animation = floating.animate([
        { translate: '0 0', opacity: 0.96 },
        { translate: `${dx}px ${dy}px`, opacity: 0, scale: target ? '0.8' : '1' },
      ], { duration: 210, easing: MOTION_EASING.enter })
      animation.onfinish = animation.oncancel = () => floating.remove()
    }

    cancel = () => stop(null)
    window.addEventListener('pointermove', move, { signal })
    window.addEventListener('pointerup', stop, { signal })
    window.addEventListener('pointercancel', e => {
      if (e.pointerId === start.pointerId) stop(null)
    }, { signal })
    window.addEventListener('blur', cancel, { signal })
    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      stop(null)
    }, { signal, capture: true })
  }
}
