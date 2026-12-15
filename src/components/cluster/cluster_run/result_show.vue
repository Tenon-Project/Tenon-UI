<template>
  <v-card class="command-result-card" elevation="0">
    <div class="command-result-card__header">
      <div class="command-result-title">
        <v-btn
          icon="mdi-arrow-left"
          variant="text"
          size="small"
          :title="t('common.actions.back')"
          @click="$emit('return')"
        />
        <div>
          <span>{{ t('cluster.execution.fields.resultUuid') }}</span>
          <h2 :title="currUUID">{{ currUUID || t('common.feedback.loading') }}</h2>
        </div>
      </div>
      <div class="command-result-stats">
        <v-chip size="small" color="success" variant="tonal">
          <v-icon start icon="mdi-check" />
          {{ successNodeCount }}
        </v-chip>
        <v-chip size="small" color="error" variant="tonal">
          <v-icon start icon="mdi-close" />
          {{ failedNodeCount }}
        </v-chip>
        <v-chip size="small" color="info" variant="tonal">
          <v-icon start icon="mdi-progress-clock" />
          {{ pendingNodeCount }}
        </v-chip>
        <v-btn
          v-if="canAbort"
          size="small"
          color="error"
          variant="tonal"
          prepend-icon="mdi-stop-circle-outline"
          :loading="abortLoading"
          @click="abortExecution"
        >
          {{ t('cluster.execution.actions.abort') }}
        </v-btn>
        <v-btn
          v-if="failedNodeCount > 0"
          size="small"
          color="warning"
          variant="tonal"
          prepend-icon="mdi-replay"
          :loading="retryLoading"
          @click="retryFailed"
        >
          {{ t('cluster.execution.actions.retryFailed') }}
        </v-btn>
      </div>
    </div>

    <v-card-text class="command-result-card__body">
      <div class="command-result-toolbar">
        <div v-if="progress.phase" class="command-progress">
          <div class="command-progress__meta">
            <v-chip size="small" color="primary" variant="tonal">
              {{ phaseText(progress.phase) }}
            </v-chip>
            <span>
              {{ t('cluster.execution.progress.summary', {
                total: progress.total_nodes || nodes.length,
                succeeded: progress.succeeded || successNodeCount,
                failed: progress.failed || failedNodeCount,
                skipped: progress.skipped || 0,
              }) }}
            </span>
          </div>
          <v-progress-linear
            v-if="progressTotal > 0"
            :model-value="progressPercent"
            color="primary"
            height="6"
            rounded
          />
        </div>
        <v-chip
          v-if="streamFailed"
          size="small"
          color="warning"
          variant="tonal"
        >
          <v-icon start icon="mdi-alert-outline" size="16"/>
          {{ t('cluster.execution.stream.failed') }}
        </v-chip>
        <SelectNodeResult v-model="resultUUID" :nodes="nodes"/>
      </div>

      <div class="command-terminal-panel">
        <div class="command-terminal-panel__bar">
          <div>
            <span></span>
            <span></span>
            <span></span>
          </div>
          <code>{{ selectedNodeName }}</code>
        </div>
        <CommandTerminal
          ref="terminalRef"
          :command="currResultData.lines || []"
          :loading="isLoading"
        />
      </div>

      <div v-if="currResultData.tooBig" class="command-result-download">
        <div>
          <v-icon size="20" color="warning">mdi-alert-circle-outline</v-icon>
          <span>{{ t('cluster.execution.result.tooBig') }}</span>
        </div>
        <v-btn
          color="primary"
          variant="tonal"
          prepend-icon="mdi-download"
          @click="download"
        >
          {{ t('common.actions.download') }}
        </v-btn>
      </div>
    </v-card-text>
  </v-card>

  <GuardConfirmDialog
    v-if="guardPreflight"
    v-model="guardDialogOpen"
    :preflight="guardPreflight"
    :summary="t('cluster.execution.messages.retryGuardSummary')"
    @confirmed="handleGuardConfirmed"
    @cancelled="handleGuardCancelled"
  />
</template>

