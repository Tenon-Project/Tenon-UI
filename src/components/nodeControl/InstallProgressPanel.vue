<script setup lang="ts">
/**
 * 安装进度面板组件。
 *
 * 用于创建弹窗第 2 步和节点列表恢复入口：接收 nodeUuid + taskId，
 * 订阅 SSE 实时展示阶段进度与步骤日志，失败时可改 SSH 凭证重试并无缝切换任务。
 *
 * 进度可关闭可恢复：关闭弹窗不取消任务，重新打开用同一 taskId 恢复进度。
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import dialogs from '@/scripts/utils/dialogs'
import message from '@/scripts/utils/message'
import {
  cancelNodeInstallApi,
  getNodeInstallTaskApi,
  startNodeInstallApi,
  type NodeInstallAuthMethod,
  type NodeInstallTaskDetail,
  type NodeInstallTaskLog,
} from '@/shared/api/node_install'
import {
  createNodeInstallTaskStreamClient,
  type NodeInstallTaskChangedEvent,
  type NodeInstallTaskStreamClient,
  type NodeInstallTaskStreamStatus,
} from '@/shared/realtime/nodeInstallTaskStream'
import {
  formatInstallLogTime,
  formatInstallStepLabel,
  installStatusColor,
  installStatusIcon,
  isUntrustedHostKeyError,
  normalizeInstallStatus,
} from '@/shared/node/installSteps'

const { t, te } = useI18n()

const props = defineProps<{
  nodeUuid: string
  taskId: string
  nodeName?: string
}>()

const emit = defineEmits<{
  (e: 'success'): void
  (e: 'cancel'): void
  (e: 'status-change', status: string): void
  (e: 'task-change', taskId: string): void
}>()

const loading = ref(false)
const canceling = ref(false)
const retrying = ref(false)
const streamStatus = ref<NodeInstallTaskStreamStatus>('idle')
const currentStatus = ref<string>('pending') // pending/running/waiting_online/success/failed/canceled
const errorMessage = ref('')
const logs = ref<NodeInstallTaskLog[]>([])
const progressCurrent = ref(0)
const progressTotal = ref(0)
const targetHost = ref('')
const targetOs = ref('')
const targetArch = ref('')
const startedAt = ref<string | null>(null)
const finishedAt = ref<string | null>(null)
const createdAt = ref<string | null>(null)
const nowTick = ref(Date.now())
const autoScroll = ref(true)
const logContainerRef = ref<HTMLElement | null>(null)

let streamClient: NodeInstallTaskStreamClient | null = null
let elapsedTimer: ReturnType<typeof setInterval> | null = null

const showRetryForm = ref(false)
const retryHost = ref('')
const retryPort = ref<number | string>(22)
const retryUsername = ref('root')
const retryAuthMethod = ref<NodeInstallAuthMethod>('password')
const retryPassword = ref('')
const retryPrivateKey = ref('')
const retryPassphrase = ref('')
const retryAllowUnknownHost = ref(false)
const retryOtpCode = ref('')

const isRunning = computed(() => ['pending', 'running', 'waiting_online'].includes(currentStatus.value))
const canRetry = computed(() => currentStatus.value === 'failed')

const statusColor = computed(() => installStatusColor(currentStatus.value))

const statusIcon = computed(() => installStatusIcon(currentStatus.value))

const statusText = computed(() => {
  const key = currentStatus.value || 'pending'
  return t(`node.control.install.status.${key}`)
})

const streamStatusMeta = computed(() => {
  switch (streamStatus.value) {
    case 'open':
      return { color: 'success', label: t('node.control.install.stream.open') }
    case 'connecting':
      return { color: 'info', label: t('node.control.install.stream.connecting') }
    case 'reconnecting':
      return { color: 'warning', label: t('node.control.install.stream.reconnecting') }
    case 'failed':
      return { color: 'error', label: t('node.control.install.stream.failed') }
    default:
      return null
  }
})

const progressPercent = computed(() => {
  if (currentStatus.value === 'success') return 100
  if (progressTotal.value > 0) {
    return Math.min(100, Math.max(0, Math.round((progressCurrent.value / progressTotal.value) * 100)))
  }
  return 0
})

const isIndeterminate = computed(() => isRunning.value && progressTotal.value <= 0)

const platformText = computed(() => {
  const parts = [targetOs.value, targetArch.value].filter(Boolean)
  return parts.join(' / ')
})

const latestLog = computed(() => (logs.value.length > 0 ? logs.value[logs.value.length - 1] : null))

const elapsedText = computed(() => {
  const startRaw = startedAt.value || createdAt.value
  if (!startRaw) return ''
  const startMs = Date.parse(startRaw)
  if (!Number.isFinite(startMs)) return ''
  const endMs = finishedAt.value ? Date.parse(finishedAt.value) : nowTick.value
  const diffSec = Math.max(0, Math.floor(((Number.isFinite(endMs) ? endMs : nowTick.value) - startMs) / 1000))
  const mins = Math.floor(diffSec / 60)
  const secs = diffSec % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
})

type StageKey = 'queued' | 'prepare' | 'deploy' | 'waitingOnline' | 'complete'
type StageState = 'done' | 'active' | 'error' | 'canceled' | 'pending'

const STAGE_ORDER: StageKey[] = ['queued', 'prepare', 'deploy', 'waitingOnline', 'complete']

const DEPLOY_STEPS = new Set([
  'prepare_install_dir',
  'download_install_script',
  'chmod_install_script',
  'download_service_template',
  'download_requirements',
  'verify_requirements',
  'download_binary',
  'verify_binary',
  'run_install_script',
  'check_service',
])

const activeStageIndex = computed(() => {
  if (currentStatus.value === 'success') return 4
  if (currentStatus.value === 'waiting_online') return 3

  let highest = 0
  for (const log of logs.value) {
    const step = String(log.step || '')
    if (step === 'complete') highest = Math.max(highest, 4)
    else if (step === 'waiting_online') highest = Math.max(highest, 3)
    else if (step.startsWith('put_text:') || DEPLOY_STEPS.has(step)) highest = Math.max(highest, 2)
    else if (step === 'prepare') highest = Math.max(highest, 1)
    else if (step === 'queued') highest = Math.max(highest, 0)
  }
  if (currentStatus.value === 'running' && highest === 0) return 1
  return highest
})

const stages = computed<Array<{ key: StageKey; label: string; state: StageState }>>(() => {
  const idx = activeStageIndex.value
  const status = currentStatus.value
  return STAGE_ORDER.map((key, index) => {
    let state: StageState = 'pending'
    if (status === 'success') {
      state = 'done'
    } else if (status === 'failed') {
      if (index < idx) state = 'done'
      else if (index === idx) state = 'error'
    } else if (status === 'canceled') {
      if (index < idx) state = 'done'
      else if (index === idx) state = 'canceled'
    } else {
      if (index < idx) state = 'done'
      else if (index === idx) state = 'active'
    }
    return {
      key,
      label: t(`node.control.install.wizard.stages.${key}`),
      state,
    }
  })
})

function formatStepLabel(rawStep?: string): string {
  return formatInstallStepLabel(rawStep, t, te)
}

function formatLogTime(raw?: string): string {
  return formatInstallLogTime(raw)
}

function mapStatus(status: number | string | undefined): string {
  return normalizeInstallStatus(status)
}

function appendLogDedup(entry: NodeInstallTaskLog) {
  const exists = logs.value.some((item) => {
    if (entry.sequence !== undefined && item.sequence !== undefined) {
      return item.sequence === entry.sequence
    }
    return (
      item.step === entry.step
      && item.message === entry.message
      && item.created_at === entry.created_at
    )
  })
  if (!exists) {
    logs.value = [...logs.value, entry]
  }
}

function scrollToBottom() {
  if (!autoScroll.value) return
  nextTick(() => {
    const el = logContainerRef.value
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  })
}

function handleLogScroll() {
  const el = logContainerRef.value
  if (!el) return
  const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
  autoScroll.value = distanceFromBottom <= 24
}

function toggleAutoScroll() {
  autoScroll.value = !autoScroll.value
  if (autoScroll.value) {
    scrollToBottom()
  }
}

async function copyLogs() {
  if (!logs.value.length) return
  const text = logs.value
    .map((log) => {
      const time = formatLogTime(log.created_at)
      const step = log.step || ''
      const msg = log.message || ''
      return [time ? `[${time}]` : '', step ? `[${step}]` : '', msg].filter(Boolean).join(' ')
    })
    .join('\n')
  try {
    await navigator.clipboard.writeText(text)
    message.showSuccess(null, t('node.control.install.wizard.copiedLogs'))
  } catch {
    message.showError(null, t('common.feedback.operationFailed'))
  }
}

function startElapsedTimer() {
  stopElapsedTimer()
  elapsedTimer = setInterval(() => {
    nowTick.value = Date.now()
  }, 1000)
}

function stopElapsedTimer() {
  if (elapsedTimer !== null) {
    clearInterval(elapsedTimer)
    elapsedTimer = null
  }
}

async function loadTaskDetail() {
  if (!props.taskId || !props.nodeUuid) return
  loading.value = true
  try {
    const res = await getNodeInstallTaskApi(props.nodeUuid, props.taskId)
    const detail = res.data as NodeInstallTaskDetail | undefined
    if (detail) {
      currentStatus.value = mapStatus(detail.status)
      errorMessage.value = detail.error_message || ''
      targetHost.value = detail.target_host || ''
      targetOs.value = detail.target_os || ''
      targetArch.value = detail.target_arch || ''
      startedAt.value = detail.started_at || null
      finishedAt.value = detail.finished_at || null
      createdAt.value = detail.created_at || null
      logs.value = detail.logs || []
      if (detail.progress) {
        progressCurrent.value = detail.progress.current || 0
        progressTotal.value = detail.progress.total || 0
      }
      scrollToBottom()
    }
  } catch {
    // 忽略，SSE 会补齐实时状态
  } finally {
    loading.value = false
  }
}

function startStream() {
  if (streamClient) return
  streamClient = createNodeInstallTaskStreamClient({
    onStatus: (s) => {
      streamStatus.value = s
    },
  })
  streamClient.onEvent(handleStreamEvent)
  streamClient.connect().catch(() => {})
}

function handleStreamEvent(event: NodeInstallTaskChangedEvent) {
  if (event.task_id !== props.taskId) return
  if (event.status !== undefined) {
    currentStatus.value = mapStatus(event.status)
  }
  if (event.error_message !== undefined) {
    errorMessage.value = event.error_message || ''
  }
  if (event.target_host) targetHost.value = event.target_host
  if (event.target_os) targetOs.value = event.target_os
  if (event.target_arch) targetArch.value = event.target_arch
  if (event.started_at) startedAt.value = event.started_at
  if (event.finished_at) finishedAt.value = event.finished_at
  if (event.created_at && !createdAt.value) createdAt.value = event.created_at
  if (event.progress) {
    progressCurrent.value = event.progress.current || 0
    progressTotal.value = event.progress.total || 0
  }
  if (event.log) {
    appendLogDedup(event.log as NodeInstallTaskLog)
    scrollToBottom()
  }
  if (!isRunning.value) {
    stopStream()
    stopElapsedTimer()
  }
}

function stopStream() {
  if (streamClient) {
    streamClient.close()
    streamClient = null
  }
}

async function cancelTask() {
  if (!props.taskId || canceling.value) return
  const confirmed = await dialogs.confirm(
    t('node.control.install.messages.cancelConfirmTitle'),
    t('node.control.install.messages.cancelConfirmText'),
    'warning',
  )
  if (!confirmed) return

  canceling.value = true
  try {
    await cancelNodeInstallApi(props.nodeUuid, props.taskId)
    currentStatus.value = 'canceled'
    stopStream()
    stopElapsedTimer()
    message.showSuccess(null, t('node.control.install.messages.cancelSuccess'))
    emit('cancel')
  } catch {
    message.showError(null, t('common.feedback.operationFailed'))
  } finally {
    canceling.value = false
  }
}

function openRetryForm() {
  showRetryForm.value = true
  retryHost.value = targetHost.value || ''
  retryPort.value = 22
  retryUsername.value = 'root'
  retryAuthMethod.value = 'password'
  retryPassword.value = ''
  retryPrivateKey.value = ''
  retryPassphrase.value = ''
  retryAllowUnknownHost.value = isUntrustedHostKeyError(errorMessage.value)
  retryOtpCode.value = ''
}

const canSubmitRetry = computed(() => {
  if (retrying.value) return false
  if (!retryHost.value.trim() || !retryOtpCode.value.trim()) return false
  if (retryAuthMethod.value === 'password' && !retryPassword.value) return false
  if (retryAuthMethod.value === 'private_key' && !retryPrivateKey.value.trim()) return false
  return true
})

async function submitRetry() {
  if (!canSubmitRetry.value) return
  retrying.value = true
  try {
    const res = await startNodeInstallApi(props.nodeUuid, {
      action: 'reinstall',
      code: retryOtpCode.value.trim(),
      allow_unknown_host: retryAllowUnknownHost.value,
      use_saved_credential: false,
      ssh: {
        host: retryHost.value.trim(),
        port: Number(retryPort.value) || 22,
        username: retryUsername.value.trim() || 'root',
        auth_method: retryAuthMethod.value,
        password: retryAuthMethod.value === 'password' ? retryPassword.value : undefined,
        private_key: retryAuthMethod.value === 'private_key' ? retryPrivateKey.value : undefined,
        passphrase: retryAuthMethod.value === 'private_key' && retryPassphrase.value ? retryPassphrase.value : undefined,
      },
    })
    const newTaskId = res.data?.task_id
    showRetryForm.value = false
    message.showSuccess(null, t('node.control.install.wizard.retrySuccess'))
    if (newTaskId) {
      logs.value = []
      currentStatus.value = 'pending'
      errorMessage.value = ''
      progressCurrent.value = 0
      progressTotal.value = 0
      finishedAt.value = null
      emit('task-change', newTaskId)
    }
  } catch {
    message.showError(null, t('common.feedback.operationFailed'))
  } finally {
    retrying.value = false
  }
}

watch(currentStatus, (val) => {
  emit('status-change', val)
  if (['pending', 'running', 'waiting_online'].includes(val)) {
    startElapsedTimer()
  } else {
    stopElapsedTimer()
  }
}, { immediate: true })

watch(
  () => [props.taskId, props.nodeUuid],
  () => {
    stopStream()
    logs.value = []
    errorMessage.value = ''
    progressCurrent.value = 0
    progressTotal.value = 0
    currentStatus.value = 'pending'
    showRetryForm.value = false
    loadTaskDetail().then(() => {
      if (isRunning.value) {
        startStream()
        startElapsedTimer()
      }
    })
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  stopStream()
  stopElapsedTimer()
})
</script>

<template>
  <div class="install-progress">
    <!-- 顶部状态与节点摘要 -->
    <div class="install-progress__hero">
      <div class="install-progress__identity">
        <v-chip
          :color="statusColor"
          size="small"
          variant="tonal"
          class="install-progress__status-chip"
        >
          <v-progress-circular
            v-if="isRunning"
            indeterminate
            size="12"
            width="2"
            class="install-progress__spinner"
          />
          <v-icon
            v-else-if="statusIcon"
            :icon="statusIcon"
            size="14"
            class="mr-1"
          />
          <span>{{ statusText }}</span>
        </v-chip>

        <div class="install-progress__title-group">
          <span v-if="nodeName" class="install-progress__node-name">{{ nodeName }}</span>
          <div v-if="targetHost || platformText" class="install-progress__meta">
            <span v-if="targetHost" class="install-progress__meta-item">
              <v-icon icon="mdi-server-network" size="13" />
              <span class="install-progress__mono">{{ targetHost }}</span>
            </span>
            <span v-if="platformText" class="install-progress__meta-item">
              <v-icon icon="mdi-chip" size="13" />
              <span>{{ platformText }}</span>
            </span>
          </div>
        </div>
      </div>

      <div class="install-progress__hero-actions">
        <div
          v-if="isRunning && streamStatusMeta"
          class="install-progress__stream-indicator"
          :title="streamStatusMeta.label"
        >
          <span
            class="install-progress__stream-dot"
            :class="`install-progress__stream-dot--${streamStatusMeta.color}`"
          />
          <span class="install-progress__stream-text">{{ streamStatusMeta.label }}</span>
        </div>

        <v-btn
          v-if="isRunning"
          size="small"
          variant="tonal"
          color="error"
          rounded="lg"
          prepend-icon="mdi-stop-circle-outline"
          :loading="canceling"
          @click="cancelTask"
        >
          {{ t('node.control.install.actions.cancel') }}
        </v-btn>
      </div>
    </div>

    <!-- 5 阶段里程碑进度条 -->
    <div class="install-progress__stepper" role="list">
      <div
        v-for="(stage, idx) in stages"
        :key="stage.key"
        role="listitem"
        class="install-progress__stage"
        :class="`install-progress__stage--${stage.state}`"
      >
        <div class="install-progress__stage-track">
          <div class="install-progress__stage-node">
            <v-icon v-if="stage.state === 'done'" icon="mdi-check" size="12" />
            <v-icon v-else-if="stage.state === 'error'" icon="mdi-close" size="12" />
            <v-icon v-else-if="stage.state === 'canceled'" icon="mdi-minus" size="12" />
            <v-progress-circular
              v-else-if="stage.state === 'active'"
              indeterminate
              size="11"
              width="2"
            />
            <span v-else class="install-progress__stage-index">{{ idx + 1 }}</span>
          </div>
          <div
            v-if="idx < stages.length - 1"
            class="install-progress__stage-line"
            :class="{ 'install-progress__stage-line--filled': stage.state === 'done' }"
          />
        </div>
        <span class="install-progress__stage-label">{{ stage.label }}</span>
      </div>
    </div>

    <!-- 细粒度进度条与指标 -->
    <div class="install-progress__meter">
      <div class="install-progress__meter-header">
        <span class="install-progress__meter-current">
          <template v-if="latestLog">
            <strong>{{ formatStepLabel(latestLog.step) }}</strong>
            <span v-if="latestLog.message" class="install-progress__meter-sep">·</span>
            <span v-if="latestLog.message" class="install-progress__meter-msg">{{ latestLog.message }}</span>
          </template>
          <template v-else>
            {{ statusText }}
          </template>
        </span>
        <div class="install-progress__meter-stats install-progress__mono">
          <span v-if="elapsedText">{{ t('node.control.install.wizard.elapsed') }} {{ elapsedText }}</span>
          <span v-if="progressTotal > 0">
            {{ t('node.control.install.wizard.progressStep', { current: currentStatus === 'success' ? progressTotal : progressCurrent, total: progressTotal }) }}
          </span>
          <strong v-if="!isIndeterminate">{{ progressPercent }}%</strong>
        </div>
      </div>

      <v-progress-linear
        :indeterminate="isIndeterminate"
        :model-value="progressPercent"
        :color="statusColor"
        height="7"
        rounded
        bg-opacity="0.14"
      />
    </div>

    <!-- 状态提示横幅 -->
    <v-alert
      v-if="currentStatus === 'waiting_online'"
      type="info"
      variant="tonal"
      density="compact"
      rounded="lg"
      icon="mdi-clock-outline"
    >
      {{ t('node.control.install.wizard.waitingOnline') }}
    </v-alert>

    <v-alert
      v-if="currentStatus === 'success'"
      type="success"
      variant="tonal"
      density="compact"
      rounded="lg"
      icon="mdi-check-circle-outline"
    >
      <div class="install-progress__alert-title">
        {{ t('node.control.install.wizard.installSuccessTitle') }}
      </div>
      <div class="install-progress__alert-sub">
        {{ t('node.control.install.wizard.installSuccessHint') }}
      </div>
    </v-alert>

    <v-alert
      v-if="currentStatus === 'canceled'"
      type="warning"
      variant="tonal"
      density="compact"
      rounded="lg"
      icon="mdi-cancel"
    >
      {{ t('node.control.install.wizard.installCanceledTitle') }}
    </v-alert>

    <v-alert
      v-if="errorMessage && currentStatus === 'failed'"
      type="error"
      variant="tonal"
      density="compact"
      rounded="lg"
      icon="mdi-alert-circle-outline"
    >
      {{ errorMessage }}
    </v-alert>

    <!-- 日志终端面板 -->
    <div class="install-progress__terminal">
      <div class="install-progress__terminal-header">
        <div class="install-progress__terminal-title">
          <v-icon icon="mdi-console" size="15" />
          <span>{{ t('node.control.install.tasks.logs') }}</span>
          <span class="install-progress__terminal-count">
            {{ t('node.control.install.wizard.logCount', { count: logs.length }) }}
          </span>
        </div>
        <div class="install-progress__terminal-tools">
          <v-btn
            size="x-small"
            :variant="autoScroll ? 'tonal' : 'text'"
            :color="autoScroll ? 'primary' : undefined"
            prepend-icon="mdi-arrow-collapse-down"
            rounded="md"
            @click="toggleAutoScroll"
          >
            {{ t('node.control.install.wizard.autoScroll') }}
          </v-btn>
          <v-btn
            size="x-small"
            variant="text"
            prepend-icon="mdi-content-copy"
            rounded="md"
            :disabled="logs.length === 0"
            @click="copyLogs"
          >
            {{ t('node.control.install.wizard.copyLogs') }}
          </v-btn>
        </div>
      </div>

      <div
        ref="logContainerRef"
        class="install-progress__log-body"
        @scroll="handleLogScroll"
      >
        <div v-if="loading && logs.length === 0" class="install-progress__log-empty">
          <v-progress-circular indeterminate size="18" width="2" color="primary" />
        </div>
        <div v-else-if="logs.length === 0" class="install-progress__log-empty">
          {{ t('node.control.install.tasks.noLogs') }}
        </div>
        <div
          v-for="(log, i) in logs"
          :key="log.sequence ?? `${log.step || ''}-${i}`"
          class="install-progress__log-line"
          :class="{
            'install-progress__log-line--error': log.level === 'error',
            'install-progress__log-line--warn': log.level === 'warn',
          }"
        >
          <span v-if="log.created_at" class="install-progress__log-time install-progress__mono">
            {{ formatLogTime(log.created_at) }}
          </span>
          <span
            class="install-progress__log-step"
            :title="log.step || ''"
          >
            {{ formatStepLabel(log.step) }}
          </span>
          <span class="install-progress__log-message">{{ log.message || '' }}</span>
        </div>
      </div>
    </div>

    <!-- 失败重试区 -->
    <div v-if="canRetry" class="install-progress__retry-wrap">
      <div v-if="!showRetryForm" class="install-progress__retry-bar">
        <v-btn
          color="primary"
          variant="tonal"
          rounded="lg"
          prepend-icon="mdi-refresh"
          @click="openRetryForm"
        >
          {{ t('node.control.install.wizard.retryWithNewCredential') }}
        </v-btn>
      </div>

      <div v-else class="install-progress__retry-card">
        <div class="install-progress__retry-header">
          <v-icon icon="mdi-key-change" size="16" color="warning" />
          <span>{{ t('node.control.install.wizard.retryWithNewCredential') }}</span>
        </div>

        <v-row dense>
          <v-col cols="12" md="6">
            <v-text-field
              v-model="retryHost"
              density="compact"
              variant="outlined"
              :label="t('node.control.install.form.host')"
              hide-details
            />
          </v-col>
          <v-col cols="6" md="3">
            <v-text-field
              v-model="retryPort"
              density="compact"
              variant="outlined"
              type="number"
              :label="t('node.control.install.form.port')"
              hide-details
            />
          </v-col>
          <v-col cols="6" md="3">
            <v-text-field
              v-model="retryUsername"
              density="compact"
              variant="outlined"
              :label="t('node.control.install.form.username')"
              hide-details
            />
          </v-col>
          <v-col cols="12" md="6">
            <v-select
              v-model="retryAuthMethod"
              density="compact"
              variant="outlined"
              :items="[
                { title: t('node.control.install.authMethods.password'), value: 'password' },
                { title: t('node.control.install.authMethods.privateKey'), value: 'private_key' },
              ]"
              :label="t('node.control.install.form.authMethod')"
              hide-details
            />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field
              v-if="retryAuthMethod === 'password'"
              v-model="retryPassword"
              type="password"
              density="compact"
              variant="outlined"
              :label="t('node.control.install.form.password')"
              hide-details
            />
            <v-textarea
              v-else
              v-model="retryPrivateKey"
              density="compact"
              variant="outlined"
              :label="t('node.control.install.form.privateKey')"
              hide-details
              rows="2"
            />
          </v-col>
          <v-col v-if="retryAuthMethod === 'private_key'" cols="12" md="6">
            <v-text-field
              v-model="retryPassphrase"
              type="password"
              density="compact"
              variant="outlined"
              :label="t('node.control.install.form.passphrase')"
              hide-details
            />
          </v-col>
          <v-col cols="12" :md="retryAuthMethod === 'private_key' ? 6 : 12">
            <v-text-field
              v-model="retryOtpCode"
              density="compact"
              variant="outlined"
              :label="t('common.feedback.verifyCode')"
              hide-details
            />
          </v-col>
          <v-col cols="12">
            <v-switch
              v-model="retryAllowUnknownHost"
              density="compact"
              color="primary"
              hide-details
              :label="t('node.control.install.form.allowUnknownHost')"
            />
          </v-col>
        </v-row>

        <div class="install-progress__retry-actions">
          <v-btn variant="text" rounded="lg" @click="showRetryForm = false">
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="primary"
            variant="flat"
            rounded="lg"
            :disabled="!canSubmitRetry"
            :loading="retrying"
            @click="submitRetry"
          >
            {{ t('common.actions.confirm') }}
          </v-btn>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.install-progress {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.install-progress__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}

.install-progress__hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.install-progress__identity {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1 1 240px;
}

.install-progress__status-chip {
  flex-shrink: 0;
  font-weight: 600;
}

.install-progress__spinner {
  margin-right: 6px;
  flex-shrink: 0;
}

.install-progress__title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.install-progress__node-name {
  font-size: 14.5px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.install-progress__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.install-progress__meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.install-progress__hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.install-progress__stream-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.install-progress__stream-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.install-progress__stream-dot--success {
  background: rgb(var(--v-theme-success));
  box-shadow: 0 0 0 3px rgba(var(--v-theme-success), 0.18);
}

.install-progress__stream-dot--info {
  background: rgb(var(--v-theme-info));
}

.install-progress__stream-dot--warning {
  background: rgb(var(--v-theme-warning));
}

.install-progress__stream-dot--error {
  background: rgb(var(--v-theme-error));
}

/* 阶段里程碑 */
.install-progress__stepper {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-border-color), 0.1);
}

