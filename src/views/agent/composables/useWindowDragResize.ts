import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  MINIMIZED_FRAME_HEIGHT,
  MINIMIZED_FRAME_WIDTH,
  defaultFrame,
  keepFrameInViewport,
  loadFrame,
  saveFrame,
  type AgentWindowFrame,
} from '../services/layoutPersistence.ts'

type DragMode = 'move' | 'resize'

export function useWindowDragResize() {
  const frame = ref<AgentWindowFrame>(loadFrame())
  const dragging = ref(false)
  const resizing = ref(false)
  let dragMode: DragMode = 'move'
  let startX = 0
  let startY = 0
  let startFrame = defaultFrame()
  let viewportFrame = 0

  const frameStyle = computed(() => {
    if (frame.value.maximized) {
      return {
        left: '0px',
        top: '0px',
        width: '100vw',
        height: '100dvh',
      }
    }
    if (frame.value.minimized) {
      return {
        left: `${frame.value.x}px`,
        top: `${frame.value.y}px`,
        width: `${MINIMIZED_FRAME_WIDTH}px`,
        height: `${MINIMIZED_FRAME_HEIGHT}px`,
      }
    }
    return {
      left: `${frame.value.x}px`,
      top: `${frame.value.y}px`,
      width: `${frame.value.width}px`,
      height: `${frame.value.height}px`,
    }
  })

  function stopDrag() {
    dragging.value = false
    resizing.value = false
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', stopDrag)
    window.removeEventListener('pointercancel', stopDrag)
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragging.value) return
    const dx = event.clientX - startX
    const dy = event.clientY - startY
    if (dragMode === 'move') {
      frame.value = keepFrameInViewport({ ...frame.value, x: startFrame.x + dx, y: startFrame.y + dy, maximized: false })
      return
    }
    // 最小化状态下不允许调整大小
    if (frame.value.minimized) return
    frame.value = keepFrameInViewport({
      ...frame.value,
      width: startFrame.width + dx,
      height: startFrame.height + dy,
      maximized: false,
      minimized: false,
    })
  }

  function begin(event: PointerEvent, mode: DragMode) {
    if (event.button !== 0) return
    dragMode = mode
    startX = event.clientX
    startY = event.clientY
    startFrame = { ...frame.value }
    dragging.value = true
    resizing.value = mode === 'resize'
    event.currentTarget instanceof HTMLElement && event.currentTarget.setPointerCapture?.(event.pointerId)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', stopDrag, { once: true })
    window.addEventListener('pointercancel', stopDrag, { once: true })
  }

  function startDrag(event: PointerEvent) {
    begin(event, 'move')
  }

  function startResize(event: PointerEvent) {
    begin(event, 'resize')
  }

  function toggleFullScreen() {
    frame.value = { ...frame.value, maximized: !frame.value.maximized, minimized: false }
  }

  function toggleMinimized() {
    frame.value = { ...frame.value, minimized: !frame.value.minimized, maximized: false }
  }

  /**
   * 视口变化时重新钳制浮窗，避免旋转屏幕或缩小窗口后窗口落在视口外。
   * 用 rAF 合并 resize 与 visualViewport 的重复触发。
   */
  function handleViewportChange() {
    if (viewportFrame) return
    viewportFrame = window.requestAnimationFrame(() => {
      viewportFrame = 0
      frame.value = keepFrameInViewport(frame.value)
    })
  }

  onMounted(() => {
    window.addEventListener('resize', handleViewportChange, { passive: true })
    window.visualViewport?.addEventListener('resize', handleViewportChange, { passive: true })
  })

  onBeforeUnmount(() => {
    window.removeEventListener('resize', handleViewportChange)
    window.visualViewport?.removeEventListener('resize', handleViewportChange)
    if (viewportFrame) {
      window.cancelAnimationFrame(viewportFrame)
      viewportFrame = 0
    }
    stopDrag()
  })

  watch(frame, (value) => saveFrame(value), { deep: true })

  return {
    frame,
    frameStyle,
    dragging,
    resizing,
    startDrag,
    startResize,
    toggleFullScreen,
    toggleMinimized,
  }
}
