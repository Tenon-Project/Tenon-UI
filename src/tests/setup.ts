import '@testing-library/jest-dom'
import { config } from '@vue/test-utils'
import { vi } from 'vitest'

// Monaco 依赖真实 Worker 与布局能力，happy-dom 无法完整支撑。
// 组件测试只需要编辑器可挂载、可读写，因此把「加载 Monaco」这一层替换为
// 轻量桩：不加载 monaco-editor 与 monaco-yaml，也不创建真实编辑器。
// 需要验证 Monaco 集成行为的测试应显式覆盖此 mock。
vi.mock('@/shared/editor/monaco', async () => {
  const actual = await vi.importActual<typeof import('@/shared/editor/monaco')>('@/shared/editor/monaco')
  return {
    ...actual,
    loadMonaco: () => Promise.reject(new Error('monaco disabled in unit tests')),
  }
})

/**
 * 把 DOM 原型上的只读访问器改成「可读可写」。
 *
 * Vuetify 组件把 `prefix` / `dataset` 声明为组件 prop，而 `@vue/test-utils`
 * 的自动替身（stubs: { VSelect: true }）会把组件 prop 原样渲染到替身根元素上。
 * happy-dom 的 `Element.prototype.prefix` 与 `HTMLElement.prototype.dataset`
 * 只有 getter，Vue 的 patchDOMProp 赋值时抛出 TypeError 并打 [Vue warn]。
 * 这是测试替身把组件 prop 落到原生元素上的产物，与产品代码无关；读仍走原
 * getter，写入丢弃，避免让每个使用 Vuetify 自动替身的用例重复踩坑。
 *
 * @param target 声明该属性的 DOM 原型。
 * @param property 属性名。
 */
function makeReadOnlyDomAccessorAssignable(target: object, property: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(target, property)
  if (!descriptor?.get || descriptor.set) return
  Object.defineProperty(target, property, {
    configurable: true,
    get(this: unknown) {
      return descriptor.get?.call(this)
    },
    set() {
      return undefined
    },
  })
}

makeReadOnlyDomAccessorAssignable(Element.prototype, 'prefix')
makeReadOnlyDomAccessorAssignable(HTMLElement.prototype, 'dataset')

// 组件用 v-permission 做按钮级显隐。单个用例若关心权限判定会自行传入
// directives.permission 覆写；默认给一个不隐藏内容的中性指令，避免每个只需
// 渲染组件的用例都因「指令未注册」刷 Vue warn。
config.global.directives = { permission: {} }
