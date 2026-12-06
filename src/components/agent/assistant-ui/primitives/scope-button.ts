import { defineComponent, h, mergeProps } from 'vue'
import { useAui, useAuiState } from '@assistant-ui/vue'
import type { AssistantClient, AssistantState } from '@assistant-ui/store/client'

export interface ScopeButtonOptions {
  visible?: (state: AssistantState) => boolean
  disabled?: (state: AssistantState) => boolean
  pressed?: (state: AssistantState) => boolean
  action: (aui: AssistantClient) => void | Promise<void>
}

/** 解析 Vue 原生 disabled 属性，保留显式 false 的语义。 */
export function attrDisabled(value: unknown): boolean {
  return value === '' || value === true || value === 'true' || (typeof value === 'number' && value !== 0)
}

/** 创建绑定到官方运行时的无样式按钮，用户监听器可取消默认动作。 */
export function scopeButton(name: string, options: ScopeButtonOptions) {
  return defineComponent({
    name,
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      const aui = useAui()
      const visible = useAuiState(options.visible || (() => true))
      const disabled = useAuiState(options.disabled || ((state) => state.thread.isDisabled))
      const pressed = useAuiState(options.pressed || (() => false))
      return () => visible.value ? h('button', mergeProps({ type:'button' }, attrs, {
        disabled: disabled.value || attrDisabled(attrs.disabled),
        ...(options.pressed ? { 'aria-pressed':pressed.value } : {}),
        onClick: (event: MouseEvent) => {
          if (!event.defaultPrevented && !disabled.value && !attrDisabled(attrs.disabled)) void options.action(aui)
        },
      }), slots.default?.()) : null
    },
  })
}
