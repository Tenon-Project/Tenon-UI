import { afterEach, describe, expect, it } from 'vitest'

import { defaultFrame, keepFrameInViewport } from './layoutPersistence'

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
}

describe('agent window layout persistence', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('centers the initial dock window in the viewport', () => {
    setViewport(1440, 900)

    const frame = defaultFrame()

    expect(frame.width).toBe(1100)
    expect(frame.height).toBe(720)
    expect(frame.x).toBe(170)
    expect(frame.y).toBe(90)
  })

  it('keeps the resize corner inside the viewport after dragging', () => {
    setViewport(973, 955)

    const frame = keepFrameInViewport({
      x: 110,
      y: 168,
      width: 893,
      height: 720,
      maximized: false,
      minimized: false,
    })

    expect(frame.x + frame.width).toBeLessThanOrEqual(961)
    expect(frame.y + frame.height).toBeLessThanOrEqual(943)
  })
})
