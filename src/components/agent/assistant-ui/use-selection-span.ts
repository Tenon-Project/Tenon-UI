import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'

/**
 * 虚拟滚动下的长文本选择支持。
 *
 * 拖选滚出视口后锚点行会被卸载，原生选区随即塌陷，复制就是空的。这里的
 * 做法是把选区记成「消息 id + 文本偏移」的逻辑锚点，跨度内的行由
 * rangeExtractor 强制保持挂载；选区被卸载打断时按逻辑锚点还原。
 * 拖到边缘的滚动沿用浏览器原生行为，不自己接管滚动。
 */

/** 选区端点：消息 id + 该消息串联文本中的字符偏移。 */
interface LogicalPoint {
  messageId: string
  offset: number
}

/** 位置所在的文本节点不存在时（元素端点），退化为文本长度。 */
function offsetAtPosition(element: Element, node: Node, offset: number): number {
  if (!(node instanceof Text) && !(node instanceof Element)) return 0
  try {
    const range = document.createRange()
    range.setStart(element, 0)
    range.setEnd(node, offset)
    return range.toString().length
  } catch {
    // 端点不在该元素内（拖到消息之外）时放弃换算。
    return 0
  }
}

/** 把串联文本偏移还原成文本节点位置；越界时贴到最后一段。 */
function positionAtOffset(element: Element, textOffset: number): { node: Text; offset: number } | null {
  let total = 0
  let last: Text | null = null
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let current = walker.nextNode()
  while (current) {
    const text = current as Text
    if (total + text.data.length >= textOffset) {
      return { node: text, offset: Math.max(0, Math.min(textOffset - total, text.data.length)) }
    }
    total += text.data.length
    last = text
    current = walker.nextNode()
  }
  return last ? { node: last, offset: last.data.length } : null
}

/** 求节点所属消息的 id（沿父链找 `data-message-id`）。 */
function messageOwner(node: Node | null): string | null {
  const element = node instanceof Element ? node : node?.parentElement
  return element?.closest('[data-message-id]')?.getAttribute('data-message-id') ?? null
}

