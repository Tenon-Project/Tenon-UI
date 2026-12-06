import { nextTick, ref } from 'vue'

export function useAutoScroll() {
  const containerRef = ref<HTMLElement | null>(null)
  const isPinnedToBottom = ref(true)
  const hasNewItems = ref(false)

  function onScroll() {
    const el = containerRef.value
    if (!el) return
    isPinnedToBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    if (isPinnedToBottom.value) hasNewItems.value = false
  }

  function scrollToBottom(force = false) {
    const el = containerRef.value
    if (!el) return
    if (!force && !isPinnedToBottom.value) {
      hasNewItems.value = true
      return
    }
    nextTick(() => {
      const target = containerRef.value
      if (!target) return
      target.scrollTop = target.scrollHeight
      hasNewItems.value = false
      isPinnedToBottom.value = true
    })
  }

  return {
    containerRef,
    isPinnedToBottom,
    hasNewItems,
    onScroll,
    scrollToBottom,
  }
}