<script setup lang="ts">
import {computed, onBeforeUnmount, ref, watch} from "vue";
import {
  abortExecutionApi,
  downloadResultApi,
  getNodeResultListByUUIDApi,
  getProgressApi,
  getResultByResultUUIDApi,
  retryFailedApi,
} from "@/shared/api/cluster_run";
import {useRouter} from "vue-router";
import CommandTerminal from "@/components/cluster/cluster_run/CommandTerminal.vue";
import SelectNodeResult from "@/components/cluster/cluster_run/SelectNodeResult.vue";
import confirmDialog from "@/scripts/utils/confirmDialog";
import {useI18n} from "vue-i18n";
import message from "@/scripts/utils/message";
import {createClusterExecutionStreamClient, ClusterExecutionStreamClient} from "@/shared/realtime/clusterExecutionStream";
import type {ClusterExecutionStreamEvent} from "@/shared/realtime/clusterExecutionStream";
import { PollingClient } from '@/shared/polling/PollingClient'
import GuardConfirmDialog from '@/features/guard-cards/surfaces/GuardConfirmDialog.vue'
import type { GuardPreflightResult, GuardReceipt } from '@/shared/api/guard'

/**
 * 路由实例
 * @type {Router}
 */
const router = useRouter()
const {t, te} = useI18n()
/**
 * 组件事件
 * @type {EmitFn<string[]>}
 */
interface ResultNode {
  success: boolean
  resultUuid: string
  nodeName: string
  status_code?: number | null
}
interface ResultData {
  lines?: string[]
  tooBig?: boolean
}
interface ProgressData {
  phase?: string
  total_nodes?: number
  succeeded?: number
  failed?: number
  skipped?: number
  completed_at?: string | null
  abort_reason?: string
}

defineEmits<{
  return: []
}>()
/**
 * 当前指令UUID
 * @type {Ref<any>}
 */
const currUUID = ref<string>('')
/**
 * 当前结果UUID
 * @type {Ref<UnwrapRef<undefined>>}
 */
const resultUUID = ref<string>('')
/**
 * 节点列表
 * @type {Ref<UnwrapRef<*[]>>}
 */
const nodes = ref<ResultNode[]>([])
/**
 * 当前结果参数
 */
const currResultData = ref<ResultData>({})
const progress = ref<ProgressData>({})
const refreshClient = ref<PollingClient | null>(null)
const streamClient = ref<ClusterExecutionStreamClient | null>(null)
const terminalRef = ref<InstanceType<typeof CommandTerminal> | null>(null)
const retryLoading = ref<boolean>(false)
const guardDialogOpen = ref(false)
const guardPreflight = ref<GuardPreflightResult | null>(null)
const abortLoading = ref<boolean>(false)
const streamFailed = ref<boolean>(false)
/**
 * 是否正在加载
 * @type {Ref<UnwrapRef<boolean>>}
 */
const isLoading = ref(false)
const successNodeCount = computed(() => nodes.value.filter(item => item.success).length)
const failedNodeCount = computed(() => nodes.value.filter(item => item.status_code !== null && item.status_code !== undefined && !item.success).length)
const pendingNodeCount = computed(() => nodes.value.filter(item => item.status_code === null || item.status_code === undefined).length)
const progressTotal = computed(() => Number(progress.value.total_nodes || nodes.value.length || 0))
const progressDone = computed(() => Number(progress.value.succeeded || 0) + Number(progress.value.failed || 0) + Number(progress.value.skipped || 0))
const progressPercent = computed(() => progressTotal.value > 0 ? Math.min(100, Math.round((progressDone.value / progressTotal.value) * 100)) : 0)
const selectedNodeName = computed(() => {
  const current = nodes.value.find(item => item.resultUuid === resultUUID.value)
  return current?.nodeName || t('cluster.execution.fields.node')
})
const terminalPhases = new Set(['completed', 'failed', 'aborted', 'partial', 'skipped'])
const canAbort = computed(() => {
  return Boolean(currUUID.value) && (!progress.value.phase || !terminalPhases.has(progress.value.phase))
})

const phaseText = (phase?: string) => {
  if (!phase) return ''
  const key = `cluster.execution.progress.phase.${phase}`
  return te(key) ? t(key) : phase
}

/**
 * 获取集群执行结果列表
 */