.install-progress__stage {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.install-progress__stage-track {
  display: flex;
  align-items: center;
  gap: 4px;
}

.install-progress__stage-node {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  border: 1.5px solid rgba(var(--v-border-color), 0.28);
  color: rgba(var(--v-theme-on-surface), 0.5);
  background: rgb(var(--v-theme-surface));
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.install-progress__stage--done .install-progress__stage-node {
  border-color: rgb(var(--v-theme-success));
  background: rgba(var(--v-theme-success), 0.14);
  color: rgb(var(--v-theme-success));
}

.install-progress__stage--active .install-progress__stage-node {
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}

.install-progress__stage--error .install-progress__stage-node {
  border-color: rgb(var(--v-theme-error));
  background: rgba(var(--v-theme-error), 0.14);
  color: rgb(var(--v-theme-error));
}

.install-progress__stage--canceled .install-progress__stage-node {
  border-color: rgba(var(--v-theme-on-surface), 0.35);
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.65);
}

.install-progress__stage-line {
  flex: 1;
  height: 2px;
  border-radius: 2px;
  background: rgba(var(--v-border-color), 0.16);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.install-progress__stage-line--filled {
  background: rgba(var(--v-theme-success), 0.65);
}

.install-progress__stage-label {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.54);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.install-progress__stage--done .install-progress__stage-label {
  color: rgba(var(--v-theme-on-surface), 0.8);
}

.install-progress__stage--active .install-progress__stage-label {
  color: rgb(var(--v-theme-primary));
  font-weight: 600;
}

.install-progress__stage--error .install-progress__stage-label {
  color: rgb(var(--v-theme-error));
  font-weight: 600;
}

/* 进度条区域 */
.install-progress__meter {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.install-progress__meter-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.install-progress__meter-current {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.install-progress__meter-sep {
  opacity: 0.45;
}

.install-progress__meter-msg {
  color: rgba(var(--v-theme-on-surface), 0.64);
  overflow: hidden;
  text-overflow: ellipsis;
}

.install-progress__meter-stats {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.66);
}

.install-progress__alert-title {
  font-weight: 600;
  font-size: 13.5px;
}

.install-progress__alert-sub {
  font-size: 12.5px;
  opacity: 0.85;
  margin-top: 2px;
}

/* 日志终端 */
.install-progress__terminal {
  border-radius: 10px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  background: rgba(var(--v-theme-on-surface), 0.035);
  overflow: hidden;
}

.install-progress__terminal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.install-progress__terminal-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.82);
}

.install-progress__terminal-count {
  font-size: 11.5px;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.55);
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.install-progress__terminal-tools {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.install-progress__log-body {
  max-height: 280px;
  min-height: 120px;
  overflow-y: auto;
  padding: 10px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 12.5px;
  line-height: 1.55;
}

.install-progress__log-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 96px;
  color: rgba(var(--v-theme-on-surface), 0.52);
  font-family: inherit;
  font-size: 13px;
}

.install-progress__log-line {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 3px 4px;
  border-radius: 4px;
}

.install-progress__log-line:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.install-progress__log-time {
  flex-shrink: 0;
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.45);
}

