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
    const container = document.createElement('div')
    Object.defineProperty(container, 'offsetWidth', { value: 1920 })
    Object.defineProperty(container, 'offsetHeight', { value: 1080 })
    container.getBoundingClientRect = () => ({ width: 960, height: 540 } as DOMRect)
    const itemA = document.createElement('div')
    itemA.setAttribute('data-flip-id', 'mod-a')
    itemA.getBoundingClientRect = () => ({ left: 120, top: 20, width: 100, height: 80 } as DOMRect)

    const itemB = document.createElement('div')
    itemB.setAttribute('data-flip-id', 'mod-b')
    itemB.getBoundingClientRect = () => ({ left: 260, top: 40, width: 100, height: 80 } as DOMRect)

    const cancel = vi.fn()
    itemA.animate = vi.fn(() => ({ cancel }) as unknown as Animation)
    itemB.animate = vi.fn()
    container.append(itemA, itemB)

    const prevRects = new Map([
      ['mod-a', { left: 10, top: 20, width: 100, height: 80 }],
      ['mod-b', { left: 140, top: 40, width: 100, height: 80 }],
    ])

    playFlipAnimation(container, prevRects, { ignoreId: 'mod-b', duration: 220 })

    expect(itemA.animate).toHaveBeenCalledWith([
      { transformOrigin: '0 0', transform: 'translate3d(-220px, 0px, 0) scale(1, 1)' },
      { transformOrigin: '0 0', transform: 'none' },
    ], expect.objectContaining({ duration: 220 }))
    expect(itemB.animate).not.toHaveBeenCalled()
    playFlipAnimation(container, prevRects, { ignoreId: 'mod-b' })
    expect(cancel).toHaveBeenCalledOnce()
  })
})
