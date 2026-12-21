<template>
  <div class="screen-module h-100">
    <v-card v-if="module.type === 'stat'" border flat class="stat-module h-100">
      <v-card-text class="h-100 d-flex align-center justify-space-between pa-4">
        <div class="stat-copy">
          <div class="text-caption font-weight-medium stat-label">{{ moduleLabel }}</div>
          <div class="text-h5 font-weight-bold stat-number">
            <div v-if="isLoading && statValue == null" class="tenon-skeleton-block" style="width: 4ch; height: 1em" />
            <AppAnimatedNumber v-else :value="statValue" />
          </div>
        </div>
        <v-avatar class="stat-avatar" :color="statMeta.color" variant="tonal" rounded="lg" size="42">
          <v-icon size="22">{{ statMeta.icon }}</v-icon>
        </v-avatar>
      </v-card-text>
    </v-card>

    <ContentSheet v-else :title="panelTitle" class="h-100">
      <Transition name="tenon-crossfade">
        <component
          v-if="replacedPanel"
          key="replaced"
          :is="getPluginComponent(replacedPanel.id)"
          :top-data="topData"
          :bottom-data="bottomData"
          :time="time"
          :is-loading="isLoading"
        />
        <div v-else-if="panelLoading" key="loading" class="screen-module__loading pa-3">
          <AppSkeleton :variant="['audit', 'events'].includes(module.key) ? 'list' : 'chart'" :rows="3" />
        </div>
        <AppErrorState v-else-if="panelFailed" key="error" compact @retry="ensurePanelComponent(module.key)" />
        <component
          v-else-if="panelComponent"
          :key="module.key"
          :is="panelComponent"
          v-bind="panelProps"
        />
      </Transition>
    </ContentSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ContentSheet from "@/components/screen/container/ContentSheet.vue"
import AppAnimatedNumber from "@/components/common/AppAnimatedNumber.vue"
import AppSkeleton from "@/components/common/AppSkeleton.vue"
import AppErrorState from "@/components/common/AppErrorState.vue"
import { MODULE_META } from "@/scripts/screen/screenLayout"

const props = defineProps({
  module: { type: Object, required: true },
  topData: { type: Object, default: () => ({}) },
  bottomData: { type: Object, default: () => ({}) },
  extraData: { type: Object, default: () => ({}) },
  pluginHooks: { type: Object, default: () => ({ panels: { replaced: {} } }) },
  loadedPluginComponents: { type: Object, default: () => ({}) },
  time: { type: String, default: '' },
  isLoading: { type: Boolean, default: false },
})

const { t, te } = useI18n()

/**
 * 面板组件懒加载表。
 *
 * 历史实现把 14 个图表组件用静态 ``import`` 引入，Vite 会把它们全部打包进
 * ScreenModule chunk，导致进入数据大屏时一次性下载所有图表（即使布局只用其中几个）。
 * 改为 ``import.meta.glob`` 非急切导入，只有当某个 module.key 实际被布局使用时，
 * 才按需加载对应的图表 chunk，减少大屏首屏请求/体积。
 */
const panelLoaders = {
  host_status: () => import("@/components/screen/chart/HostStatus.vue"),
  cpu: () => import("@/components/screen/chart/Cpu.vue"),
  alarm_trend: () => import("@/components/screen/chart/AlarmTrend.vue"),
  memory: () => import("@/components/screen/chart/Memory.vue"),
  network: () => import("@/components/screen/chart/NetWork.vue"),
  average_load: () => import("@/components/screen/chart/AverageLoad.vue"),
  disk: () => import("@/components/screen/chart/DiskStatus.vue"),
  // 趋势类面板共用 TrendLine 组件，加载一次后复用
  cpu_trend: () => import("@/components/screen/chart/TrendLine.vue"),
  memory_trend: () => import("@/components/screen/chart/TrendLine.vue"),
  network_trend: () => import("@/components/screen/chart/TrendLine.vue"),
  disk_io_trend: () => import("@/components/screen/chart/TrendLine.vue"),
  load_trend: () => import("@/components/screen/chart/TrendLine.vue"),
  events: () => import("@/components/screen/chart/EventStream.vue"),
  audit: () => import("@/components/screen/chart/AuditStream.vue"),
  cluster: () => import("@/components/screen/chart/ClusterDist.vue"),
  heatmap: () => import("@/components/screen/chart/AuditHeatmap.vue"),
  arch: () => import("@/components/screen/chart/ArchDist.vue"),
}