const getNodeResultListByUUID = async (signal?: AbortSignal) => {
  const r = await getNodeResultListByUUIDApi(currUUID.value, signal)
  const previous = resultUUID.value
  nodes.value = Array.isArray(r.data) ? r.data : []
  if (previous && nodes.value.some(item => item.resultUuid === previous)) return
  const firstSuccessNode = nodes.value.find(item => item.success)
  resultUUID.value = firstSuccessNode?.resultUuid || previous || ''
}

const getProgress = async (signal?: AbortSignal) => {
  if (!currUUID.value) return
  const r = await getProgressApi(currUUID.value, signal) as { data?: ProgressData }
  progress.value = r.data || {}
  if (progress.value.phase && terminalPhases.has(progress.value.phase)) stopRefresh()
}

const refreshSnapshot = async (signal?: AbortSignal) => {
  await Promise.all([
    getProgress(signal),
    getNodeResultListByUUID(signal),
  ])
}

/**
 * 按照结果UUID获取指令执行结果
 */
const getResultByResultUUID = () => {
  if (!resultUUID.value) return
  isLoading.value = true
  getResultByResultUUIDApi(resultUUID.value)
    .then(r => {
      currResultData.value = r.data
    })
    .finally(() => {
      isLoading.value = false
    })
}

const download = () => {
  confirmDialog(t('cluster.execution.messages.downloadConfirmTitle'), t('cluster.execution.messages.downloadConfirmText'), () => {
    if (!resultUUID.value) return
    downloadResultApi(resultUUID.value)
  }, 'success')

}

const retryFailed = () => {
  if (!currUUID.value) return
  confirmDialog(
    t('cluster.execution.actions.retryFailed'),
    t('cluster.execution.messages.retryFailedConfirm'),
    () => submitRetry(),
    'warning'
  )
}

const submitRetry = async (guardReceipt = '', asyncGuard = false) => {
  if (!currUUID.value) return
  retryLoading.value = true
  try {
    await retryFailedApi(currUUID.value, guardReceipt, asyncGuard)
    message.showSuccess(null, t('cluster.execution.messages.retryFailedSuccess'))
    progress.value = {}
    startStream()
  } catch (err: any) {
    const preflight = guardPreflightFromError(err)
    if (preflight?.outcome === 'approval') {
      retryLoading.value = false
      await submitRetry('', true)
      return
    }
    if (preflight?.outcome === 'confirm') {
      guardPreflight.value = preflight
      guardDialogOpen.value = true
      return
    }
    message.showApiErrorMsg(null, err)
  } finally {
    retryLoading.value = false
  }
}

const guardPreflightFromError = (error: unknown): GuardPreflightResult | null => {
  const response = (error as {
    response?: { status?: number; data?: { code?: string; data?: GuardPreflightResult } }
  })?.response
  if (response?.status !== 428 || response.data?.code !== 'GUARD_REQUIRED') return null
  return response.data.data ?? null
}

const handleGuardConfirmed = (receipt: GuardReceipt) => {
  guardDialogOpen.value = false
  void submitRetry(receipt.token)
}

const handleGuardCancelled = () => {
  guardDialogOpen.value = false
  guardPreflight.value = null
}

const abortExecution = () => {
  if (!currUUID.value) return
  confirmDialog(
    t('cluster.execution.actions.abort'),
    t('cluster.execution.messages.abortConfirm'),
    async () => {
      abortLoading.value = true
      try {
        await abortExecutionApi(currUUID.value, t('cluster.execution.messages.abortReason'))
        message.showSuccess(null, t('cluster.execution.messages.abortSuccess'))
        stopStream()
        stopRefresh()
        progress.value = {
          ...progress.value,
          phase: 'aborted',
          abort_reason: t('cluster.execution.messages.abortReason'),
        }
        void refreshSnapshot().catch((err) => { console.warn('获取执行快照失败:', err) })
      } catch (err: any) {
        message.showApiErrorMsg(null, err)
      } finally {
        abortLoading.value = false
      }
    },
    'warning'
  )
}

const stopRefresh = () => {
  refreshClient.value?.stop()
  refreshClient.value = null
}

const startRefresh = () => {
  stopRefresh()
  const poller = new PollingClient(
    signal => refreshSnapshot(signal),
    {
      interval: 3000,
      backoffMultiplier: 2,
      maxInterval: 30000,
      enabled: () => typeof document === 'undefined' || document.visibilityState === 'visible',
    },
  )
  refreshClient.value = poller
  poller.start()
}

