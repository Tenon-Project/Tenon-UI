<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import message from '@/scripts/utils/message'
import { createNodeSystemLogQueryApi, downloadNodeSystemLogApi, getNodeSystemLogQueryApi, type NodeSystemLogQuery, type NodeSystemLogSource } from '@/shared/api/node_manager'
import NodeSystemLogFollow from './NodeSystemLogFollow.vue'

const props = defineProps<{ nodeUuid: string; online: boolean }>()
const source = ref<NodeSystemLogSource>('agent')
const contains = ref('')
const serviceId = ref('')
const severity = ref<'' | 'debug' | 'info' | 'warning' | 'error' | 'critical'>('')
const query = ref<NodeSystemLogQuery | null>(null)
const loading = shallowRef(false)
const downloading = shallowRef(false)
const requiresService = computed(() => source.value === 'service')
const canSubmit = computed(() => props.online && !!props.nodeUuid && (!requiresService.value || /^[A-Za-z0-9_.@-]{1,128}$/.test(serviceId.value)))

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data ? (data as { data?: T }).data || null : data as T || null
}
async function submit() {
  if (!canSubmit.value) return
  loading.value = true
  try {
    query.value = dataOf<NodeSystemLogQuery>(await createNodeSystemLogQueryApi(props.nodeUuid, { source: source.value, since_minutes: 60, limit: 200, service_id: serviceId.value, contains: contains.value, severity: severity.value, idempotency_key: crypto.randomUUID() }))
  } catch (error: any) { message.showError(null, error?.response?.data?.message || '日志查询提交失败') }
  finally { loading.value = false }
}
async function refresh() {
  if (!query.value) return
  loading.value = true
  try { query.value = dataOf<NodeSystemLogQuery>(await getNodeSystemLogQueryApi(props.nodeUuid, query.value.export_id)) }
  catch (error: any) { message.showError(null, error?.response?.data?.message || '无法读取日志查询结果') }
  finally { loading.value = false }
}
async function download() {
  if (!query.value || query.value.status !== 'succeeded') return
  downloading.value = true
  try {
    const response = await downloadNodeSystemLogApi(props.nodeUuid, query.value.export_id)
    const blob = response instanceof Blob ? response : (response as { data?: Blob }).data
    if (!(blob instanceof Blob)) throw new Error('日志导出响应无效')
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `node-system-log-${query.value.export_id}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  } catch (error: any) { message.showError(null, error?.response?.data?.message || '日志导出失败') }
  finally { downloading.value = false }
}
</script>

<template>
  <v-card class="node-system-logs" variant="tonal">
    <v-card-title class="text-subtitle-1">
      <v-icon icon="mdi-text-box-search-outline" size="18" color="primary" />
      <span>系统日志</span>
    </v-card-title>
    <v-card-text class="node-system-logs__body">
      <v-alert density="compact" type="info" variant="tonal">日志来源和时间范围由受限参数生成，返回内容会脱敏并限制大小。</v-alert>
      <div class="node-system-logs__form">
        <v-select v-model="source" density="compact" variant="outlined" hide-details="auto" label="来源" :items="[{ title: 'Agent', value: 'agent' }, { title: '系统', value: 'system' }, { title: '内核', value: 'kernel' }, { title: '服务', value: 'service' }]" />
        <v-text-field v-if="requiresService" v-model="serviceId" density="compact" variant="outlined" hide-details="auto" label="服务标识" maxlength="128" />
        <v-select v-model="severity" density="compact" variant="outlined" hide-details="auto" label="最低日志级别" :items="[{ title: '全部级别', value: '' }, { title: '调试及以上', value: 'debug' }, { title: '信息及以上', value: 'info' }, { title: '警告及以上', value: 'warning' }, { title: '错误及以上', value: 'error' }, { title: '严重及以上', value: 'critical' }]" />
        <v-text-field v-model="contains" density="compact" variant="outlined" hide-details="auto" label="关键字过滤" maxlength="128" />
      </div>
      <div class="node-system-logs__actions"><v-btn data-testid="system-log-query" size="small" color="primary" prepend-icon="mdi-magnify" :disabled="!canSubmit" :loading="loading" @click="submit">查询日志</v-btn><v-btn v-if="query" size="small" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">刷新结果</v-btn><v-btn v-if="query?.status === 'succeeded'" v-permission="'node.logs.export'" data-testid="system-log-download" size="small" variant="tonal" prepend-icon="mdi-download" :loading="downloading" @click="download">导出</v-btn></div>
      <v-alert v-if="query?.error_message" type="error" density="compact" variant="tonal">{{ query.error_message }}</v-alert>
      <pre v-if="query?.result?.entries?.length" class="node-system-logs__output">{{ query.result.entries.join('\n') }}</pre>
      <NodeSystemLogFollow :node-uuid="nodeUuid" :online="online" />
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-system-logs__body { display: grid; gap: 14px; }
.node-system-logs__form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; align-items: start; }
.node-system-logs__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.node-system-logs__output { max-height: 320px; margin: 0; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }

@media (max-width: 640px) {
  .node-system-logs__form { grid-template-columns: 1fr; }
}
</style>