// 同一图表组件按需加载缓存，避免同一 chunk 重复触发请求
const componentCache = new Map<string, any>()

const panelComponent = shallowRef<any>(null)
const panelLoading = shallowRef(false)
const panelFailed = shallowRef(false)
let panelRequest = 0

async function ensurePanelComponent(key: string) {
  const request = ++panelRequest
  panelLoading.value = false
  panelFailed.value = false
  if (!key) {
    panelComponent.value = null
    return
  }
  const cached = componentCache.get(key)
  if (cached) {
    panelComponent.value = cached
    return
  }
  const loader = panelLoaders[key as keyof typeof panelLoaders]
  if (!loader) {
    panelComponent.value = null
    return
  }
  panelLoading.value = true
  try {
    const mod = await loader()
    const component = mod.default || mod
    componentCache.set(key, component)
    if (request === panelRequest) panelComponent.value = component
  } catch {
    if (request !== panelRequest) return
    panelFailed.value = true
    panelComponent.value = null
  } finally {
    if (request === panelRequest) panelLoading.value = false
  }
}

// module.key 变化时按需加载对应图表组件，未使用的 key 不触发请求
watch(() => props.module?.key, (key) => {
  ensurePanelComponent(String(key || ''))
}, { immediate: true })

const translateMetaLabel = (meta: { labelKey?: string; label?: string }, fallback: string) => meta.labelKey && te(meta.labelKey) ? t(meta.labelKey) : (meta.label || fallback)
const statMeta = computed(() => MODULE_META.stat[props.module.key] || { label: props.module.key, icon: 'mdi-card-text-outline', color: 'cyan' })
const panelMeta = computed(() => MODULE_META.panel[props.module.key] || { label: props.module.key })
const moduleLabel = computed(() => translateMetaLabel(statMeta.value, props.module.key))
const statValue = computed(() => props.topData?.[props.module.key])
const replacedPanel = computed(() => props.pluginHooks?.panels?.replaced?.[props.module.key] || null)
const panelTitle = computed(() => replacedPanel.value?.title || translateMetaLabel(panelMeta.value, props.module.key))
const trendData = computed(() => props.extraData?.trends || {})

const panelProps = computed(() => {
  const key = props.module.key
  if (key === 'alarm_trend') return { data: props.bottomData?.alarm_trend || {}, onlineCount: props.topData?.on_line_count || 0 }
  if (key === 'cpu_trend') return { data: trendData.value.cpu_trend, unit: '%' }
  if (key === 'memory_trend') return { data: trendData.value.memory_trend, valueFormat: 'bytes' }
  if (key === 'network_trend') return { data: trendData.value.network_trend, unit: 'MB' }
  if (key === 'disk_io_trend') return { data: trendData.value.disk_io_trend, unit: 'MB' }
  if (key === 'load_trend') return { data: trendData.value.load_trend, unit: '' }
  if (key === 'events') return { data: props.extraData?.recent_events || [] }
  if (key === 'audit') return { data: props.extraData?.recent_audit || [] }
  if (key === 'cluster') return { data: props.extraData?.cluster_distribution || [] }
  if (key === 'heatmap') return { data: props.extraData?.audit_heatmap || {} }
  if (key === 'arch') return { data: props.extraData?.arch_distribution || [] }
  return { data: props.bottomData?.[key] || [] }
})

const getPluginComponent = (panelId: string) => props.loadedPluginComponents[panelId] || null
</script>

<style scoped>
.screen-module {
  min-width: 0;
  min-height: 0;
}

.screen-module__loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 120px;
}

.stat-module {
  background: rgba(15, 23, 42, 0.85) !important;
  border: 1px solid rgba(0, 229, 255, 0.15) !important;
  box-shadow: 0 0 15px rgba(0, 229, 255, 0.06) !important;
  border-radius: 8px !important;
  overflow: hidden;
}

.stat-copy {
  min-width: 0;
}

.stat-label {
  color: rgba(255, 255, 255, 0.68) !important;
}

.stat-number {
  font-family: 'SF Mono', 'Fira Code', 'Consolas', monospace;
  color: #fff !important;
  text-shadow: 0 0 10px rgba(255, 255, 255, 0.3);
  line-height: 1.1;
}

.stat-avatar {
  background: linear-gradient(135deg, rgba(0, 229, 255, 0.15), rgba(0, 229, 255, 0.05)) !important;
  border: 1px solid rgba(0, 229, 255, 0.2);
}
</style>
