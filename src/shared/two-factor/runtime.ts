import { defineAsyncComponent, type Component } from 'vue'
import BuiltinCodeInput from './components/BuiltinCodeInput.vue'
import BuiltinBindQrCode from './components/BuiltinBindQrCode.vue'
import type { TwoFactorVerifierStyle } from './model'

const builtinComponents: Record<string, Component> = {
  'builtin:two-factor-code': BuiltinCodeInput,
  'builtin:two-factor-bind-qrcode': BuiltinBindQrCode,
}

export interface PluginComponentRef {
  pluginId: string
  componentPath: string
}

export function parsePluginComponentRef(componentRef = ''): PluginComponentRef | null {
  const value = String(componentRef || '').trim()
  if (!value.startsWith('plugin:')) return null
  const rest = value.slice('plugin:'.length)
  const slashIndex = rest.indexOf('/')
  if (slashIndex <= 0 || slashIndex === rest.length - 1) return null
  return {
    pluginId: rest.slice(0, slashIndex),
    componentPath: rest.slice(slashIndex + 1),
  }
}

export function resolveTwoFactorComponent(style: TwoFactorVerifierStyle | null | undefined): Component {
  const componentRef = String(style?.component || '').trim()
  if (builtinComponents[componentRef]) return builtinComponents[componentRef]

  const pluginRef = parsePluginComponentRef(componentRef)
  if (pluginRef) {
    return defineAsyncComponent(async () => {
      // 仅在插件 verifier 被选中时加载插件运行时，避免内置验证器卷入全局弹窗循环依赖。
      const { loadPluginVueComponent } = await import('@/shared/plugin-sdk/runtimeLoader')
      return loadPluginVueComponent(pluginRef.pluginId, pluginRef.componentPath, {
        component_type: 'two_factor_verifier',
        component_name: style?.id || pluginRef.componentPath,
        ...(style?.component_meta || {}),
      })
    })
  }

  return BuiltinCodeInput
}