const stopStream = () => {
  if (streamClient.value) {
    streamClient.value.close()
    streamClient.value = null
  }
}

const handleStreamEvent = (event: ClusterExecutionStreamEvent) => {
  if (event.type === 'progress') {
    progress.value = {
      phase: event.phase,
      total_nodes: event.total_nodes,
      succeeded: event.succeeded,
      failed: event.failed,
      skipped: event.skipped,
      completed_at: event.completed_at,
      abort_reason: event.abort_reason,
    }
    if (event.phase && terminalPhases.has(event.phase)) {
      stopStream()
      void getNodeResultListByUUID().catch((err) => { console.warn('获取节点结果失败:', err) })
    }
  } else if (event.type === 'stdout') {
    if (event.result_uuid === resultUUID.value) {
      terminalRef.value?.writeLine(event.line)
    }
  } else if (event.type === 'node_result') {
    void getNodeResultListByUUID().catch((err) => { console.warn('获取节点结果失败:', err) })
  }
}

const startStream = () => {
  stopStream()
  stopRefresh()
  streamFailed.value = false
  if (!currUUID.value) return
  const client = createClusterExecutionStreamClient({
    taskId: currUUID.value,
    onError: (err) => {
      streamFailed.value = true
      startRefresh()
    },
    onStatus: (status) => {
      if (status === 'failed') {
        streamFailed.value = true
        startRefresh()
      }
    },
  })
  client.onEvent(handleStreamEvent)
  streamClient.value = client
  client.connect().catch(() => {
    streamFailed.value = true
    startRefresh()
  })
}

watch(() => router.currentRoute.value.query.uuid, (n) => {
  stopRefresh()
  stopStream()
  currUUID.value = Array.isArray(n) ? (n[0] || '') : (n || '')
  progress.value = {}
  currResultData.value = {}
  resultUUID.value = ''
  if (n) {
    void refreshSnapshot().catch((err) => { console.warn('获取执行快照失败:', err) })
    startStream()
  }
}, {immediate: true})
watch(() => resultUUID.value, () => {
  getResultByResultUUID()
})
onBeforeUnmount(() => {
  stopRefresh()
  stopStream()
})
</script>

<style scoped>
.command-result-card {
  overflow: hidden;
  min-height: 480px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
  box-shadow: var(--sm-shadow);
}

@media (max-width: 1120px) {
  .command-result-card {
    min-height: 0;
  }
}

.command-result-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.command-result-title {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.command-result-title > div {
  min-width: 0;
}

.command-result-title span {
  display: block;
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.2;
}

.command-result-title h2 {
  overflow: hidden;
  max-width: min(56vw, 720px);
  margin: 4px 0 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-result-stats {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}

.command-result-card__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 18px 18px;
}

.command-result-toolbar {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 520px;
}

.command-progress {
  width: 100%;
}

.command-progress__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  color: var(--sm-muted);
  font-size: 12px;
  line-height: 1.4;
}

.command-terminal-panel {
  overflow: hidden;
  min-height: 480px;
  height: clamp(480px, 62vh, 720px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 8px;
  background: #17191c;
}

.command-terminal-panel__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: 38px;
  padding: 0 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: #202329;
}

.command-terminal-panel__bar > div {
  display: flex;
  gap: 7px;
}

.command-terminal-panel__bar span {
  width: 10px;
  height: 10px;
  border-radius: 999px;
}

.command-terminal-panel__bar span:nth-child(1) {
  background: #ff5f56;
}

.command-terminal-panel__bar span:nth-child(2) {
  background: #ffbd2e;
}

.command-terminal-panel__bar span:nth-child(3) {
  background: #27c93f;
}

.command-terminal-panel__bar code {
  overflow: hidden;
  color: rgba(255, 255, 255, 0.7);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-result-download {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-theme-warning), 0.26);
  border-radius: 8px;
  background: rgba(var(--v-theme-warning), 0.09);
}

.command-result-download > div {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.78);
  font-size: 13px;
  line-height: 1.45;
}

@media screen and (max-width: 720px) {
  .command-result-card__header {
    align-items: flex-start;
    flex-direction: column;
  }

  .command-result-title h2 {
    max-width: 76vw;
  }

  .command-result-toolbar {
    max-width: none;
  }

  .command-result-download {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
