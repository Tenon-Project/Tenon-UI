<template>
  <div class="screen-root d-flex flex-column h-100" ref="mainCardRef">
    <ScreenHeader :date="time" class="flex-shrink-0" @back="exitScreen" />
    
    <div class="d-flex flex-column flex-grow-1 overflow-hidden pa-3 pt-0" style="position:relative;">
      <ScreenContent
        :topData="topData"
        :bottomData="bottomData"
        :extra-data="extraData"
        :is-loading="isLoading"
        :on-line-count="topData.on_line_count"
        :plugin-hooks="pluginHooks"
        :loaded-plugin-components="loadedPluginComponents"
        :screen-config="screenConfig || undefined"
        :time="time"
        class="flex-grow-1"
        style="min-height: 0;"
      />
      
      <OverlayLoading
        :loading="isLoading"
        :text="loadingText"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import ScreenHeader from "@/components/screen/ScreenHeader.vue";
import ScreenContent from "@/components/screen/ScreenContent.vue";
import {onMounted, onUnmounted, ref} from "vue";
import {useI18n} from "vue-i18n";
import OverlayLoading from "@/components/public/loading/OverlayLoading.vue";
import {useRouter} from "vue-router";
import {ScreenPluginHook} from "@/scripts/screen/screenPluginHook";
import {getScreenConfigApi} from "@/shared/api/setting";
import {getScreenDataApi} from "@/shared/api/screen";
import { displayBrowserDateTime, parseDateTime } from '@/shared/time/datetime'
import {
  createScreenStreamClient,
  isScreenRefreshEvent,
  type ScreenStreamClient,
  type ScreenUpdateEvent,
} from "@/shared/realtime/screenStream";

/** 刷新标记驱动快照重拉时的最小间隔，避免短时多次标记叠加请求。 */
const SNAPSHOT_REFRESH_MIN_INTERVAL_MS = 1000

const router = useRouter()
const { t } = useI18n()
const isLoading = ref(true)
const loadingText = ref(t('screen.loading.loading'))
let screenStreamClient: ScreenStreamClient | null = null
const time = ref('')
const topData = ref<Record<string, any>>({})
const bottomData = ref<Record<string, any>>({})
const extraData = ref<Record<string, any>>({})
const mainCardRef = ref<HTMLElement | null>(null)
const pluginHooks = ref({
  panels: { hidden: [], replaced: {}, added: [] },
  stats: { hidden: [], added: [] },
})
const loadedPluginComponents = ref<Record<string, unknown>>({})
const screenConfig = ref<Record<string, any> | null>(null)

const unwrapApiResponse = (res: any) => res?.data?.status !== undefined ? res.data : res

let appliedSnapshotVersion = 0
let latestSnapshotTime: number | null = null
let disposed = false

const onmessage = (data: ScreenUpdateEvent) => {
  if (disposed || (!data.top && !data.body)) return
  const timestamp = parseDateTime(data.time)?.getTime() ?? null
  if (timestamp !== null && latestSnapshotTime !== null && timestamp < latestSnapshotTime) return
  if (timestamp !== null) latestSnapshotTime = timestamp
  appliedSnapshotVersion++
  isLoading.value = false
  topData.value = data.top || {}
  if (!data.body || Object.keys(data.body).length < 1) {
    loadingText.value = t('screen.loading.noDetails')
  }
  bottomData.value = data.body || {}
  time.value = displayBrowserDateTime(data.time, '')
  extraData.value = {
    trends: data.trends || {},
    recent_events: data.recent_events || [],
    recent_audit: data.recent_audit || [],
    audit_heatmap: data.audit_heatmap || {},
    cluster_distribution: data.cluster_distribution || [],
    arch_distribution: data.arch_distribution || [],
  }
}

let snapshotRequest: Promise<void> | null = null
let lastSnapshotAt = 0

/**
 * 拉取当前登录用户可见范围内的大屏快照。
 *
 * 同一时刻只允许一次请求在途，并按最小间隔节流：SSE 只推送中性刷新标记，
 * 数据始终由带凭证的快照接口给出，避免把其他用户范围的数据带进页面。
 *
 * @returns 本次（或进行中的）快照请求完成的 Promise
 */
