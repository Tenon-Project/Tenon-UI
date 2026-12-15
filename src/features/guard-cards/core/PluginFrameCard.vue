<template>
  <div class="gc-plugin-frame" data-test="plugin-card-watermark">
    <div v-if="fallback" class="gc-plugin-frame__fallback" data-test="plugin-card-fallback">
      <v-alert
        type="info"
        variant="tonal"
        density="compact"
        class="gc-plugin-frame__fallback-notice"
      >
        {{ t('guard.pluginCard.fallbackNotice') }}
      </v-alert>
      <GenericCard :blocks="blocks" />
    </div>

    <template v-else>
      <div
        v-if="loading && !srcdoc"
        class="gc-plugin-frame__loading"
        data-test="plugin-card-loading"
      >
        <v-progress-circular indeterminate size="16" width="2" color="primary" />
        <span>{{ t('guard.pluginCard.loading') }}</span>
      </div>

      <iframe
        v-if="srcdoc"
        ref="iframeRef"
        class="gc-plugin-frame__iframe"
        sandbox="allow-scripts"
        referrerpolicy="no-referrer"
        :srcdoc="srcdoc"
        :title="t('guard.pluginCard.iframeTitle', { plugin: pluginId })"
        :style="{ height: `${frameHeight}px`, colorScheme: resolvedTheme }"
        data-test="plugin-guard-iframe"
        @load="handleIframeLoad"
        @error="triggerFallback"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from 'vuetify'
import {
  guardPluginCardUi,
  type GuardPluginCardUiPayload,
  type GuardPreviewBlock,
  type GuardPreviewHeadline,
} from '@/shared/api/guard'
import type { GuardCardRenderMessage } from '@/shared/plugin-sdk/guardCardSdk'
import GenericCard from './GenericCard.vue'

const MIN_FRAME_HEIGHT = 80
const MAX_FRAME_HEIGHT = 640
const DEFAULT_FRAME_HEIGHT = 180
const DEFAULT_TIMEOUT_MS = 3000

const props = withDefaults(defineProps<{
  pluginId: string
  kindId: string
  blocks: GuardPreviewBlock[]
  headline?: GuardPreviewHeadline | null
  timeoutMs?: number
  loadCard?: (kindId: string, signal?: AbortSignal) => Promise<GuardPluginCardUiPayload>
}>(), {
  headline: null,
  timeoutMs: DEFAULT_TIMEOUT_MS,
  loadCard: guardPluginCardUi,
})

const { t, locale } = useI18n()

let vuetifyTheme: ReturnType<typeof useTheme> | null = null
try {
  vuetifyTheme = useTheme()
} catch {
  vuetifyTheme = null
}

const resolvedTheme = computed<'light' | 'dark'>(() => {
  if (vuetifyTheme) {
    const current = vuetifyTheme.global.current.value
    if (typeof current?.dark === 'boolean') return current.dark ? 'dark' : 'light'
    if (/dark/i.test(String(vuetifyTheme.global.name.value || ''))) return 'dark'
  }
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('v-theme--dark')) {
    return 'dark'
  }
  return 'light'
})

const iframeRef = ref<HTMLIFrameElement | null>(null)
const srcdoc = ref('')
const loading = ref(true)
const fallback = ref(false)
const ready = ref(false)
const frameHeight = ref(DEFAULT_FRAME_HEIGHT)

let activeChannelId = ''
let abortController: AbortController | null = null
let timeoutTimer: ReturnType<typeof globalThis.setTimeout> | null = null
let iframeLoaded = false

