import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'

/**
 * useMonacoTheme 的行为测试。
 *
 * 重点覆盖"页面切换明暗后编辑器跟随"这一路径：必须监听主题名/主题对象，
 * 并且在 Monaco 加载完成后主动应用一次初始主题。
 *
 * 注意 mock 必须返回真正的 Vue ref。`watch` 依赖响应式追踪，把普通对象
 * 包成 `{ value }` 不会被追踪，测试会误报"切换不触发"。
 */
const themeName = ref<string>('light')
const themeCurrent = ref<{ dark?: boolean }>({ dark: false })

vi.mock('vuetify', () => ({
  // 返回稳定引用，否则 watch 监听的是旧对象，切换不会触发。
  useTheme: () => ({
    global: { name: themeName, current: themeCurrent },
  }),
}))

import { useMonacoTheme } from '@/shared/editor/useMonacoTheme'
import type { MonacoThemeBinding } from '@/shared/editor/useMonacoTheme'

/**
 * 构造一个只实现 setTheme 的最小 Monaco 桩。
 *
 * 该用例只关心 `editor.setTheme` 是否被调用，不需要构造完整 monaco 命名空间，
 * 因此在传给 composable 处做一次类型断言。
 */
function createMonacoStub(): { applied: string[]; monaco: unknown } {
  const applied: string[] = []
  return {
    applied,
    monaco: {
      editor: {
        setTheme: (name: string) => {
          applied.push(name)
        },
      },
    },
  }
}

/** 挂载一个只调用 useMonacoTheme 的宿主组件，返回读到的绑定。 */
function mountThemeHost(getMonaco: () => unknown): MonacoThemeBinding | null {
  let captured: MonacoThemeBinding | null = null
  const Host = defineComponent({
    setup() {
      captured = useMonacoTheme(getMonaco as never)
      return () => h('div')
    },
  })
  mount(Host)
  return captured
}

describe('useMonacoTheme', () => {
  it('Monaco 未加载时不调用 setTheme，加载后 applyNow 应用当前主题', () => {
    themeName.value = 'dark'
    themeCurrent.value = { dark: true }
    const { applied, monaco } = createMonacoStub()
    let monacoRef: unknown = null

    const binding = mountThemeHost(() => monacoRef)

    expect(applied).toEqual([])

    monacoRef = monaco
    binding?.applyNow()
    expect(applied).toEqual(['tenon-dark'])
  })

  it('页面切换明暗后已挂载编辑器跟随变化', async () => {
    themeName.value = 'light'
    themeCurrent.value = { dark: false }
    const { applied, monaco } = createMonacoStub()
    mountThemeHost(() => monaco)
    applied.length = 0

    // 切到暗色：主题对象整体替换
    themeName.value = 'dark'
    themeCurrent.value = { dark: true }
    await nextTick()

    expect(applied).toContain('tenon-dark')
  })

  it('切回亮色会再次切换主题', async () => {
    themeName.value = 'dark'
    themeCurrent.value = { dark: true }
    const { applied, monaco } = createMonacoStub()
    mountThemeHost(() => monaco)
    applied.length = 0

    themeName.value = 'light'
    themeCurrent.value = { dark: false }
    await nextTick()

    expect(applied).toContain('tenon-light')
  })

  it('主题名重复变化不会重复调用 setTheme', async () => {
    themeName.value = 'dark'
    themeCurrent.value = { dark: true }
    const { applied, monaco } = createMonacoStub()
    mountThemeHost(() => monaco)
    applied.length = 0

    // 同名再次触发（例如同值 set）
    themeName.value = 'dark'
    await nextTick()
    expect(applied).toEqual([])
  })

  it('主题对象缺少 dark 字段时按主题名兜底判断', () => {
    themeName.value = 'my-dark-theme'
    themeCurrent.value = {} as { dark: boolean }
    const { applied, monaco } = createMonacoStub()

    const binding = mountThemeHost(() => monaco)
    binding?.applyNow()

    expect(applied).toContain('tenon-dark')
    expect(binding?.currentThemeName()).toBe('tenon-dark')
  })
})
