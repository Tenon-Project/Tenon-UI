<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import message from '@/scripts/utils/message'
import {
  createNodeSystemLogFollowApi,
  stopNodeSystemLogFollowApi,
  type NodeSystemLogFollow,
  type NodeSystemLogSource,
} from '@/shared/api/node_manager'
import {
  NodeSystemLogFollowStreamClient,
  type NodeSystemLogFollowStreamEvent,
  type NodeSystemLogFollowStreamStatus,
} from '@/shared/realtime/nodeSystemLogFollowStream'
import { getApiErrorMessage } from '@/scripts/utils/apiError'

const props = defineProps<{ nodeUuid: string; online: boolean }>()
const source = shallowRef<NodeSystemLogSource>('agent')
const serviceId = shallowRef('')
const contains = shallowRef('')
const maxSeconds = shallowRef(300)
const follow = ref<NodeSystemLogFollow | null>(null)
const lines = ref<string[]>([])
const loading = shallowRef(false)
const streamStatus = shallowRef<NodeSystemLogFollowStreamStatus>('idle')
const stream = shallowRef<NodeSystemLogFollowStreamClient | null>(null)

const requiresService = computed(() => source.value === 'service')
const canStart = computed(() => props.online && !!props.nodeUuid && !active.value && (!requiresService.value || /^[A-Za-z0-9_.@-]{1,128}$/.test(serviceId.value)))
const active = computed(() => ['requested', 'running', 'stopping'].includes(follow.value?.status || ''))
const terminal = computed(() => ['stopped', 'completed', 'failed', 'expired'].includes(follow.value?.status || ''))
const FOLLOW_ERROR_MESSAGES: Record<string, string> = {
  OUTPUT_LIMIT_EXCEEDED: '日志跟随输出超过限制',
  DISPATCH_FAILED: '日志跟随下发失败',
  STOP_DISPATCH_FAILED: '日志跟随停止下发失败',
  FOLLOW_EXPIRED: '日志跟随会话已过期',
}
const followErrorMessage = computed(() => {
  const code = follow.value?.error_code || ''
  if (!code) return ''
  return FOLLOW_ERROR_MESSAGES[code] || '日志跟随失败，请稍后重试'
})

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data ? (data as { data?: T }).data || null : data as T || null
}

function closeStream(): void {
  stream.value?.close()
  stream.value = null
}

function receiveEvent(event: NodeSystemLogFollowStreamEvent): void {
  if (event.event === 'node.system_log.follow.entry' && typeof event.entry === 'string') {
    lines.value = [...lines.value, event.entry].slice(-1000)
    return
  }
  if (!follow.value || event.event !== 'node.system_log.follow.status') return
  follow.value = {
    ...follow.value,
    status: (event.status || follow.value.status) as NodeSystemLogFollow['status'],
    entry_count: typeof event.entry_count === 'number' ? event.entry_count : follow.value.entry_count,
    error_code: event.error_code || follow.value.error_code,
    // SSE error_message 来自节点，不能把它作为 UI 文案渲染。
    error_message: '',
  }
  if (['stopped', 'completed', 'failed', 'expired'].includes(follow.value.status)) closeStream()
}

function openStream(item: NodeSystemLogFollow): void {
  if (!item.sse_path) {
    message.showError(null, '日志跟随实时通道地址缺失')
    return
  }
  closeStream()
  const client = new NodeSystemLogFollowStreamClient({
    followId: item.follow_id,
    path: item.sse_path,
    purpose: item.sse_purpose,
    onStatus: (status) => { streamStatus.value = status },
    onError: (error) => {
      console.error('node system-log follow stream failed', error)
      if (streamStatus.value !== 'closed') message.showError(null, '日志跟随实时通道连接失败')
    },
  })
  client.onEvent(receiveEvent)
  stream.value = client
  void client.connect()
}

async function start(): Promise<void> {
  if (!canStart.value) return
  loading.value = true
  lines.value = []
  try {
    const item = dataOf<NodeSystemLogFollow>(await createNodeSystemLogFollowApi(props.nodeUuid, {
      source: source.value,
      service_id: requiresService.value ? serviceId.value : '',
      contains: contains.value,
      max_seconds: maxSeconds.value,
      idempotency_key: crypto.randomUUID(),
    }))
    if (!item) throw new Error('日志跟随响应无效')
    follow.value = item
    openStream(item)
  } catch (error: unknown) {
    message.showError(null, getApiErrorMessage(error, '日志跟随启动失败'))
  } finally {
    loading.value = false
  }
}

async function stop(): Promise<void> {
  if (!follow.value || !active.value) return
  loading.value = true
  try {
    const item = dataOf<NodeSystemLogFollow>(await stopNodeSystemLogFollowApi(props.nodeUuid, follow.value.follow_id))
    if (item) follow.value = item
  } catch (error: unknown) {
    message.showError(null, getApiErrorMessage(error, '日志跟随停止失败'))
  } finally {
    loading.value = false
  }
}

onBeforeUnmount(closeStream)
</script>

<template>
  <section class="node-system-log-follow">
    <div class="node-system-log-follow__title">实时跟随</div>
    <div class="node-system-log-follow__form">
      <v-select v-model="source" label="来源" :items="[{ title: 'Agent', value: 'agent' }, { title: '系统', value: 'system' }, { title: '内核', value: 'kernel' }, { title: '服务', value: 'service' }]" />
      <v-text-field v-if="requiresService" v-model="serviceId" label="服务标识" maxlength="128" />
      <v-text-field v-model="contains" label="关键字过滤" maxlength="128" />
      <v-select v-model="maxSeconds" label="最长跟随时间" :items="[{ title: '1 分钟', value: 60 }, { title: '5 分钟', value: 300 }, { title: '10 分钟', value: 600 }]" />
    </div>
    <div class="node-system-log-follow__actions">
      <v-btn data-testid="system-log-follow-start" color="primary" :disabled="!canStart" :loading="loading" @click="start">开始跟随</v-btn>
      <v-btn v-if="active" data-testid="system-log-follow-stop" variant="tonal" :loading="loading" @click="stop">停止</v-btn>
      <span v-if="follow" class="node-system-log-follow__status">{{ follow.status }} / {{ streamStatus }}</span>
    </div>
    <v-alert v-if="followErrorMessage" type="error" density="compact" variant="tonal">{{ followErrorMessage }}</v-alert>
    <pre v-if="lines.length" class="node-system-log-follow__output">{{ lines.join('\n') }}</pre>
    <v-alert v-else-if="terminal" type="info" density="compact" variant="tonal">本次实时日志会话已结束。</v-alert>
  </section>
</template>

<style scoped>
.node-system-log-follow { display: grid; gap: 12px; padding-top: 4px; }
.node-system-log-follow__title { font-size: 0.875rem; font-weight: 600; }
.node-system-log-follow__form { display: grid; gap: 8px; }
.node-system-log-follow__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.node-system-log-follow__status { color: rgb(var(--v-theme-on-surface-variant)); font-size: 0.8125rem; }
.node-system-log-follow__output { max-height: 320px; margin: 0; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }
</style>
