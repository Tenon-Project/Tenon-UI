<script setup lang="ts">
import { computed, ref } from 'vue'
import message from '@/scripts/utils/message'
import {
  createNodeNetworkDiagnosticApi,
  getNodeNetworkDiagnosticApi,
  type NodeNetworkDiagnosticRun,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string; online: boolean }>()

const kind = ref<'dns' | 'tcp' | 'tls' | 'http' | 'https' | 'route' | 'mtu' | 'ntp' | 'time'>('dns')
const target = ref('')
const port = ref(443)
const timeoutSeconds = ref(5)
const loading = ref(false)
const run = ref<NodeNetworkDiagnosticRun | null>(null)

const needsPort = computed(() => ['tcp', 'tls', 'http', 'https'].includes(kind.value))
const needsTarget = computed(() => kind.value !== 'time')
const canSubmit = computed(() => props.online && !!props.nodeUuid && (!needsTarget.value || !!target.value.trim()) && (!needsPort.value || port.value > 0))
const statusText = computed(() => {
  if (!run.value) return ''
  const labels: Record<NodeNetworkDiagnosticRun['status'], string> = {
    pending: '等待下发', sent: '已下发', succeeded: '已完成', failed: '失败',
  }
  return labels[run.value.status]
})
const clockOffsetText = computed(() => {
  if (run.value?.kind !== 'time') return ''
  const offset = run.value.result?.clock_offset_ms
  if (typeof offset !== 'number') return ''
  if (offset === 0) return '节点与 Panel 时钟一致'
  return `节点时钟较 Panel ${offset > 0 ? '快' : '慢'} ${Math.abs(offset)}ms`
})
const timeSynchronizationText = computed(() => {
  if (run.value?.kind !== 'time') return ''
  const state = run.value.result?.time_synchronization_state
  if (state === 'synchronized') return '节点时间同步服务正常'
  if (state === 'unsynchronized') return '节点时间同步服务未同步，请检查本机时间服务'
  if (state === 'unknown') return '无法确认节点时间同步状态'
  return ''
})

function isDiagnosticRun(value: unknown): value is NodeNetworkDiagnosticRun {
  return !!value && typeof value === 'object' && 'run_id' in value && 'status' in value
}

function responseData(response: unknown): NodeNetworkDiagnosticRun | null {
  const outer = response as { data?: unknown }
  const data = outer?.data
  const candidate = data && typeof data === 'object' && 'data' in data
    ? (data as { data?: unknown }).data
    : data
  return isDiagnosticRun(candidate) ? candidate : null
}

async function submit() {
  if (!canSubmit.value) return
  loading.value = true
  try {
    const response = await createNodeNetworkDiagnosticApi(props.nodeUuid, {
      kind: kind.value, target: needsTarget.value ? target.value.trim() : '', port: needsPort.value ? port.value : 0,
      timeout_seconds: timeoutSeconds.value, idempotency_key: crypto.randomUUID(),
    })
    run.value = responseData(response)
    message.showSuccess(null, '网络诊断已下发')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '网络诊断提交失败')
  } finally {
    loading.value = false
  }
}

async function refreshResult() {
  if (!props.nodeUuid || !run.value?.run_id) return
  loading.value = true
  try {
    run.value = responseData(await getNodeNetworkDiagnosticApi(props.nodeUuid, run.value.run_id))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取网络诊断结果')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <v-card class="node-network-diagnostics" variant="tonal">
    <v-card-title class="text-subtitle-1">
      <v-icon icon="mdi-lan-check" size="18" color="primary" />
      <span>网络诊断</span>
    </v-card-title>
    <v-card-text class="node-network-diagnostics__body">
      <v-alert density="compact" type="info" variant="tonal">仅允许固定 DNS、TCP、TLS、HTTP/HTTPS HEAD、路由、MTU、NTP 和 Panel 时钟偏差诊断。节点会拒绝元数据地址、回环地址和未授权私网目标。</v-alert>
      <div class="node-network-diagnostics__form">
        <v-select v-model="kind" density="compact" variant="outlined" hide-details="auto" label="探测类型" :items="[{ title: 'DNS 解析', value: 'dns' }, { title: 'TCP 连通性', value: 'tcp' }, { title: 'TLS 握手', value: 'tls' }, { title: 'HTTP HEAD', value: 'http' }, { title: 'HTTPS HEAD', value: 'https' }, { title: '路由摘要', value: 'route' }, { title: '路径 MTU', value: 'mtu' }, { title: 'NTP 时间偏差', value: 'ntp' }, { title: 'Panel 时钟偏差', value: 'time' }]" />
        <v-text-field v-if="needsTarget" v-model="target" density="compact" variant="outlined" hide-details="auto" label="域名或主机" maxlength="253" autocomplete="off" />
        <v-text-field v-if="needsPort" v-model.number="port" density="compact" variant="outlined" hide-details="auto" type="number" label="端口" min="1" max="65535" />
        <v-text-field v-model.number="timeoutSeconds" density="compact" variant="outlined" hide-details="auto" type="number" label="超时（秒）" min="1" max="15" />
      </div>
      <div class="node-network-diagnostics__actions">
        <v-btn v-permission="'node.diagnostics.execute'" data-testid="network-diagnostics-submit" size="small" color="primary" prepend-icon="mdi-play-outline" :disabled="!canSubmit" :loading="loading" @click="submit">开始诊断</v-btn>
        <v-btn v-if="run" size="small" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="refreshResult">刷新结果</v-btn>
      </div>
      <v-alert v-if="run" :type="run.status === 'failed' ? 'error' : run.status === 'succeeded' ? 'success' : 'info'" density="compact" variant="tonal">
        状态：{{ statusText }}<span v-if="run.error_message">；{{ run.error_message }}</span>
      </v-alert>
      <v-alert v-if="clockOffsetText" density="compact" type="info" variant="tonal">{{ clockOffsetText }}</v-alert>
      <v-alert v-if="timeSynchronizationText" density="compact" :type="run?.result?.time_synchronization_state === 'unsynchronized' ? 'warning' : 'info'" variant="tonal">{{ timeSynchronizationText }}</v-alert>
      <dl v-if="run?.result && Object.keys(run.result).length" class="node-network-diagnostics__result">
        <template v-for="(value, key) in run.result" :key="String(key)">
          <dt>{{ key }}</dt><dd>{{ Array.isArray(value) ? value.join(', ') : value }}</dd>
        </template>
      </dl>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-network-diagnostics__body { display: grid; gap: 14px; }
.node-network-diagnostics__form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 12px; align-items: start; }
.node-network-diagnostics__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.node-network-diagnostics__result { display: grid; grid-template-columns: minmax(110px, .35fr) 1fr; gap: 6px 12px; margin: 0; }
.node-network-diagnostics__result dt { color: rgba(var(--v-theme-on-surface), .62); }
.node-network-diagnostics__result dd { margin: 0; overflow-wrap: anywhere; }

@media (max-width: 640px) {
  .node-network-diagnostics__form { grid-template-columns: 1fr; }
}
</style>
