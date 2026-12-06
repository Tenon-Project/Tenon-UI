/**
 * Vuetify 主题到 Monaco 主题的同步 composable。
 *
 * 用户在顶栏切换明暗后，已挂载的编辑器需要立即换肤。
 */
import { onBeforeUnmount, watch } from 'vue'
import { useTheme } from 'vuetify'
import { EDITOR_THEME_NAMES, themeNameFor } from './theme'
import type { MonacoModule } from './monaco'

/** 主题同步控制器。 */
export interface MonacoThemeBinding {
  /** 读取当前应使用的主题名。 */
  currentThemeName: () => string
  /** 在 Monaco 加载完成后调用，立即应用一次当前主题。 */
  applyNow: () => void
}

/**
 * 让 Monaco 主题跟随 Vuetify 明暗切换。
 *
 * 两个容易踩的点：
 *
 * 1. 调用发生在组件 setup 阶段，此时 Monaco 通常尚未加载完成（编辑器是
 *    懒加载的），因此返回绑定对象，调用方必须在 `loadMonaco()` 兑现后调用
 *    `applyNow()`，否则编辑器会一直停留在 Monaco 默认的亮色主题。
 * 2. 监听源必须用 `theme.global.name`（字符串，切换必然变化）而不是
 *    `theme.global.current.value.dark`：后者在主题对象被整体替换时不会
 *    触发响应式更新，表现就是"切了明暗但编辑器不跟随"。
 *
 * @param getMonaco 返回已加载的 Monaco 命名空间，未加载时返回 null。
 * @returns 主题绑定控制器。
 */
export function useMonacoTheme(getMonaco: () => MonacoModule | null): MonacoThemeBinding {
  let vuetifyTheme: ReturnType<typeof useTheme> | null = null
  try {
    vuetifyTheme = useTheme()
  } catch {
    // 独立挂载场景（组件测试、预览页）可能没有安装 Vuetify，
    // 此时编辑器仍可工作，只是不跟随明暗切换。
    vuetifyTheme = null
  }

  /** 判断当前是否暗色：优先读主题对象，其次按主题名兜底。 */
  const isDark = (): boolean => {
    if (!vuetifyTheme) return false
    const current = vuetifyTheme.global.current.value
    if (typeof current?.dark === 'boolean') return current.dark
    return /dark/i.test(String(vuetifyTheme.global.name.value || ''))
  }

  const currentThemeName = (): string => themeNameFor(isDark())

  let applied = ''

  const apply = (): void => {
    const monaco = getMonaco()
    if (!monaco) return
    const name = currentThemeName()
    if (name === applied) return
    monaco.editor.setTheme(name)
    applied = name
  }

  if (vuetifyTheme) {
    // 主题名变化必然伴随明暗可能变化，两个来源都监听以覆盖自定义主题切换。
    const stopName = watch(() => vuetifyTheme?.global.name.value, apply, { flush: 'post' })
    const stopCurrent = watch(() => vuetifyTheme?.global.current.value, apply, { flush: 'post' })
    onBeforeUnmount(() => {
      stopName()
      stopCurrent()
    })
  }

  return { currentThemeName, applyNow: apply }
}

/**
 * 返回当前应当使用的 Monaco 主题名。
 *
 * @param dark Vuetify 当前是否为暗色。
 * @returns 主题名。
 */
export function currentEditorThemeName(dark: boolean): string {
  const name = themeNameFor(Boolean(dark))
  return EDITOR_THEME_NAMES.includes(name) ? name : EDITOR_THEME_NAMES[0]
}
