<script setup lang="ts">
import { markRaw, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import bus from 'vue3-eventbus'
import busConstant from '@/scripts/constant/bus_constant'
import { hasPermission, useSessionUserStore } from '@/shared/session/user'
import { tokenStorage } from '@/shared/auth/tokenStorage'
import { loadPluginVueComponent, listPluginFrontendComponents, invalidatePluginComponentsCatalog, type ComponentMeta } from '@/scripts/plugins/runtimeLoader'
import { createPluginHttpClient } from '@/scripts/plugins/pluginHttpClient'

interface PluginGlobalComponent extends ComponentMeta {
  component?: any
}

const widgets = ref<PluginGlobalComponent[]>([])
const pluginHttpClient = createPluginHttpClient()
const route = useRoute()
const sessionUser = useSessionUserStore()
let updateHandler: (() => void) | null = null
let userUpdateHandler: (() => void) | null = null
let loadSerial = 0

provide('httpClient', pluginHttpClient)

function routeName(): string {
  return typeof route.name === 'string' ? route.name : ''
}

function matchesPathPrefixes(prefixes: string[]): boolean {
  return prefixes.some((prefix) => route.path === prefix || route.path.startsWith(prefix))
}

function matchesRouteMeta(keys: string[]): boolean {
  return keys.some((key) => Boolean((route.meta as Record<string, unknown>)[key]))
}

function matchesShowRule(visibility: Record<string, unknown>): boolean {
  const showRouteNames = normalizeStringList(visibility.showRouteNames)
  const showPaths = normalizeStringList(visibility.showPaths)
  const showPathPrefixes = normalizeStringList(visibility.showPathPrefixes)
  const showMetaKeys = normalizeStringList(visibility.showMetaKeys)
  const hasShowRule = showRouteNames.length || showPaths.length || showPathPrefixes.length || showMetaKeys.length
  if (!hasShowRule) return true
  return (
    showRouteNames.includes(routeName()) ||
    showPaths.includes(route.path) ||
    matchesPathPrefixes(showPathPrefixes) ||
    matchesRouteMeta(showMetaKeys)
  )
}

function matchesHideRule(visibility: Record<string, unknown>): boolean {
  return (
    normalizeStringList(visibility.hideRouteNames).includes(routeName()) ||
    normalizeStringList(visibility.hidePaths).includes(route.path) ||
    matchesPathPrefixes(normalizeStringList(visibility.hidePathPrefixes)) ||
    matchesRouteMeta(normalizeStringList(visibility.hideMetaKeys))
  )
}

function isVisibleOnCurrentRoute(item: PluginGlobalComponent): boolean {
  const visibility = item.props?.visibility
  if (!visibility || typeof visibility !== 'object' || Array.isArray(visibility)) return true
  const rules = visibility as Record<string, unknown>
  return matchesShowRule(rules) && !matchesHideRule(rules)
}

function normalizeStringList(value: unknown): string[] {
  if (!value) return []
  if (typeof value === 'string') return [value]
  if (!Array.isArray(value)) return []
  return value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
}

function hasAuthenticatedSession(): boolean {
  return Boolean(tokenStorage.getAccess())
}

async function loadWidgets() {
  const serial = ++loadSerial
  if (!hasAuthenticatedSession()) {
    if (serial === loadSerial) widgets.value = []
    return
  }
  try {
    // 共享组件清单缓存：sidebar / global / app_bar / audit_tab 共用一份按 placement 分桶的请求，
    // 避免首屏多个挂载点各自发起 GET /api/plugins/components。
    const items = (await listPluginFrontendComponents('global'))
      .filter((item) => item.component_type === 'global')
      .filter((item) => !!item.entry_file && hasPermission(item.required_permission))
      .filter((item) => isVisibleOnCurrentRoute(item))

    const loaded: PluginGlobalComponent[] = []
    for (const item of items) {
      try {
        const component = await loadPluginVueComponent(item.plugin_id!, item.entry_file!, item)
        loaded.push({ ...item, component: markRaw(component) })
      } catch (error) {
        console.error(`加载插件全局组件 ${item.plugin_id}/${item.component_name} 失败:`, error)
      }
    }
    if (serial === loadSerial) widgets.value = loaded
  } catch {
    if (serial === loadSerial) widgets.value = []
  }
}

onMounted(() => {
  // global 挂件本体（如 AgentChatDock 的浮动按钮）是轻框架，需要在允许页面立即展示。
  // 挂件内部的重内容（workspace/详情）由挂件自身在用户点击时才加载，不在这里处理。
  loadWidgets()
  updateHandler = () => { invalidatePluginComponentsCatalog(); loadWidgets() }
  userUpdateHandler = () => { loadWidgets() }
  bus.on(busConstant.UPDATE_PLUGIN_MENU, updateHandler)
  bus.on(busConstant.UPDATE_USER_INFO, userUpdateHandler)
})

watch(() => route.fullPath, () => { loadWidgets() })
watch(
  () => [
    Boolean(tokenStorage.getAccess()),
    sessionUser.id ?? '',
    sessionUser.userName ?? '',
    Array.isArray(sessionUser.permissions) ? sessionUser.permissions.join('|') : '',
  ],
  () => { loadWidgets() },
)

onBeforeUnmount(() => {
  if (updateHandler) bus.off(busConstant.UPDATE_PLUGIN_MENU, updateHandler)
  if (userUpdateHandler) bus.off(busConstant.UPDATE_USER_INFO, userUpdateHandler)
})
</script>

<template>
  <component
    v-for="widget in widgets"
    :key="`${widget.plugin_id}:${widget.component_name}`"
    :is="widget.component"
    v-bind="widget.props || {}"
  />
</template>