.install-progress__log-step {
  flex-shrink: 0;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 4px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  min-width: 84px;
  text-align: center;
}

.install-progress__log-line--error .install-progress__log-step {
  background: rgba(var(--v-theme-error), 0.14);
  color: rgb(var(--v-theme-error));
}

.install-progress__log-line--warn .install-progress__log-step {
  background: rgba(var(--v-theme-warning), 0.14);
  color: rgb(var(--v-theme-warning));
}

.install-progress__log-message {
  color: rgba(var(--v-theme-on-surface), 0.88);
  white-space: pre-wrap;
  word-break: break-word;
  flex: 1;
  min-width: 0;
}

.install-progress__log-line--error .install-progress__log-message {
  color: rgb(var(--v-theme-error));
}

.install-progress__log-line--warn .install-progress__log-message {
  color: rgb(var(--v-theme-warning));
}

/* 重试表单 */
.install-progress__retry-bar {
  display: flex;
  justify-content: flex-end;
}

.install-progress__retry-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: 10px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.install-progress__retry-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.install-progress__retry-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media screen and (max-width: 640px) {
  .install-progress__stepper {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    padding: 10px 8px;
  }

  .install-progress__stage-label {
    font-size: 11px;
  }

  .install-progress__meter-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }

  .install-progress__log-line {
    flex-wrap: wrap;
    gap: 6px;
  }

  .install-progress__log-step {
    min-width: auto;
  }
}
</style>
