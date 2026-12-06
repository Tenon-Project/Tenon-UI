/**
 * withSetup — 在真实组件实例中运行 composable 的测试辅助。
 *
 * composable 里的 onUnmounted / onActivated 等生命周期钩子必须在组件实例
 * 上下文里注册，直接调用会告警且钩子永不执行。这里用最小空组件承载，
 * 让测试既能拿到返回值，也能通过 unmount 触发清理逻辑。
 */
import { createApp, defineComponent, h } from 'vue'

/** withSetup 的返回结构。 */
export interface WithSetupResult<T> {
  /** composable 的返回值。 */
  readonly result: T
  /** 卸载宿主组件，触发 onUnmounted 等钩子。 */
  readonly unmount: () => void
}

/**
 * 在组件上下文中执行一个 composable。
 *
 * @param composable 要执行的 composable，通常以箭头函数形式传入。
 * @returns composable 的返回值与卸载函数。
 */
export function withSetup<T>(composable: () => T): WithSetupResult<T> {
  let result: T | undefined
  const app = createApp(defineComponent({
    setup() {
      result = composable()
      return () => h('div')
    },
  }))
  app.mount(document.createElement('div'))
  if (result === undefined) throw new Error('composable 未返回结果')
  return { result, unmount: () => app.unmount() }
}
