import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 测量宿主顶栏占用的高度，写入 `--host-app-bar-height`。
 *
 * 只测 `.v-app-bar` 在移动端会漏掉底部导航等其它固定元素，导致页面比视口高。
 * 这里改为按插件页面容器的实际顶部偏移推导，并在测不到容器时回退到 app bar。
 */
export function useHostAppBarHeight() {
  const appBarHeight = ref(64)
  let observer: ResizeObserver | null = null

  function updateHeight() {
    if (typeof document === 'undefined') return
    // 插件页面容器（AIChatPage 的根）距视口顶部的位置，即为宿主为顶栏预留的空间。
    const container = document.querySelector('.ai-chat-page') as HTMLElement | null
    const containerTop = container?.getBoundingClientRect().top
    const appBar = document.querySelector('.v-app-bar') as HTMLElement | null
    const measured = typeof containerTop === 'number' && containerTop > 0
      ? Math.round(containerTop)
      : Math.round(appBar?.getBoundingClientRect().height || 64)
    appBarHeight.value = Math.max(0, measured)
    document.documentElement.style.setProperty('--host-app-bar-height', `${appBarHeight.value}px`)
  }

  onMounted(() => {
    updateHeight()
    const container = document.querySelector('.ai-chat-page')
    if (container && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateHeight)
      observer.observe(container)
    }
    window.addEventListener('resize', updateHeight, { passive: true })
  })

  onBeforeUnmount(() => {
    observer?.disconnect()
    window.removeEventListener('resize', updateHeight)
  })

  return { appBarHeight }
}