export function useSelectionSpan(options: {
  scrollElement: Ref<HTMLElement | null>
  /** 消息 id 列表（与虚拟列表同序）。 */
  messages: Ref<ReadonlyArray<{ id: string }>>
}) {
  const { scrollElement, messages } = options

  /** 选区覆盖的消息下标跨度；null 表示没有进行中的选择。 */
  const span = ref<{ start: number; end: number } | null>(null)

  const indexById = computed(() => {
    const map = new Map<string, number>()
    messages.value.forEach((message, index) => map.set(message.id, index))
    return map
  })

  let anchor: LogicalPoint | null = null
  let focus: LogicalPoint | null = null
  let dragging = false

  /** 按逻辑锚点重设物理选区；端点行必须已挂载（span 保证）。 */
  function applyPhysicalRange(): void {
    if (!anchor || !focus) return
    const scroller = scrollElement.value
    if (!scroller) return
    const anchorEl = scroller.querySelector(`[data-message-id="${CSS.escape(anchor.messageId)}"]`)
    const focusEl = scroller.querySelector(`[data-message-id="${CSS.escape(focus.messageId)}"]`)
    if (!anchorEl || !focusEl) return
    const anchorPos = positionAtOffset(anchorEl, anchor.offset)
    const focusPos = positionAtOffset(focusEl, focus.offset)
    if (!anchorPos || !focusPos) return
    const selection = document.getSelection()
    if (!selection) return
    selection.setBaseAndExtent(anchorPos.node, anchorPos.offset, focusPos.node, focusPos.offset)
  }

  /** 记录逻辑端点并更新挂载跨度。 */
  function updatePoints(nextAnchor: LogicalPoint | null, nextFocus: LogicalPoint | null): void {
    if (nextAnchor) anchor = nextAnchor
    if (nextFocus) focus = nextFocus
    if (!anchor || !focus) {
      span.value = null
      return
    }
    const startIndex = indexById.value.get(anchor.messageId)
    const endIndex = indexById.value.get(focus.messageId)
    if (startIndex === undefined || endIndex === undefined) {
      span.value = null
      return
    }
    span.value = { start: Math.min(startIndex, endIndex), end: Math.max(startIndex, endIndex) }
  }

  /** 从当前 DOM 选区读取逻辑端点（拖选中锚点基本恒定，焦点跟随指针）。 */
  function captureFromSelection(): void {
    const selection = document.getSelection()
    if (!selection || selection.isCollapsed || !selection.rangeCount) return
    const range = selection.getRangeAt(0)
    const anchorOwner = messageOwner(range.startContainer)
    const focusOwner = messageOwner(range.endContainer)
    if (!anchorOwner || !focusOwner) return
    const anchorEl = (range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement)?.closest('[data-message-id]')
    const focusEl = (range.endContainer instanceof Element ? range.endContainer : range.endContainer.parentElement)?.closest('[data-message-id]')
    if (!anchorEl || !focusEl) return
    updatePoints(
      { messageId: anchorOwner, offset: offsetAtPosition(anchorEl, range.startContainer, range.startOffset) },
      { messageId: focusOwner, offset: offsetAtPosition(focusEl, range.endContainer, range.endOffset) },
    )
  }

  /**
   * 拖选期间选区被行的卸载打断时按逻辑锚点补回。
   * 只在拖拽手势中执行，避免和用户点击造成的塌陷抢控选区。
   */
  function restoreSelection(): void {
    if (!dragging || !anchor || !focus) return
    const selection = document.getSelection()
    if (!selection) return
    if (!selection.isCollapsed && selection.rangeCount > 0) return
    applyPhysicalRange()
  }

  function onSelectionChange(): void {
    const selection = document.getSelection()
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      // 拖拽中塌陷多为锚点行被卸载，稍后由 restoreSelection 补回。
      if (dragging) return
      span.value = null
      return
    }
    captureFromSelection()
  }

  function onMouseDown(event: MouseEvent): void {
    if (event.button !== 0) return
    // 新的按下即重置上一轮；是否真的进入拖选由随后的 selectionchange 判定。
    dragging = true
    anchor = null
    focus = null
    span.value = null
  }

  function onMouseMove(): void {
    if (!dragging) return
    restoreSelection()
  }

  function onMouseUp(): void {
    dragging = false
    // 松手后保留 span：跨度内的行保持挂载，Ctrl+C 才能复制完整内容；
    // 下一次 mousedown 或选区塌陷时清除。
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    dragging = false
    anchor = null
    focus = null
    span.value = null
  }

  /**
   * 自定义 rangeExtractor：在默认可见窗口之外，把选区跨度内的行强制
   * 纳入渲染，保证物理选区完整、Ctrl+C 可复制。
   */
  function rangeExtractor(range: { startIndex: number; endIndex: number; overscan: number; count: number }): number[] {
    const start = Math.max(0, range.startIndex - range.overscan)
    const end = Math.min(range.count - 1, range.endIndex + range.overscan)
    const indexes: number[] = []
    for (let i = start; i <= end; i += 1) indexes.push(i)
    const current = span.value
    if (current) {
      for (let i = current.start; i <= current.end; i += 1) {
        if (i >= 0 && i < range.count && !indexes.includes(i)) indexes.push(i)
      }
      indexes.sort((a, b) => a - b)
    }
    return indexes
  }

  const onScrollerMouseDown = (event: MouseEvent): void => onMouseDown(event)
  const onDocumentMouseMove = (): void => onMouseMove()
  const onWindowMouseUp = (): void => onMouseUp()
  const onDocumentKeyDown = (event: KeyboardEvent): void => onKeyDown(event)
  const onDocumentSelectionChange = (): void => onSelectionChange()

  watch(scrollElement, (element, previous) => {
    previous?.removeEventListener('mousedown', onScrollerMouseDown)
    element?.addEventListener('mousedown', onScrollerMouseDown)
  }, { immediate: true })

  // mousemove/mouseup 挂在 document 上：拖拽时指针会移出滚动容器（甚至出窗口），
  // 挂在容器上会丢事件。
  document.addEventListener('mousemove', onDocumentMouseMove)
  document.addEventListener('mouseup', onWindowMouseUp)
  document.addEventListener('keydown', onDocumentKeyDown)
  document.addEventListener('selectionchange', onDocumentSelectionChange)

  onBeforeUnmount(() => {
    scrollElement.value?.removeEventListener('mousedown', onScrollerMouseDown)
    document.removeEventListener('mousemove', onDocumentMouseMove)
    document.removeEventListener('mouseup', onWindowMouseUp)
    document.removeEventListener('keydown', onDocumentKeyDown)
    document.removeEventListener('selectionchange', onDocumentSelectionChange)
  })

  return { span, rangeExtractor }
}
