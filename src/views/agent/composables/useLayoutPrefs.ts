import { computed, onBeforeUnmount, ref, watch } from 'vue'

export type LayoutScope = 'dock' | 'page'

export interface LayoutPrefsOptions {
  /** 布局作用域；浮窗与工作台共用同一份业务状态，但各自的展开状态独立持久化。 */
  scope?: LayoutScope
  /** 该作用域下侧栏是否默认收起；用户手动切换后以本地存储为准。 */
  defaultSidebarCollapsed?: boolean
  /** 该作用域下环境面板是否默认收起。 */
  defaultContextCollapsed?: boolean
}

const MOBILE_MAX_WIDTH = 768
const COMPACT_MAX_WIDTH = 1024

function storageKeys(scope: LayoutScope) {
  return {
    sidebar: `agent.workspace.${scope}.sidebar_collapsed`,
    context: `agent.workspace.${scope}.context_collapsed`,
  }
}

function readBool(key: string, fallback: boolean) {
  if (typeof localStorage === 'undefined') return fallback
  const raw = localStorage.getItem(key)
  if (raw === null) return fallback
  return raw === '1'
}

/**
 * 工作区布局偏好。
 *
 * @param options 作用域与默认值配置。
 * @returns 侧栏/环境面板的折叠状态、断点判断与切换方法。
 */
export function useLayoutPrefs(options: LayoutPrefsOptions = {}) {
  const scope: LayoutScope = options.scope === 'dock' ? 'dock' : 'page'
  const keys = storageKeys(scope)
  const defaultSidebarCollapsed = Boolean(options.defaultSidebarCollapsed)
  const defaultContextCollapsed = Boolean(options.defaultContextCollapsed)

  const sidebarCollapsed = ref(readBool(keys.sidebar, defaultSidebarCollapsed))
  const contextCollapsed = ref(readBool(keys.context, defaultContextCollapsed))
  const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1280)
  let viewportFrame = 0

  function updateViewportWidth() {
    viewportWidth.value = typeof window !== 'undefined' ? window.innerWidth : 1280
  }

  function scheduleViewportUpdate() {
    if (typeof window === 'undefined') return
    if (viewportFrame) return
    // 移动端地址栏收起时只触发 visualViewport.resize，需要与普通 resize 统一节流。
    viewportFrame = window.requestAnimationFrame(() => {
      viewportFrame = 0
      updateViewportWidth()
    })
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', scheduleViewportUpdate, { passive: true })
    window.visualViewport?.addEventListener('resize', scheduleViewportUpdate, { passive: true })
  }

  onBeforeUnmount(() => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', scheduleViewportUpdate)
      window.visualViewport?.removeEventListener('resize', scheduleViewportUpdate)
      if (viewportFrame) {
        window.cancelAnimationFrame(viewportFrame)
        viewportFrame = 0
      }
    }
  })

  watch(sidebarCollapsed, (value) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(keys.sidebar, value ? '1' : '0')
  })
  watch(contextCollapsed, (value) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(keys.context, value ? '1' : '0')
  })

  return {
    sidebarCollapsed,
    contextCollapsed,
    isMobile: computed(() => viewportWidth.value < MOBILE_MAX_WIDTH),
    isCompact: computed(() => viewportWidth.value < COMPACT_MAX_WIDTH),
    toggleSidebar: () => { sidebarCollapsed.value = !sidebarCollapsed.value },
    toggleContext: () => { contextCollapsed.value = !contextCollapsed.value },
  }
}
