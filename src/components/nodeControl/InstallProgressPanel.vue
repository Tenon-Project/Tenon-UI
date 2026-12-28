<script setup lang="ts">
/**
 * 安装进度面板组件。
 *
 * 接收 nodeUuid + taskId，读取任务详情并订阅实时事件，展示阶段进度与步骤日志；
 * 安装或重装任务失败、取消后可更换 SSH 凭证重试，并无缝切换到新任务。
 * 创建节点的安装弹窗、节点状态页与远程安装面板共用它。
 *
 * 进度可关闭可恢复：关闭弹窗不取消任务，重新打开用同一 taskId 恢复进度。
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import dialogs from '@/scripts/utils/dialogs'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import {
  cancelNodeInstallApi,
  getNodeInstallCredentialApi,
  getNodeInstallTaskApi,
  startNodeInstallApi,
  submitNodeInstallSudoPasswordApi,
  type NodeInstallAuthMethod,
  type NodeInstallCredentialSnapshot,
  type NodeInstallTaskDetail,
  type NodeInstallTaskItem,
  type NodeInstallTaskLog,
  type NodeSafeConfigOverrides,
} from '@/shared/api/node_install'
import {
  createNodeInstallTaskStreamClient,
  type NodeInstallTaskChangedEvent,
  type NodeInstallTaskStreamClient,
} from '@/shared/realtime/nodeInstallTaskStream'
import {
  formatInstallLogTime,
  formatInstallStepLabel,
  installStatusColor,
  isUntrustedHostKeyError,
  normalizeInstallStatus,
} from '@/shared/node/installSteps'
import type { NodeInstallStatusKey } from '@/shared/node/installSteps'

const { t, te } = useI18n()

const props = defineProps<{
  nodeUuid: string
  taskId: string
  /** 任务列表里已知的任务快照：详情读回之前先按它呈现，详情读取失败时也以它为准。 */
  initialTask?: NodeInstallTaskItem | null
  /** 可选原批量安装批次 ID：批量钻取重试时沿用原批次 SSE 频道。 */
  batchId?: string
}>()

const emit = defineEmits<{
  (e: 'success'): void
  (e: 'cancel'): void
  (e: 'status-change', status: NodeInstallStatusKey): void
  (e: 'task-change', taskId: string): void
}>()

const loading = ref(false)
const canceling = ref(false)
const retrying = ref(false)
let revision = 0
const currentStatus = ref<NodeInstallStatusKey>('pending')
/** 是否已经拿到任务状态；未拿到前不展示状态相关的操作，也不向父级回报状态。 */
const statusResolved = ref(false)
const detailLoadFailed = ref(false)
const errorMessage = ref('')
const logs = ref<NodeInstallTaskLog[]>([])
const progressCurrent = ref(0)
const progressTotal = ref(0)
const targetHost = ref('')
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
const retryProvisionKey = ref(false)
const retryAllowUnknownHost = ref(false)
/** 节点已保存的 SSH 凭据快照（脱敏，无密码），用于重试弹窗回填主机/端口/用户/认证方式。 */
const savedCredential = ref<NodeInstallCredentialSnapshot>({ exists: false })

const sudoPassword = ref('')
const sudoSubmitting = ref(false)

const isRunning = computed(() => ['pending', 'running', 'waiting_online', 'waiting_sudo_password'].includes(currentStatus.value))
/** 重试沿用原任务的安装动作与安装选项，用户只需要重新提供 SSH 凭证。 */
const retryAction = ref<'install' | 'reinstall' | null>(null)
const retryDocker = ref(false)
const retryAutoElevateRoot = ref(false)
const retrySafeConfig = ref<NodeSafeConfigOverrides | null>(null)
const canRetry = computed<boolean>(() => (
  retryAction.value !== null && ['failed', 'canceled'].includes(currentStatus.value)
))

const statusColor = computed(() => installStatusColor(currentStatus.value))

const statusText = computed(() => {
  const key = currentStatus.value || 'pending'
  return t(`node.control.install.status.${key}`)
})

const progressPercent = computed(() => {
  if (currentStatus.value === 'success') return 100
  if (progressTotal.value > 0) {
    return Math.min(100, Math.max(0, Math.round((progressCurrent.value / progressTotal.value) * 100)))
  }
  return 0
})

const isIndeterminate = computed(() => isRunning.value && progressTotal.value <= 0)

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
    else if (step === 'put_text' || step.startsWith('put_text:') || DEPLOY_STEPS.has(step)) highest = Math.max(highest, 2)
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

