<script setup lang="ts">
import { markRaw, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import bus from 'vue3-eventbus'
import busConstant from '@/scripts/constant/bus_constant'
import { hasPermission } from '@/shared/session/user'
import { loadPluginVueComponent, listPluginFrontendComponents, invalidatePluginComponentsCatalog, type ComponentMeta } from '@/scripts/plugins/runtimeLoader'
import { createPluginHttpClient } from '@/scripts/plugins/pluginHttpClient'

interface PluginAppBarComponent extends ComponentMeta {
  component?: any
}

defineProps<{ menuItem?: boolean }>()

const widgets = ref<PluginAppBarComponent[]>([])
const pluginHttpClient = createPluginHttpClient()
let updateHandler: (() => void) | null = null
let loadSerial = 0

provide('httpClient', pluginHttpClient)

async function loadWidgets() {
  const serial = ++loadSerial
  try {
    // 共享组件清单缓存：app_bar 与 global/sidebar 复用同一份按 placement 分桶的请求结果。
    const items = (await listPluginFrontendComponents('app_bar'))
      .filter((item) => item.component_type === 'app_bar')
      .filter((item) => !!item.entry_file && hasPermission(item.required_permission))

    if (serial !== loadSerial) return
    const loaded: PluginAppBarComponent[] = []
    for (const item of items) {
      try {
        const component = await loadPluginVueComponent(item.plugin_id!, item.entry_file!, item)
        if (serial !== loadSerial) return
        loaded.push({ ...item, component: markRaw(component) })
      } catch (error) {
        if (serial !== loadSerial) return
        console.error(`加载插件 AppBar 组件 ${item.plugin_id}/${item.component_name} 失败:`, error)
      }
    }
    if (serial === loadSerial) widgets.value = loaded
  } catch {
    if (serial === loadSerial) widgets.value = []
  }
}

onMounted(() => {
  // app_bar 挂件本体（轻框架）首屏立即加载；挂件内部重内容由各挂件自身在交互时加载。
  loadWidgets()
  updateHandler = () => { invalidatePluginComponentsCatalog(); loadWidgets() }
  bus.on(busConstant.UPDATE_PLUGIN_MENU, updateHandler)
})

onBeforeUnmount(() => {
  ++loadSerial
  if (updateHandler) bus.off(busConstant.UPDATE_PLUGIN_MENU, updateHandler)
})
</script>

<template>
  <template v-if="menuItem && widgets.length">
    <v-divider />
    <v-list-subheader>{{ $t('header.tools.plugins') }}</v-list-subheader>
    <div class="d-flex align-center flex-wrap ga-2 px-2 py-1">
      <component v-for="widget in widgets" :key="`${widget.plugin_id}:${widget.component_name}`" :is="widget.component" v-bind="widget.props || {}" />
    </div>
  </template>
  <template v-else-if="!menuItem">
  <component
    v-for="widget in widgets"
    :key="`${widget.plugin_id}:${widget.component_name}`"
    :is="widget.component"
    v-bind="widget.props || {}"
  />
  </template>
</template>