const loadScreenSnapshot = (): Promise<void> => {
  if (snapshotRequest) {
    return snapshotRequest
  }
  const now = Date.now()
  if (now - lastSnapshotAt < SNAPSHOT_REFRESH_MIN_INTERVAL_MS) {
    return Promise.resolve()
  }
  lastSnapshotAt = now
  const requestedVersion = appliedSnapshotVersion
  snapshotRequest = (async () => {
    try {
      const res = unwrapApiResponse(await getScreenDataApi())
      if (res.status === 1) {
        const data = res.data || {}
        const timestamp = parseDateTime(data.time)?.getTime() ?? null
        // 较早发出的首屏请求不得覆盖已收到的新 SSE 快照。
        if (requestedVersion !== appliedSnapshotVersion &&
          (timestamp === null || (latestSnapshotTime !== null && timestamp <= latestSnapshotTime))) return
        onmessage(data)
      }
    } catch (_error) {
      if (!disposed && appliedSnapshotVersion === 0) {
        isLoading.value = true
        loadingText.value = t('screen.loading.disconnected')
      }
    } finally {
      snapshotRequest = null
    }
  })()
  return snapshotRequest
}

/**
 * 流事件入口：刷新标记触发快照重拉，其余事件按完整快照直接渲染。
 *
 * @param event SSE 推送的事件对象
 */
const onStreamEvent = (event: ScreenUpdateEvent) => {
  if (isScreenRefreshEvent(event)) {
    void loadScreenSnapshot()
    return
  }
  onmessage(event)
}

const startScreenStream = async () => {
  screenStreamClient?.close()
  screenStreamClient = createScreenStreamClient({
    onError: () => {
      if (!time.value) {
        isLoading.value = true
        loadingText.value = t('screen.loading.disconnected')
      }
    },
  })
  screenStreamClient.onEvent(onStreamEvent)
  await screenStreamClient.connect()
}

const fullScreen = () => {
  void loadScreenSnapshot()
  void startScreenStream()
  if (!document.fullscreenEnabled) return
  const element = document.documentElement
  element.requestFullscreen?.().catch(() => {})
}

const exitScreen = () => {
  try {
    if (document.fullscreenElement) {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  } catch (e) {}
  const backState = (window.history?.state as { back?: unknown } | null)?.back
  const backPath = typeof backState === 'string' ? backState.split(/[?#]/, 1)[0] : ''
  if (
    backPath
    && backPath.startsWith('/')
    && !backPath.startsWith('/login')
    && !backPath.startsWith('/screen')
    && window.history.length > 1
  ) {
    router.back()
    return
  }
  void router.push({ name: 'dashboard' })
}

const init = async () => {
  fullScreen()

  try {
    const configRes = unwrapApiResponse(await getScreenConfigApi())
    if (configRes.status === 1) {
      screenConfig.value = configRes.data?.layout || null
    }
  } catch (e) {
    console.error('Failed to load screen configuration:', e)
  }

  const hooks = await ScreenPluginHook.loadHooks()
  pluginHooks.value = hooks

  const panelsToLoad = [
    ...Object.values(hooks.panels.replaced || {}),
    ...(hooks.panels.added || []),
  ]
  for (const panel of panelsToLoad) {
    if (panel.entry_file) {
      try {
        const component = await ScreenPluginHook.loadComponent(panel.plugin_id, panel)
        loadedPluginComponents.value[panel.id] = component
      } catch (e) {
        console.error(`Failed to load screen plugin panel ${panel.id}:`, e)
      }
    }
  }
}
onMounted(init)
onUnmounted(() => {
  disposed = true
  screenStreamClient?.close()
  screenStreamClient = null
  try {
    if (document.fullscreenElement) {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  } catch (e) {}
})
</script>

<style scoped>
/* 强制覆盖vuetify的主题背景，实现大屏专属暗黑科技风 */
.screen-root {
  background:
    /* 网格纹理 */
    linear-gradient(rgba(0, 229, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 229, 255, 0.03) 1px, transparent 1px),
    /* 径向渐变 */
    radial-gradient(circle at 50% 0%, #172442 0%, #0b1120 70%);
  background-size: 40px 40px, 40px 40px, 100% 100%;
  background-color: #0b1120;
  color: #fff !important;
  font-family: inherit;
}
.screen-root * {
  border-color: rgba(66, 153, 225, 0.2) !important;
}
.tech-font {
  font-family: 'SF Pro Display', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  letter-spacing: 1px;
}
</style>
