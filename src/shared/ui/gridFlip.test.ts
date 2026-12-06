import { describe, expect, it, vi } from 'vitest'
import { captureFlipRects, playFlipAnimation } from './gridFlip'

describe('gridFlip', () => {
  it('captures rects for elements with data-flip-id', () => {
    const container = document.createElement('div')
    const itemA = document.createElement('div')
    itemA.setAttribute('data-flip-id', 'mod-a')
    itemA.getBoundingClientRect = () => ({ left: 10, top: 20, width: 100, height: 80 } as DOMRect)
    container.appendChild(itemA)

    const rects = captureFlipRects(container)
    expect(rects.get('mod-a')).toEqual({ left: 10, top: 20, width: 100, height: 80 })
  })

  it('inverts moved elements and ignores the actively dragged id', () => {
    const rafCallbacks: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb)
      return 1
    })

    const container = document.createElement('div')
    const itemA = document.createElement('div')
    itemA.setAttribute('data-flip-id', 'mod-a')
    itemA.getBoundingClientRect = () => ({ left: 120, top: 20, width: 100, height: 80 } as DOMRect)

    const itemB = document.createElement('div')
    itemB.setAttribute('data-flip-id', 'mod-b')
    itemB.getBoundingClientRect = () => ({ left: 260, top: 40, width: 100, height: 80 } as DOMRect)

    container.append(itemA, itemB)

    const prevRects = new Map([
      ['mod-a', { left: 10, top: 20, width: 100, height: 80 }],
      ['mod-b', { left: 140, top: 40, width: 100, height: 80 }],
    ])

    playFlipAnimation(container, prevRects, { ignoreId: 'mod-b', duration: 220 })

    expect(itemA.style.transform).toBe('translate3d(-110px, 0px, 0)')
    expect(itemB.style.transform).toBe('')

    rafCallbacks.forEach((cb) => cb(16))
    expect(itemA.style.transform).toBe('')
    expect(itemA.style.transition).toContain('220ms')

    vi.unstubAllGlobals()
  })
})