function createChannelId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `gc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function clonePlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function clearTimeoutTimer(): void {
  if (timeoutTimer !== null) {
    globalThis.clearTimeout(timeoutTimer)
    timeoutTimer = null
  }
}

function abortInFlight(): void {
  if (abortController) {
    abortController.abort()
    abortController = null
  }
}

function buildRenderMessage(): GuardCardRenderMessage {
  const safeHeadline = props.headline && typeof props.headline === 'object'
    ? {
        action: String(props.headline.action || ''),
        object_kind: String(props.headline.object_kind || ''),
        ...(props.headline.count !== undefined ? { count: props.headline.count } : {}),
        ...(props.headline.object_label !== undefined ? { object_label: props.headline.object_label } : {}),
      }
    : null

  return {
    type: 'guard.render',
    channelId: activeChannelId,
    blocks: Array.isArray(props.blocks) ? clonePlain(props.blocks) : [],
    headline: safeHeadline,
    locale: String(locale.value || 'zh-CN'),
    theme: resolvedTheme.value,
  }
}

function postRenderMessage(): void {
  if (fallback.value || !srcdoc.value || !activeChannelId) return
  const target = iframeRef.value?.contentWindow
  if (!target) return
  target.postMessage(buildRenderMessage(), '*')
}

function handleIframeLoad(): void {
  iframeLoaded = true
  postRenderMessage()
}

function triggerFallback(): void {
  clearTimeoutTimer()
  abortInFlight()
  loading.value = false
  ready.value = false
  iframeLoaded = false
  srcdoc.value = ''
  fallback.value = true
}

function onMessage(event: MessageEvent): void {
  const frameWin = iframeRef.value?.contentWindow
  if (!frameWin || event.source !== frameWin) return
  if (event.origin !== 'null') return

  const data = event.data
  if (!data || typeof data !== 'object' || Array.isArray(data)) return
  const record = data as Record<string, unknown>
  if (!activeChannelId || record.channelId !== activeChannelId) return

  if (record.type === 'guard.ready') {
    ready.value = true
    clearTimeoutTimer()
    return
  }

  if (record.type === 'guard.resize') {
    const rawHeight = record.height
    if (typeof rawHeight === 'number' && Number.isFinite(rawHeight) && rawHeight > 0) {
      frameHeight.value = Math.min(MAX_FRAME_HEIGHT, Math.max(MIN_FRAME_HEIGHT, Math.round(rawHeight)))
      ready.value = true
      clearTimeoutTimer()
    }
    return
  }
  // 零信任约束：仅接受 guard.ready 与 guard.resize，其余消息类型一律静默丢弃。
}

async function loadPluginCard(): Promise<void> {
  clearTimeoutTimer()
  abortInFlight()

  const kindId = String(props.kindId || '').trim()
  if (!kindId) {
    triggerFallback()
    return
  }

  const controller = new AbortController()
  abortController = controller
  const channelId = createChannelId()
  activeChannelId = channelId
  loading.value = true
  fallback.value = false
  ready.value = false
  iframeLoaded = false
  srcdoc.value = ''
  frameHeight.value = DEFAULT_FRAME_HEIGHT

  const ms = typeof props.timeoutMs === 'number' && Number.isFinite(props.timeoutMs) && props.timeoutMs > 0
    ? props.timeoutMs
    : DEFAULT_TIMEOUT_MS

  timeoutTimer = globalThis.setTimeout(() => {
    if (activeChannelId === channelId && !ready.value) {
      triggerFallback()
    }
  }, ms)

  try {
    const payload = await props.loadCard(kindId, controller.signal)
    if (controller.signal.aborted || activeChannelId !== channelId) return
    if (!payload || typeof payload.srcdoc !== 'string' || !payload.srcdoc.trim()) {
      triggerFallback()
      return
    }
    srcdoc.value = payload.srcdoc
    loading.value = false
  } catch {
    if (controller.signal.aborted || activeChannelId !== channelId) return
    triggerFallback()
  }
}

onMounted(() => {
  window.addEventListener('message', onMessage)
  void loadPluginCard()
})

watch(
  () => [props.kindId, props.pluginId],
  () => {
    void loadPluginCard()
  },
)

watch(
  [() => props.blocks, () => props.headline, () => locale.value, resolvedTheme],
  () => {
    if (iframeLoaded && !fallback.value && srcdoc.value) {
      postRenderMessage()
    }
  },
  { deep: true },
)

onBeforeUnmount(() => {
  clearTimeoutTimer()
  abortInFlight()
  window.removeEventListener('message', onMessage)
})
</script>

<style scoped>
.gc-plugin-frame {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-plugin-frame > * {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-plugin-frame__loading {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 16px 8px;
  font-size: 13px;
  opacity: 0.78;
}

.gc-plugin-frame__iframe {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 0;
  border-radius: 6px;
  background: transparent;
  display: block;
}

.gc-plugin-frame__fallback-notice {
  margin-bottom: 8px;
}
</style>