function mapStatus(status: number | string | undefined): NodeInstallStatusKey {
  return normalizeInstallStatus(status)
}

/** 只有安装与重装任务可以重试；卸载任务不提供重试。 */
function readRetryAction(action: number | string | undefined): 'install' | 'reinstall' | null {
  const value = Number(action)
  if (value === 1) return 'install'
  if (value === 2) return 'reinstall'
  return null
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

/** 用任务列表快照或任务详情更新状态、重试选项与目标信息。 */
function applyTaskSnapshot(task: NodeInstallTaskItem): void {
  retryAction.value = readRetryAction(task.action)
  retryDocker.value = task.enable_docker === true
  retryAutoElevateRoot.value = task.auto_elevate_root === true
  retrySafeConfig.value = task.safe_config && typeof task.safe_config === 'object'
    ? { ...task.safe_config }
    : null
  currentStatus.value = mapStatus(task.status)
  statusResolved.value = true
  errorMessage.value = task.error_message || ''
  targetHost.value = task.target_host || ''
  startedAt.value = task.started_at || null
  finishedAt.value = task.finished_at || null
  createdAt.value = task.created_at || null
  if (task.progress) {
    progressCurrent.value = task.progress.current || 0
    progressTotal.value = task.progress.total || 0
  }
}

/** 读取任务详情；读不回时保留已知快照并记为失败，由用户决定是否重试。 */
async function loadTaskDetail(): Promise<boolean> {
  if (!props.taskId || !props.nodeUuid) return false
  const request = ++revision
  loading.value = true
  try {
    const res = await getNodeInstallTaskApi(props.nodeUuid, props.taskId)
    const detail = res.data as NodeInstallTaskDetail | undefined
    if (request !== revision) return false
    if (!detail) {
      detailLoadFailed.value = true
      return false
    }
    applyTaskSnapshot(detail)
    logs.value = detail.logs || []
    if (!isRunning.value) stopStream()
    scrollToBottom()
    detailLoadFailed.value = false
    return true
  } catch {
    if (request === revision) detailLoadFailed.value = true
    return false
  } finally {
    if (request === revision) loading.value = false
  }
}

/** 读取节点已保存的 SSH 凭据快照，供重试弹窗回填；读失败不打断重试（回落默认值）。 */
async function loadSavedCredential(): Promise<void> {
  const nodeUuid = props.nodeUuid
  if (!nodeUuid) return
  try {
    const res = await getNodeInstallCredentialApi(nodeUuid)
    const snapshot = (res?.data ?? res) as NodeInstallCredentialSnapshot | undefined
    if (nodeUuid !== props.nodeUuid) return
    savedCredential.value = snapshot && snapshot.exists ? snapshot : { exists: false }
  } catch {
    // 凭据读取失败时保留上次快照/默认值，重试弹窗仍可手动填写。
  }
}

/**
 * 按当前状态恢复面板：先读详情，任务仍在进行才订阅实时事件并开始计时。
 * 状态未知（既没有快照也没读到详情）时什么都不启动，避免凭默认状态误操作。
 */
async function resumeFromCurrentState(): Promise<void> {
  const pending = loadTaskDetail()
  void loadSavedCredential()
  const request = revision
  const loaded = await pending
  if (request !== revision) return
  if (!loaded && !statusResolved.value) return
  if (isRunning.value) {
    startStream()
    startElapsedTimer()
  }
}

function startStream() {
  if (streamClient) return
  const client = createNodeInstallTaskStreamClient({
    nodeUuid: props.nodeUuid,
    onStatus: (s) => {
      if (client === streamClient && isRunning.value && (s === 'open' || s === 'reconnecting' || s === 'failed')) {
        void loadTaskDetail()
      }
    },
  })
  streamClient = client
  client.onEvent(handleStreamEvent)
  streamClient.connect().catch(() => {})
}

function handleStreamEvent(event: NodeInstallTaskChangedEvent) {
  if (event.task_id !== props.taskId || !isRunning.value) return
  ++revision
  loading.value = false
  if (event.status !== undefined) {
    currentStatus.value = mapStatus(event.status)
    statusResolved.value = true
  }
  if (event.error_message !== undefined) {
    errorMessage.value = event.error_message || ''
  }
  if (event.target_host) targetHost.value = event.target_host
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

/** 任务切换时丢弃上一任务的重试表单，凭证不跨任务保留。 */
function resetRetryForm(): void {
  showRetryForm.value = false
  retryAction.value = null
  retryDocker.value = false
  retryAutoElevateRoot.value = false
  retrySafeConfig.value = null
  retryPassword.value = ''
  retryPrivateKey.value = ''
  retryPassphrase.value = ''
}

function openRetryForm() {
  const cred = savedCredential.value
  showRetryForm.value = true
  retryProvisionKey.value = false
  retryHost.value = cred?.host || targetHost.value || ''
  retryPort.value = cred?.port || 22
  retryUsername.value = cred?.username || 'root'
  retryAuthMethod.value = cred?.auth_method === 2 ? 'private_key' : 'password'
  retryPassword.value = ''
  retryPrivateKey.value = ''
  retryPassphrase.value = ''
  retryAllowUnknownHost.value = isUntrustedHostKeyError(errorMessage.value)
}

const canSubmitRetry = computed(() => {
  if (retrying.value) return false
  if (!retryHost.value.trim()) return false
  if (retryAuthMethod.value === 'password' && !retryPassword.value) return false
  if (retryAuthMethod.value === 'private_key' && !retryPrivateKey.value.trim()) return false
  return true
})

async function submitRetry() {
  if (retrying.value || !canSubmitRetry.value) return
  retrying.value = true
  try {
    const code = await collectOperationTwoFactorCode()
    if (code === null) return
    const res = await startNodeInstallApi(props.nodeUuid, {
      action: retryAction.value ?? 'install',
      enable_docker: retryDocker.value,
      ...(props.batchId ? { batch_id: props.batchId } : {}),
      ...(retrySafeConfig.value && Object.keys(retrySafeConfig.value).length ? { safe_config: { ...retrySafeConfig.value } } : {}),
      ...(retryAuthMethod.value === 'password' && retryProvisionKey.value ? { provision_ssh_key: true } : {}),
      auto_elevate_root: retryAutoElevateRoot.value,
      code,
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
    retryPassword.value = ''
    retryPrivateKey.value = ''
    retryPassphrase.value = ''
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
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    retrying.value = false
  }
}

/** 提交 sudo 密码：worker 释放 SSH 后等待，提交后重新入队续装，状态由实时流回切为运行中。 */
async function submitSudoPassword() {
  if (sudoSubmitting.value || !props.taskId) return
  const password = sudoPassword.value
  if (!password) return
  sudoSubmitting.value = true
  try {
    const code = await collectOperationTwoFactorCode()
    if (code === null) return
    await submitNodeInstallSudoPasswordApi(props.nodeUuid, props.taskId, {
      password,
      code,
    })
    sudoPassword.value = ''
    message.showSuccess(null, t('node.control.install.wizard.sudoPasswordSubmitted'))
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    sudoSubmitting.value = false
  }
}

watch([currentStatus, statusResolved], ([status, resolved]) => {
  if (resolved) emit('status-change', status)
  if (resolved && isRunning.value) {
    startElapsedTimer()
  } else {
    stopElapsedTimer()
  }
}, { immediate: true })

watch(
  () => [props.taskId, props.nodeUuid] as const,
  () => {
    stopStream()
    stopElapsedTimer()
    resetRetryForm()
    logs.value = []
    errorMessage.value = ''
    progressCurrent.value = 0
    progressTotal.value = 0
    currentStatus.value = 'pending'
    statusResolved.value = false
    detailLoadFailed.value = false
    savedCredential.value = { exists: false }
    sudoPassword.value = ''
    if (props.initialTask) applyTaskSnapshot(props.initialTask)
    void resumeFromCurrentState()
  },
  { immediate: true },
)

/** 状态页切到别的功能域时挂起：停掉实时订阅与计时，切回来后由 reload 恢复。 */
function suspend(): void {
  stopStream()
  stopElapsedTimer()
}

defineExpose({ reload: resumeFromCurrentState, suspend })

onBeforeUnmount(() => {
  ++revision
  stopStream()
  stopElapsedTimer()
})
</script>

<template>
  <div class="install-progress">
    <!-- 顶部操作区：仅运行中显示取消入口（节点名/主机在节点控制页已有，不在此重复） -->
    <div v-if="isRunning && statusResolved" class="install-progress__hero">
      <div class="install-progress__hero-actions">
        <v-btn
          size="small"
          variant="text"
          color="error"
          icon="mdi-stop-circle-outline"
          :aria-label="t('node.control.install.actions.cancel')"
          :title="t('node.control.install.actions.cancel')"
          :loading="canceling"
          @click="cancelTask"
        />
      </div>
    </div>

    <!-- 5 阶段里程碑进度条：状态还没读回来时不摆出来，免得看着像在排队 -->
    <div v-if="statusResolved" class="install-progress__stepper" role="list">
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
              size="14"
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
    <div v-if="statusResolved" class="install-progress__meter">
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
      v-if="statusResolved && currentStatus === 'waiting_online'"
      type="info"
      variant="tonal"
      density="compact"
      rounded="lg"
      icon="mdi-clock-outline"
    >
      {{ t('node.control.install.wizard.waitingOnline') }}
    </v-alert>

    <v-alert
      v-if="statusResolved && currentStatus === 'success'"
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
      v-if="statusResolved && currentStatus === 'canceled'"
      type="warning"
      variant="tonal"
      density="compact"
      rounded="lg"
      icon="mdi-cancel"
    >
      {{ t('node.control.install.wizard.installCanceledTitle') }}
    </v-alert>

    <v-alert
      v-if="statusResolved && errorMessage && currentStatus === 'failed'"
      type="error"
      variant="tonal"
      density="compact"
      rounded="lg"
      icon="mdi-alert-circle-outline"
    >
      {{ errorMessage }}
    </v-alert>

    <!-- sudo 密码接管区：worker 已释放连接等待，用户输入后重新入队续装 -->
    <div
      v-if="statusResolved && currentStatus === 'waiting_sudo_password'"
      class="install-progress__sudo-card"
      data-testid="install-sudo-prompt"
    >
      <div class="install-progress__sudo-header">
        <v-icon icon="mdi-key-variant" size="16" color="warning" />
        <span>{{ t('node.control.install.wizard.sudoPromptTitle') }}</span>
      </div>
      <div class="install-progress__sudo-hint">
        {{ t('node.control.install.wizard.sudoPromptHint') }}
      </div>
      <v-text-field
        v-model="sudoPassword"
        type="password"
        density="compact"
        variant="outlined"
        :label="t('node.control.install.wizard.sudoPasswordLabel')"
        hide-details
        data-testid="install-sudo-password"
      />
      <div class="install-progress__sudo-actions">
        <v-btn
          color="primary"
          variant="flat"
          rounded="lg"
          :disabled="!sudoPassword"
          :loading="sudoSubmitting"
          @click="submitSudoPassword"
        >
          {{ t('node.control.install.wizard.sudoPasswordContinue') }}
        </v-btn>
      </div>
    </div>

    <!-- 日志终端面板 -->
    <div class="install-progress__terminal">
      <div class="install-progress__terminal-header">
        <div class="install-progress__terminal-title">
          <v-icon icon="mdi-console" size="15" />
          <span>{{ t('node.control.install.tasks.logs') }}</span>
        </div>
        <div class="install-progress__terminal-tools">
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
        <div v-if="detailLoadFailed" class="install-progress__log-empty" data-testid="install-detail-failed">
          {{ t('node.control.install.messages.loadFailed') }}
          <v-btn variant="text" size="small" @click="resumeFromCurrentState">
            {{ t('node.control.install.actions.refresh') }}
          </v-btn>
        </div>
        <div v-else-if="loading && logs.length === 0" class="install-progress__log-empty">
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
          <v-col cols="12">
            <v-switch v-if="retryAuthMethod === 'password'" v-model="retryProvisionKey" density="compact"
              color="primary" hide-details :label="t('node.control.install.form.provisionSshKey')" />
            <v-switch
              v-model="retryAllowUnknownHost"
              density="compact"
              color="primary"
              hide-details
              :label="t('node.control.install.form.allowUnknownHost')"
            />
            <v-switch
              v-model="retryAutoElevateRoot"
              density="compact"
              color="primary"
              hide-details
              :label="t('node.control.install.form.autoElevateRoot')"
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
  justify-content: flex-end;
  gap: 12px;
}

.install-progress__hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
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

/* 激活阶段：只保留 spinner 自身的环，外圈不再画框，避免双圈 */
.install-progress__stage--active .install-progress__stage-node {
  border-color: transparent;
  background: transparent;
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

/* sudo 密码接管区 */
.install-progress__sudo-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 10px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  background: rgba(var(--v-theme-warning), 0.06);
}

.install-progress__sudo-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.install-progress__sudo-hint {
  font-size: 12.5px;
  line-height: 1.55;
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.install-progress__sudo-actions {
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

}
</style>
