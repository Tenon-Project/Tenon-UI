<script setup lang="ts">
// 设置中心内的插件配置渲染面板：按插件 ID 加载其 config_entry 组件并内嵌展示，
// 与插件管理详情中的配置入口共用同一 config_entry 契约。
import { markRaw, ref, shallowRef, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import message from "@/scripts/utils/message.js"
import { getPluginConfigApi } from "@/shared/api/plugins"
import { apiPluginsPath } from "@/shared/api/paths"
import { loadPluginVueComponent } from "@/scripts/plugins/runtimeLoader"
import { showRequestError } from "@/scripts/utils/apiError"
import type { PluginConfigEntry } from "@/types/api"

const props = defineProps<{
  pluginId: string
  pluginName: string
}>()

const { t } = useI18n()

const configEntry = ref<PluginConfigEntry | null>(null)
/**
 * 运行时编译出的组件必须用 shallowRef + markRaw 保存。
 *
 * 组件对象是深层结构且不需要响应式代理；放进普通 ref 会被 Vue 递归
 * 代理，触发「received a Component that was made a reactive object」
 * 警告，并带来无谓的渲染开销。PluginPage / plugin_layout 同此约定。
 */
const configComponent = shallowRef<object | null>(null)
const configError = ref('')
const configLoading = ref(false)

let configRequestVersion = 0

/** 加载当前插件的 config_entry 与 Vue 组件；切换插件或重载时重新拉取。 */
async function loadConfig(): Promise<void> {
  const requestVersion = ++configRequestVersion
  const pluginId = props.pluginId
  const isCurrent = () => requestVersion === configRequestVersion && props.pluginId === pluginId
  configEntry.value = null
  configComponent.value = null
  configError.value = ''
  configLoading.value = Boolean(pluginId)
  if (!pluginId) return
  try {
    const res = await getPluginConfigApi(pluginId)
    if (!isCurrent()) return
    const data = (res.data || {}) as { entry?: PluginConfigEntry | null }
    const entry = data.entry || null
    const entryFile = String(entry?.entry_file || entry?.entry || '')
    if (entryFile) {
      const component = await loadPluginVueComponent(pluginId, entryFile, entry || {})
      if (!isCurrent()) return
      configEntry.value = entry
      configComponent.value = markRaw(component)
    } else {
      configEntry.value = entry
      configError.value = t('settings.pluginConfigs.noComponent')
    }
  } catch (e: unknown) {
    if (!isCurrent()) return
    configError.value = e instanceof Error ? e.message : String(e)
    showRequestError(message, null, e, t('plugin.messages.configComponentLoadFailed'))
  } finally {
    if (isCurrent()) configLoading.value = false
  }
}

/**
 * config_entry 声明的组件 props：插件 ID、本插件 API 根路径与插件自定义 props。
 *
 * `apiBase` 传「本插件根」（`/api/plugins/<pluginId>`）而不是 plugins 根
 * （`/api/plugins`）：插件组件是运行时编译的独立单元，不该再关心自己的
 * plugin_id 如何拼进 URL。需要 plugins 根时仍可自行 strip 末尾段。
 * 组件若把 apiBase 当不透明前缀直接拼子路径（`${apiBase}/providers`），
 * 传本插件根才落到 `/api/plugins/<id>/providers`；传 plugins 根会少一层，
 * 被 pluginHttpClient 判为跨插件访问而拒绝。
 */
function componentProps(): Record<string, unknown> {
  return {
    pluginId: props.pluginId,
    apiBase: apiPluginsPath(`/${props.pluginId}`),
    ...(configEntry.value?.props || {}),
  }
}

watch(() => props.pluginId, () => { void loadConfig() }, { immediate: true })

onBeforeUnmount(() => {
  configRequestVersion++
  configComponent.value = null
})

defineExpose({ reload: loadConfig })
</script>

<template>
  <div class="plugin-config-panel">
    <div v-if="configLoading" class="text-center py-8">
      <v-progress-circular indeterminate color="primary" />
      <div class="mt-2 text-body-2 text-medium-emphasis">{{ t('plugin.config.loading') }}</div>
    </div>
    <v-alert
      v-else-if="configError"
      type="error"
      variant="tonal"
      density="comfortable"
      class="mb-4"
    >
      <div class="d-flex align-center flex-wrap gap-2">
        <span class="flex-grow-1">{{ t('plugin.config.loadFailed', { error: configError }) }}</span>
        <v-btn size="small" variant="outlined" color="primary" rounded="pill" @click="loadConfig">
          {{ t('common.actions.retry') }}
        </v-btn>
      </div>
    </v-alert>
    <component
      :is="configComponent"
      v-else-if="configComponent"
      v-bind="componentProps()"
    />
    <v-alert
      v-else
      type="info"
      variant="tonal"
      density="comfortable"
    >
      {{ t('settings.pluginConfigs.noComponent') }}
      <span v-if="pluginName" class="text-medium-emphasis">（{{ pluginName }}）</span>
    </v-alert>
  </div>
</template>

<style scoped>
.plugin-config-panel {
  min-height: 160px;
}
</style>
