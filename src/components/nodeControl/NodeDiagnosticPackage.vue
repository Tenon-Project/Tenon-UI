<script setup lang="ts">
import { computed, ref } from 'vue'
import message from '@/scripts/utils/message'
import {
  createNodeDiagnosticJobApi,
  getNodeDiagnosticDownloadApi,
  getNodeDiagnosticJobApi,
  type NodeDiagnosticJob,
  type NodeDiagnosticTemplate,
} from '@/shared/api/node_manager'
import { getApiErrorMessage } from '@/scripts/utils/apiError'
import { safeHttpUrl } from '@/shared/utils/safeNavigation'

const props = defineProps<{ nodeUuid: string; online: boolean }>()
const template = ref<NodeDiagnosticTemplate>('network')
const job = ref<NodeDiagnosticJob | null>(null)
const loading = ref(false)
const canCollect = computed(() => props.online && !!props.nodeUuid)

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data ? (data as { data?: T }).data || null : data as T || null
}

async function collect() {
  if (!canCollect.value) return
  loading.value = true
  try {
    job.value = dataOf<NodeDiagnosticJob>(await createNodeDiagnosticJobApi(props.nodeUuid, { template: template.value, idempotency_key: crypto.randomUUID() }))
    message.showSuccess(null, '诊断包采集已下发')
  } catch (error: unknown) { message.showError(null, getApiErrorMessage(error, '诊断包采集提交失败')) }
  finally { loading.value = false }
}

async function refresh() {
  if (!job.value || !props.nodeUuid) return
  loading.value = true
  try { job.value = dataOf<NodeDiagnosticJob>(await getNodeDiagnosticJobApi(props.nodeUuid, job.value.job_id)) }
  catch (error: unknown) { message.showError(null, getApiErrorMessage(error, '无法读取诊断状态')) }
  finally { loading.value = false }
}

async function download() {
  if (!job.value || job.value.status !== 'succeeded') return
  try {
    const data = dataOf<{ url: string }>(await getNodeDiagnosticDownloadApi(props.nodeUuid, job.value.job_id))
    const url = safeHttpUrl(data?.url)
    if (!url) {
      message.showError(null, '诊断包下载链接无效')
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  } catch (error: unknown) { message.showError(null, getApiErrorMessage(error, '诊断包下载授权失败')) }
}
</script>

<template>
  <v-card class="node-diagnostic-package" variant="tonal">
    <v-card-title class="text-subtitle-1">
      <v-icon icon="mdi-package-variant-closed" size="18" color="primary" />
      <span>节点诊断包</span>
    </v-card-title>
    <v-card-text class="node-diagnostic-package__body">
      <v-alert density="compact" type="info" variant="tonal">采集器只打包脱敏的系统摘要，不会包含用户文件、挂载数据、密钥或完整环境变量。</v-alert>
      <v-select v-model="template" density="compact" variant="outlined" hide-details="auto" label="诊断模板" :items="[{ title: '网络异常', value: 'network' }, { title: '磁盘告警', value: 'disk' }, { title: '节点离线', value: 'offline' }, { title: '时间同步', value: 'time' }, { title: 'Docker 异常', value: 'docker' }, { title: 'GPU 异常', value: 'gpu' }, { title: '系统更新', value: 'update' }, { title: '服务启动', value: 'service' }, { title: 'Agent 通信', value: 'agent' }]" />
      <div class="node-diagnostic-package__actions">
        <v-btn v-permission="'node.diagnostics.execute'" data-testid="diagnostic-collect" size="small" color="primary" prepend-icon="mdi-archive-arrow-down-outline" :disabled="!canCollect" :loading="loading" @click="collect">采集诊断包</v-btn>
        <v-btn v-if="job" size="small" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">刷新状态</v-btn>
        <v-btn v-if="job?.status === 'succeeded'" v-permission="'node.diagnostics.download'" size="small" variant="tonal" prepend-icon="mdi-download" @click="download">下载诊断包</v-btn>
      </div>
      <v-alert v-if="job" :type="job.status === 'failed' ? 'error' : job.status === 'succeeded' ? 'success' : 'info'" density="compact" variant="tonal">
        状态：{{ job.status }}<span v-if="job.error_message">；{{ job.error_message }}</span>
      </v-alert>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-diagnostic-package__body { display: grid; gap: 12px; }
.node-diagnostic-package__actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
