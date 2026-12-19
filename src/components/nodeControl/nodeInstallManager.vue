<script setup lang="ts">
import InstallProgressPanel from '@/components/nodeControl/InstallProgressPanel.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import dialogs from '@/scripts/utils/dialogs'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import { isSameUuid } from '@/shared/utils/uuid'
import {
  cancelNodeInstallApi,
  deleteNodeInstallCredentialApi,
  getNodeInstallCredentialApi,
  getNodeInstallTaskApi,
  listNodeInstallTasksApi,
  startNodeInstallApi,
  type NodeInstallAction,
  type NodeInstallAuthMethod,
  type NodeInstallCredentialSnapshot,
  type NodeInstallStartPayload,
  type NodeInstallTaskDetail,
  type NodeInstallTaskItem,
  type NodeInstallTaskLog,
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
  installStatusIcon,
} from '@/shared/node/installSteps'

const { t, te } = useI18n()

type InstallFormState = {
  action: NodeInstallAction
  useSavedCredential: boolean
  allowUnknownHost: boolean
  provisionSshKey: boolean
  autoElevateRoot: boolean
  ssh: {
    host: string
    port: number | string
    username: string
    auth_method: NodeInstallAuthMethod
    password: string
    private_key: string
    passphrase: string
  }
}

const props = defineProps<{
  nodeUuid: string
}>()

const loading = ref(false)
const starting = ref(false)
const deletingCredential = ref(false)
const cancelingTaskId = ref('')
const taskLoading = ref(false)
const taskDetailLoading = ref(false)
const savedCredential = ref<NodeInstallCredentialSnapshot>({ exists: false })
const progressId = ref('')
const tasks = ref<NodeInstallTaskItem[]>([])
const selectedTaskId = ref('')
const selectedTask = ref<NodeInstallTaskDetail | null>(null)
const privateKeyFileInput = ref<HTMLInputElement | null>(null)
let streamClient: NodeInstallTaskStreamClient | null = null
let listRevision = 0
let detailRevision = 0
let eventRevision = 0
const logList = ref<HTMLElement | null>(null)

const streamFailed = ref(false)

const form = reactive<InstallFormState>({
  action: 'install',
  useSavedCredential: false,
  allowUnknownHost: false,
  provisionSshKey: false,
  autoElevateRoot: true,
  ssh: {
    host: '',
    port: 22,
    username: 'root',
    auth_method: 'password',
    password: '',
    private_key: '',
    passphrase: '',
  },
})

const generalErrors = ref<string[]>([])
const hostErrors = ref<string[]>([])
const portErrors = ref<string[]>([])
const usernameErrors = ref<string[]>([])
const authMethodErrors = ref<string[]>([])
const passwordErrors = ref<string[]>([])
const privateKeyErrors = ref<string[]>([])

const hasSavedCredential = computed(() => Boolean(savedCredential.value?.exists))
const selectedTaskLogs = computed(() => selectedTask.value?.logs ?? [])
watch(selectedTaskLogs, async () => {
  const el = logList.value
  if (el && el.scrollHeight - el.scrollTop - el.clientHeight > 32) return
  await nextTick()
  if (logList.value) logList.value.scrollTop = logList.value.scrollHeight
})
const activeTask = computed(() => tasks.value.find((task) => isRunningStatus(task.status)) ?? null)
const liveLogs = computed(() => {
  const task = activeTask.value
  if (!task) return []
  if (task.task_id === selectedTaskId.value && selectedTaskLogs.value.length) return selectedTaskLogs.value.slice(-5)
  return task.log ? [task.log] : []
})
const latestInstallTask = computed<NodeInstallTaskItem | null>(() => (
  tasks.value.find((task) => task.task_id && Number(task.action) !== 3) ?? null
))

const actionOptions = computed(() => [
  { title: t('node.control.install.actions.install'), value: 'install' },
  { title: t('node.control.install.actions.reinstall'), value: 'reinstall' },
  { title: t('node.control.install.actions.uninstall'), value: 'uninstall' },
])

const authMethodOptions = computed(() => [
  { title: t('node.control.install.authMethods.password'), value: 'password' },
  { title: t('node.control.install.authMethods.privateKey'), value: 'private_key' },
])

function clearValidationErrors() {
  generalErrors.value = []
  hostErrors.value = []
  portErrors.value = []
  usernameErrors.value = []
  authMethodErrors.value = []
  passwordErrors.value = []
  privateKeyErrors.value = []
}

function formatDateTime(value: string | null | undefined): string {
  return displayBrowserDateTime(value, value || '--')
}

function formatAction(action: number | string | undefined): string {
  switch (Number(action)) {
    case 1:
      return t('node.control.install.actions.install')
    case 2:
      return t('node.control.install.actions.reinstall')
    case 3:
      return t('node.control.install.actions.uninstall')
    default:
      return '--'
  }
}

function formatStatus(status: number | string | undefined): string {
  switch (Number(status)) {
    case 1:
      return t('node.control.install.status.pending')
    case 2:
      return t('node.control.install.status.running')
    case 3:
      return t('node.control.install.status.success')
    case 4:
      return t('node.control.install.status.failed')
    case 5:
      return t('node.control.install.status.canceled')
    case 6:
      return t('node.control.install.status.waiting_online')
    case 7:
      return t('node.control.install.status.waiting_sudo_password')
    default:
      return '--'
  }
}

function isRunningStatus(status: number | string | undefined): boolean {
  return [1, 2, 6, 7].includes(Number(status ?? 0))
}

function taskStatusColor(status: number | string | undefined): string {
  return installStatusColor(status)
}

function taskStatusIcon(status: number | string | undefined): string {
  return installStatusIcon(status)
}

function formatStepLabel(step: string | undefined): string {
  return formatInstallStepLabel(step, t, te)
}

function formatLogTime(raw: string | null | undefined): string {
  return formatInstallLogTime(raw)
}

async function copySelectedTaskLogs() {
  if (!selectedTaskLogs.value.length) return
  const text = selectedTaskLogs.value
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

function formatAuthMethod(method: number | string | undefined): string {
  switch (Number(method)) {
    case 1:
      return t('node.control.install.authMethods.password')
    case 2:
      return t('node.control.install.authMethods.privateKey')
    default:
      return '--'
  }
}

function setSelectedTask(nextTask: NodeInstallTaskDetail | null) {
  selectedTask.value = nextTask
  selectedTaskId.value = nextTask?.task_id ?? ''
}

function normalizeTaskItem(task: NodeInstallTaskItem | NodeInstallTaskChangedEvent): NodeInstallTaskItem {
  return {
    ...task,
    task_id: String(task.task_id || ''),
    node_uuid: String(task.node_uuid || props.nodeUuid),
  }
}

function mergeTaskSnapshot(snapshot: NodeInstallTaskItem | NodeInstallTaskChangedEvent) {
  if (!isSameUuid(snapshot.node_uuid, props.nodeUuid)) return
  const next = normalizeTaskItem(snapshot)
  if (!next.task_id) return
  const index = tasks.value.findIndex((item) => item.task_id === next.task_id)
  const previous = tasks.value[index]
  if (previous?.finished_at && isRunningStatus(next.status)) return
  if (previous?.log && !next.log) next.log = previous.log
  eventRevision++
  if (index === -1) {
    tasks.value = [next, ...tasks.value]
  } else {
    tasks.value[index] = {
      ...tasks.value[index],
      ...next,
    }
  }

  if (!selectedTaskId.value || selectedTaskId.value === next.task_id) {
    const selected = selectedTask.value && selectedTask.value.task_id === next.task_id
      ? { ...selectedTask.value, ...next }
      : { ...next }
    if (snapshot.log) {
      const logs = [...(selectedTask.value?.logs ?? [])]
      const entry = snapshot.log as NodeInstallTaskLog
      if (entry.sequence == null || !logs.some(item => item.sequence === entry.sequence)) logs.push(entry)
      ;(selected as NodeInstallTaskDetail).logs = logs
    }
    selectedTask.value = selected as NodeInstallTaskDetail
    selectedTaskId.value = next.task_id
  }
}

function extractResponseData<T>(response: any): T {
  return (response?.data ?? response) as T
}

function openPrivateKeyFilePicker() {
  privateKeyFileInput.value?.click()
}

async function importPrivateKeyFile(event: Event) {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (!file) return

  try {
    // 仅在浏览器本地读取文件内容，不把私钥文件上传到后端。
    form.ssh.private_key = await file.text()
    privateKeyErrors.value = []
    message.showSuccess(null, t('node.control.install.messages.privateKeyLoaded', { name: file.name }))
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    if (input) input.value = ''
  }
}

function validateForm(): boolean {
  clearValidationErrors()

  if (form.useSavedCredential && !hasSavedCredential.value) {
    generalErrors.value = [t('node.control.install.validation.savedCredentialMissing')]
    return false
  }

  if (form.useSavedCredential) return true

  if (!String(form.ssh.host || '').trim()) {
    hostErrors.value = [t('node.control.install.validation.hostRequired')]
  }

  const port = Number(form.ssh.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    portErrors.value = [t('node.control.install.validation.portInvalid')]
  }

  if (!String(form.ssh.username || '').trim()) {
    usernameErrors.value = [t('node.control.install.validation.usernameRequired')]
  }

  if (!form.ssh.auth_method) {
    authMethodErrors.value = [t('node.control.install.validation.authMethodRequired')]
  } else if (form.ssh.auth_method === 'password' && !String(form.ssh.password || '')) {
    passwordErrors.value = [t('node.control.install.validation.passwordRequired')]
  } else if (form.ssh.auth_method === 'private_key' && !String(form.ssh.private_key || '').trim()) {
    privateKeyErrors.value = [t('node.control.install.validation.privateKeyRequired')]
  }

  return !hostErrors.value.length
    && !portErrors.value.length
    && !usernameErrors.value.length
    && !authMethodErrors.value.length
    && !passwordErrors.value.length
    && !privateKeyErrors.value.length
}

async function loadCredential() {
  try {
    const response = await getNodeInstallCredentialApi(props.nodeUuid)
    savedCredential.value = extractResponseData<NodeInstallCredentialSnapshot>(response)
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  }
}

async function loadTasks(selectFirst = true) {
  const request = ++listRevision
  const before = eventRevision
  taskLoading.value = true
  try {
    const response = await listNodeInstallTasksApi(props.nodeUuid, { page: 1, pageSize: 20 })
    const data = extractResponseData<{ list?: NodeInstallTaskItem[] }>(response)
    const nextTasks = Array.isArray(data?.list) ? data.list.map((task) => normalizeTaskItem(task)) : []
    if (request !== listRevision || before !== eventRevision) return
    tasks.value = nextTasks
    if ((selectFirst || !selectedTaskId.value) && nextTasks.length > 0) {
      await loadTaskDetail(String(nextTasks[0].task_id || ''))
    } else if (nextTasks.length === 0) {
      setSelectedTask(null)
    }
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    if (request === listRevision) taskLoading.value = false
  }
}

async function loadTaskDetail(taskId: string) {
  if (!taskId) {
    setSelectedTask(null)
    return
  }
  const request = ++detailRevision
  const before = eventRevision
  taskDetailLoading.value = true
  try {
    const response = await getNodeInstallTaskApi(props.nodeUuid, taskId)
    const data = extractResponseData<NodeInstallTaskDetail>(response)
    if (request !== detailRevision) return
    if (before !== eventRevision && selectedTask.value?.task_id === taskId) {
      const logs = [...(data.logs ?? [])]
      for (const item of selectedTask.value.logs ?? []) {
        if (!logs.some(entry => entry.sequence === item.sequence)) logs.push(item)
      }
      setSelectedTask({ ...data, ...selectedTask.value, logs })
      return
    }
    if (Array.isArray(data.logs)) {
      data.logs = data.logs.map((item) => ({ ...item }))
    }
    setSelectedTask(data)
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    if (request === detailRevision) taskDetailLoading.value = false
  }
}

/** 重新拉取凭证、任务列表与选中任务的详情。 */
async function reloadTaskData(): Promise<void> {
  await Promise.all([
    loadCredential(),
    loadTasks(false),
  ])
  if (selectedTaskId.value) {
    await loadTaskDetail(selectedTaskId.value)
  }
}

async function refreshAll() {
  loading.value = true
  try {
    await reloadTaskData()
    message.showSuccess(null, t('node.control.install.messages.refreshed'))
  } finally {
    loading.value = false
  }
}

async function ensureStreamClient() {
  if (streamClient) {
    streamClient.close()
  }
  streamClient = createNodeInstallTaskStreamClient({
    nodeUuid: props.nodeUuid,
    onStatus: (status) => {
      streamFailed.value = status === 'failed'
      if (status === 'open') void reloadTaskData()
    },
    onError: (error) => {
      showRequestError(message, null, error, t('common.feedback.operationFailed'))
    },
  })
  streamClient.onEvent((event) => {
    mergeTaskSnapshot(event)
    if (event.finished_at && event.log && event.node_uuid && isSameUuid(event.node_uuid, props.nodeUuid)) {
      void loadCredential()
      if (event.task_id === selectedTaskId.value) void loadTaskDetail(event.task_id)
    }
  })
  await streamClient.connect()
}

async function initialize() {
  await Promise.all([
    loadCredential(),
    loadTasks(true),
  ])
  await ensureStreamClient()
}

async function startInstall() {
  if (!validateForm()) {
    message.showError(null, t('node.control.install.validation.failed'))
    return
  }

  const confirmed = await dialogs.confirm(
    t('node.control.install.messages.startConfirmTitle'),
    t('node.control.install.messages.startConfirmText'),
    'warning',
  )
  if (!confirmed) return

  const code = await collectOperationTwoFactorCode()
  if (code === null) return

  starting.value = true
  try {
    const payload: NodeInstallStartPayload = {
      action: form.action,
      code,
      allow_unknown_host: form.allowUnknownHost,
      ...(form.provisionSshKey && (form.action !== 'uninstall' && (form.useSavedCredential ? savedCredential.value?.auth_method === 1 : form.ssh.auth_method === 'password')) ? { provision_ssh_key: true } : {}),
      auto_elevate_root: form.autoElevateRoot,
      use_saved_credential: form.useSavedCredential,
    }
    if (!form.useSavedCredential) {
      payload.ssh = {
        host: String(form.ssh.host || '').trim(),
        port: Number(form.ssh.port),
        username: String(form.ssh.username || '').trim(),
        auth_method: form.ssh.auth_method,
        password: form.ssh.password,
        private_key: form.ssh.private_key,
        passphrase: form.ssh.passphrase,
      }
    }
    const response = await startNodeInstallApi(props.nodeUuid, payload)
    const data = extractResponseData<{ task_id?: string }>(response)
    message.showSuccess(null, t('node.control.install.messages.startSuccess'))
    await Promise.all([
      loadCredential(),
      loadTasks(false),
    ])
    form.provisionSshKey = false
    if (data?.task_id) {
      await loadTaskDetail(String(data.task_id))
    }
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    starting.value = false
  }
}

async function cancelTask(task: NodeInstallTaskItem) {
  if (!task.task_id) return
  const confirmed = await dialogs.confirm(
    t('node.control.install.messages.cancelConfirmTitle'),
    t('node.control.install.messages.cancelConfirmText'),
    'warning',
  )
  if (!confirmed) return

  cancelingTaskId.value = task.task_id
  try {
    await cancelNodeInstallApi(props.nodeUuid, task.task_id)
    message.showSuccess(null, t('node.control.install.messages.cancelSuccess'))
    await loadTasks(false)
    if (selectedTaskId.value === task.task_id) {
      await loadTaskDetail(task.task_id)
    }
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    cancelingTaskId.value = ''
  }
}

async function deleteCredential() {
  const confirmed = await dialogs.confirm(
    t('node.control.install.messages.deleteConfirmTitle'),
    t('node.control.install.messages.deleteConfirmText'),
    'warning',
  )
  if (!confirmed) return

  const code = await collectOperationTwoFactorCode()
  if (code === null) return

  deletingCredential.value = true
  try {
    await deleteNodeInstallCredentialApi(props.nodeUuid, code)
    savedCredential.value = { exists: false }
    message.showSuccess(null, t('node.control.install.messages.deleteSuccess'))
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    deletingCredential.value = false
  }
}

function selectTask(task: NodeInstallTaskItem) {
  if (!task.task_id) return
  void loadTaskDetail(task.task_id)
}

/** 重试会生成新任务：进度面板跟随新任务，任务列表同步选中它。 */
async function followRetry(taskId: string) {
  progressId.value = taskId
  await loadTasks(true)
}

watch(
  () => props.nodeUuid,
  () => {
    listRevision++
    detailRevision++
    progressId.value = ''
    tasks.value = []
    setSelectedTask(null)
    if (!props.nodeUuid) return
    void initialize()
  },
)

onMounted(() => {
  void initialize()
})

onBeforeUnmount(() => {
  if (streamClient) {
    streamClient.close()
    streamClient = null
  }
})
</script>

<template>
  <div class="node-install-panel">
    <v-dialog
      :model-value="Boolean(progressId)"
      max-width="960"
      @update:model-value="progressId = ''"
    >
      <v-card v-if="progressId" data-testid="node-install-progress-dialog">
        <div class="node-install-progress__header">
          <span class="node-install-panel__title">
            <v-icon icon="mdi-progress-clock" size="18" />
            <span>{{ t('node.control.install.wizard.steps.progress') }}</span>
          </span>
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            :aria-label="t('common.actions.close')"
            @click="progressId = ''"
          />
        </div>
        <v-card-text class="pt-0">
          <InstallProgressPanel
            :node-uuid="nodeUuid"
            :task-id="progressId"
            :initial-task="latestInstallTask?.task_id === progressId ? latestInstallTask : null"
            @task-change="followRetry"
          />
        </v-card-text>
      </v-card>
    </v-dialog>
    <header class="node-install-panel__toolbar">
      <div>
        <div class="node-install-panel__title">
          <v-icon icon="mdi-cloud-download-outline" size="18" />
          <span>{{ t('node.control.install.sections.form') }}</span>
        </div>
      </div>
      <div class="node-install-panel__toolbar-actions">
        <v-btn
          data-testid="node-install-refresh"
          :loading="loading"
          variant="text"
          prepend-icon="mdi-refresh"
          @click="refreshAll"
        >
          {{ t('node.control.install.actions.refresh') }}
        </v-btn>
      </div>
    </header>

    <v-alert
      v-if="generalErrors.length"
      type="warning"
      variant="tonal"
      density="comfortable"
    >
      {{ generalErrors[0] }}
    </v-alert>

    <div class="node-install-form" data-testid="node-install-form-shell">
      <div class="node-install-form__primary-row" data-testid="node-install-primary-row">
        <v-select
          v-model="form.action"
          class="node-install-form__action"
          variant="outlined"
          density="comfortable"
          hide-details
          :items="actionOptions"
          item-title="title"
          item-value="value"
          :label="t('node.control.install.form.action')"
        />
        <v-switch
          v-model="form.useSavedCredential"
          class="node-install-form__switch"
          color="primary"
          hide-details
          inset
          :disabled="!hasSavedCredential"
          :label="t('node.control.install.form.useSavedCredential')"
        />
      </div>

      <div
        v-if="!form.useSavedCredential"
        class="node-install-form__fields"
        data-testid="node-install-ssh-fields"
      >
        <v-text-field
          v-model="form.ssh.host"
          class="node-install-form__host"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          required
          :error-messages="hostErrors"
          :label="t('node.control.install.form.host')"
          @update:model-value="hostErrors = []"
        />
        <v-text-field
          v-model="form.ssh.port"
          type="number"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          required
          :error-messages="portErrors"
          :label="t('node.control.install.form.port')"
          @update:model-value="portErrors = []"
        />
        <v-text-field
          v-model="form.ssh.username"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          required
          :error-messages="usernameErrors"
          :label="t('node.control.install.form.username')"
          @update:model-value="usernameErrors = []"
        />
        <v-select
          v-model="form.ssh.auth_method"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          required
          :items="authMethodOptions"
          item-title="title"
          item-value="value"
          :error-messages="authMethodErrors"
          :label="t('node.control.install.form.authMethod')"
          @update:model-value="authMethodErrors = []"
        />
        <v-text-field
          v-if="form.ssh.auth_method === 'private_key'"
          v-model="form.ssh.passphrase"
          data-testid="node-install-passphrase-field"
          type="password"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          :label="t('node.control.install.form.passphrase')"
        />
        <v-text-field
          v-if="form.ssh.auth_method === 'password'"
          v-model="form.ssh.password"
          class="node-install-form__secret"
          type="password"
          variant="outlined"
          density="comfortable"
          hide-details="auto"
          required
          :error-messages="passwordErrors"
          :label="t('node.control.install.form.password')"
          @update:model-value="passwordErrors = []"
        />
        <div
          v-else
          class="node-install-form__private-key-row node-install-form__wide-row"
          data-testid="node-install-private-key-row"
        >
          <div class="node-install-form__private-key-tools">
            <v-btn
              data-testid="node-install-import-private-key"
              variant="tonal"
              size="small"
              prepend-icon="mdi-file-key-outline"
              @click="openPrivateKeyFilePicker"
            >
              {{ t('node.control.install.actions.importPrivateKey') }}
            </v-btn>
            <input
              ref="privateKeyFileInput"
              data-testid="node-install-private-key-file"
              class="node-install-form__file-input"
              type="file"
              @change="importPrivateKeyFile"
            />
          </div>
          <v-textarea
            v-model="form.ssh.private_key"
            class="node-install-form__private-key"
            data-testid="node-install-private-key-textarea"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            rows="3"
            no-resize
            required
            :error-messages="privateKeyErrors"
            :label="t('node.control.install.form.privateKey')"
            @update:model-value="privateKeyErrors = []"
          />
        </div>
      </div>

      <div class="node-install-form__action-row" data-testid="node-install-action-row">
        <v-switch
          v-model="form.allowUnknownHost"
          class="node-install-form__switch"
          color="primary"
          hide-details
          inset
          :label="t('node.control.install.form.allowUnknownHost')"
        />
        <v-switch v-if="form.action !== 'uninstall' && (form.useSavedCredential ? savedCredential?.auth_method === 1 : form.ssh.auth_method === 'password')" v-model="form.provisionSshKey"
          color="primary" density="compact" hide-details inset
          :label="t('node.control.install.form.provisionSshKey')" />
        <v-switch v-model="form.autoElevateRoot"
          class="node-install-form__switch"
          color="primary"
          hide-details
          inset
          :label="t('node.control.install.form.autoElevateRoot')"
          :hint="t('node.control.install.form.autoElevateRootHint')"
          persistent-hint
        />
        <v-btn
          data-testid="node-install-start"
          color="primary"
          prepend-icon="mdi-rocket-launch-outline"
          :loading="starting"
          :disabled="!!activeTask || (form.useSavedCredential && !hasSavedCredential)"
          @click="startInstall"
        >
          {{ t('node.control.install.actions.start') }}
        </v-btn>
      </div>
    </div>

    <section class="node-install-block">
      <div class="node-install-block__header">
        <div class="node-install-panel__title node-install-panel__title--small">
          <v-icon icon="mdi-key-outline" size="16" />
          <span>{{ t('node.control.install.sections.credential') }}</span>
        </div>
        <v-btn
          v-if="hasSavedCredential"
          data-testid="node-install-delete-credential"
          icon="mdi-delete-outline"
          color="error"
          :title="t('common.actions.delete')"
          :aria-label="t('common.actions.delete')"
          variant="text"
          size="small"
          :loading="deletingCredential"
          @click="deleteCredential"
        />
      </div>

      <div
        v-if="!hasSavedCredential"
        class="node-install-empty"
      >
        <v-icon icon="mdi-information-outline" size="18" />
        <span>{{ t('node.control.install.credential.empty') }}</span>
      </div>

      <v-table v-else density="compact" class="node-install-table">
        <tbody>
          <tr>
            <td>{{ t('node.control.install.credential.host') }}</td>
            <td>{{ savedCredential.host || '--' }}</td>
          </tr>
          <tr>
            <td>{{ t('node.control.install.credential.port') }}</td>
            <td>{{ savedCredential.port || '--' }}</td>
          </tr>
          <tr>
            <td>{{ t('node.control.install.credential.username') }}</td>
            <td>{{ savedCredential.username || '--' }}</td>
          </tr>
          <tr>
            <td>{{ t('node.control.install.credential.authMethod') }}</td>
            <td>{{ formatAuthMethod(savedCredential.auth_method) }}</td>
          </tr>
          <tr>
            <td>{{ t('node.control.install.credential.fingerprint') }}</td>
            <td class="node-install-panel__mono">{{ savedCredential.host_key_sha256 || '--' }}</td>
          </tr>
          <tr>
            <td>{{ t('node.control.install.credential.updatedAt') }}</td>
            <td>{{ formatDateTime(savedCredential.updated_at) }}</td>
          </tr>
        </tbody>
      </v-table>
    </section>

    <section class="node-install-block">
      <div class="node-install-block__header">
        <div class="node-install-panel__title node-install-panel__title--small">
          <v-icon icon="mdi-format-list-bulleted" size="16" />
          <span>{{ t('node.control.install.sections.tasks') }}</span>
        </div>
        <span v-if="streamFailed" class="text-error text-caption" role="status">{{ t('node.control.install.stream.failed') }}</span>
      </div>

      <div
        v-if="activeTask"
        class="node-install-active-task"
      >
        <div class="node-install-active-task__header">
          <v-btn
            v-if="isRunningStatus(activeTask.status)"
            color="error"
            size="small"
            variant="text"
            icon="mdi-stop-circle-outline"
            :title="t('node.control.install.actions.cancel')"
            :aria-label="t('node.control.install.actions.cancel')"
            :loading="cancelingTaskId === activeTask.task_id"
            @click="cancelTask(activeTask)"
          />
        </div>
        <div class="node-install-active-task__progress-meta">
          <span class="node-install-active-task__message">
            {{ activeTask.error_message || (liveLogs.at(-1)?.step ? formatStepLabel(liveLogs.at(-1)?.step) : t('node.control.install.wizard.steps.progress')) }}
          </span>
        </div>
        <v-progress-linear
          :indeterminate="!activeTask.progress || !(activeTask.progress.total && activeTask.progress.total > 0)"
          :model-value="activeTask.progress && activeTask.progress.total ? Math.min(100, Math.round(((activeTask.progress.current || 0) / activeTask.progress.total) * 100)) : 0"
          :color="taskStatusColor(activeTask.status)"
          height="7"
          rounded
          bg-opacity="0.14"
        />
        <div v-if="liveLogs.length" class="node-install-live-logs" role="log" :aria-label="t('node.control.install.tasks.logs')">
          <div v-for="log in liveLogs" :key="log.sequence || log.created_at">
            <time v-if="log.created_at">{{ formatLogTime(log.created_at) }}</time>
            {{ log.message || formatStepLabel(log.step) }}
          </div>
        </div>
      </div>

      <div
        v-if="!tasks.length && !taskLoading"
        class="node-install-empty"
      >
        <v-icon icon="mdi-information-outline" size="18" />
        <span>{{ t('node.control.install.tasks.empty') }}</span>
      </div>

      <v-table v-if="tasks.length" density="compact" class="node-install-table">
        <thead>
          <tr>
            <th>{{ t('node.control.install.tasks.fields.time') }}</th>
            <th>{{ t('node.control.install.tasks.fields.action') }}</th>
            <th>{{ t('node.control.install.tasks.fields.status') }}</th>
            <th>{{ t('node.control.install.tasks.fields.target') }}</th>
            <th>{{ t('node.control.install.tasks.fields.result') }}</th>
            <th>{{ t('node.control.install.tasks.fields.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="task in tasks"
            :key="task.task_id"
            :class="{ 'node-install-table__row--selected': selectedTaskId === task.task_id }"
            @click="selectTask(task)"
          >
            <td>{{ formatDateTime(task.created_at as string | null) }}</td>
            <td>
              <v-chip size="small" variant="tonal" color="primary">{{ formatAction(task.action) }}</v-chip>
            </td>
            <td>
              <v-chip size="small" variant="tonal" :color="taskStatusColor(task.status)">
                <v-icon v-if="taskStatusIcon(task.status)" :icon="taskStatusIcon(task.status)" size="13" class="mr-1" />
                {{ formatStatus(task.status) }}
              </v-chip>
            </td>
            <td>{{ task.target_host || '--' }}</td>
            <td>{{ task.error_message || task.target_os || '--' }}</td>
            <td>
              <div class="node-install-table__actions" @click.stop>
                <v-btn
                  v-if="task.task_id && task.task_id === latestInstallTask?.task_id"
                  data-testid="node-install-progress"
                  icon="mdi-progress-clock"
                  variant="text"
                  size="small"
                  :title="t('node.control.install.wizard.steps.progress')"
                  :aria-label="t('node.control.install.wizard.steps.progress')"
                  @click="progressId = task.task_id || ''"
                />
                <v-btn
                  icon="mdi-text-box-search-outline"
                  :aria-label="t('node.control.install.actions.viewDetail')"
                  variant="text"
                  size="small"
                  :title="t('node.control.install.actions.viewDetail')"
                  @click="selectTask(task)"
                />
                <v-btn
                  v-if="isRunningStatus(task.status)"
                  icon="mdi-stop-circle-outline"
                  :aria-label="t('node.control.install.actions.cancel')"
                  variant="text"
                  size="small"
                  color="error"
                  :loading="cancelingTaskId === task.task_id"
                  :title="t('node.control.install.actions.cancel')"
                  @click="cancelTask(task)"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </v-table>

      <section v-if="selectedTask" class="node-install-detail">
        <div class="node-install-detail__header">
          <div>
            <div class="node-install-panel__title node-install-panel__title--small">
              <v-icon icon="mdi-text-box-outline" size="16" />
              <span>{{ t('node.control.install.tasks.detail') }}</span>
            </div>
            <div class="node-install-panel__subtitle node-install-panel__mono">
              {{ selectedTask.task_id }}
            </div>
          </div>
        </div>

        <v-skeleton-loader
          v-if="taskDetailLoading"
          type="list-item-three-line"
        />
        <template v-else>
          <v-table density="compact" class="node-install-table node-install-table--detail">
            <tbody>
              <tr>
                <td>{{ t('node.control.install.tasks.fields.platform') }}</td>
                <td>{{ selectedTask.target_os || '--' }} / {{ selectedTask.target_arch || '--' }}</td>
              </tr>
              <tr>
                <td>{{ t('node.control.install.tasks.fields.worker') }}</td>
                <td class="node-install-panel__mono">{{ selectedTask.worker_task_id || '--' }}</td>
              </tr>
              <tr>
                <td>{{ t('node.control.install.tasks.fields.updated') }}</td>
                <td>{{ formatDateTime(selectedTask.finished_at || selectedTask.started_at || selectedTask.created_at) }}</td>
              </tr>
            </tbody>
          </v-table>

          <div class="node-install-detail__logs">
            <div class="node-install-detail__logs-bar">
              <div class="node-install-panel__title node-install-panel__title--small">
                <v-icon icon="mdi-console" size="16" />
                <span>{{ t('node.control.install.tasks.logs') }}</span>
                <span class="node-install-detail__log-count">{{ selectedTaskLogs.length }}</span>
              </div>
              <v-btn
                v-if="selectedTaskLogs.length"
                size="x-small"
                variant="text"
                prepend-icon="mdi-content-copy"
                rounded="md"
                @click="copySelectedTaskLogs"
              >
                {{ t('node.control.install.wizard.copyLogs') }}
              </v-btn>
            </div>
            <div v-if="!selectedTaskLogs.length" class="node-install-detail__empty">
              {{ t('node.control.install.tasks.noLogs') }}
            </div>
            <div v-else ref="logList" class="node-install-detail__log-list">
              <div
                v-for="log in selectedTaskLogs"
                :key="`${log.sequence || 0}-${log.step || ''}`"
                class="node-install-detail__log-item"
                :class="{
                  'node-install-detail__log-item--error': log.level === 'error',
                  'node-install-detail__log-item--warn': log.level === 'warn',
                }"
              >
                <span v-if="log.created_at" class="node-install-detail__log-time node-install-panel__mono">
                  {{ formatLogTime(log.created_at) }}
                </span>
                <span class="node-install-detail__log-step" :title="log.step || ''">
                  {{ formatStepLabel(log.step) }}
                </span>
                <span class="node-install-detail__log-message">{{ log.message || '--' }}</span>
                <span class="node-install-detail__log-meta node-install-panel__mono">
                  {{ log.progress_current || 0 }}/{{ log.progress_total || 0 }}
                </span>
              </div>
            </div>
          </div>
        </template>
      </section>
    </section>
  </div>
</template>

<style scoped>
.node-install-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.node-install-panel__toolbar,
.node-install-block__header,
.node-install-detail__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.node-install-panel__toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.node-install-progress__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 8px 0 16px;
}

.node-install-panel__title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.82);
  font-size: 14px;
  font-weight: 800;
  line-height: 1.35;
}

.node-install-panel__title--small {
  font-size: 13px;
}

.node-install-panel__subtitle {
  margin-top: 4px;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
  line-height: 1.4;
}

.node-install-panel__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}

.node-install-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  padding-bottom: 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.node-install-form__primary-row,
.node-install-form__action-row {
  display: grid;
  grid-template-columns: minmax(180px, 260px) minmax(220px, 1fr);
  gap: 12px;
  align-items: center;
}

.node-install-form__action-row {
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  padding-top: 2px;
}

.node-install-form__fields {
  display: grid;
  grid-template-columns: minmax(180px, 1.25fr) minmax(88px, 0.45fr) minmax(140px, 0.8fr) minmax(140px, 0.8fr);
  gap: 16px 12px;
  align-items: start;
}

.node-install-form__action,
.node-install-form__switch {
  min-width: 0;
}

.node-install-form__switch {
  justify-self: start;
}

.node-install-form__host,
.node-install-form__secret,
.node-install-form__wide-row {
  grid-column: span 2;
}

.node-install-form__private-key-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.node-install-form__private-key-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-height: 32px;
}

.node-install-form__file-input {
  display: none;
}

.node-install-form :deep(.v-switch) {
  min-height: 40px;
}

.node-install-form :deep(.v-field) {
  border-radius: 8px;
}

.node-install-form :deep(.v-textarea .v-field) {
  min-height: 92px;
}

.node-install-form :deep(.v-select),
.node-install-form :deep(.v-text-field),
.node-install-form :deep(.v-textarea) {
  min-width: 0;
}

.node-install-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 2px;
}

.node-install-block + .node-install-block {
  padding-top: 18px;
  border-top: 1px solid rgba(var(--v-border-color), 0.08);
}

.node-install-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 13px;
  line-height: 1.45;
}

.node-install-table {
  width: 100%;
}

.node-install-table :deep(th),
.node-install-table :deep(td) {
  padding: 8px 10px;
}

.node-install-table :deep(th) {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 700;
  text-align: left;
}

.node-install-table :deep(tr + tr td) {
  border-top: 1px solid rgba(var(--v-border-color), 0.06);
}

.node-install-table__row--selected {
  background: rgba(var(--v-theme-primary), 0.06);
}

.node-install-table__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.node-install-live-logs {
  padding: 8px 12px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), .045);
  font: 12px/1.6 ui-monospace, monospace;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  max-height: 160px;
  overflow-y: auto;
}

.node-install-live-logs time {
  margin-inline-end: 8px;
  opacity: .7;
}

.node-install-active-task {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.node-install-active-task__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.node-install-active-task__progress-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.node-install-active-task__message {
  color: rgba(var(--v-theme-on-surface), 0.82);
  font-size: 12.5px;
  line-height: 1.45;
}

.node-install-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 14px;
  border-top: 1px solid rgba(var(--v-border-color), 0.08);
}

.node-install-detail__logs {
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  background: rgba(var(--v-theme-on-surface), 0.035);
  overflow: hidden;
}

.node-install-detail__logs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.node-install-detail__log-count {
  font-size: 11px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.node-install-detail__empty {
  padding: 16px;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 12.5px;
}

.node-install-detail__log-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 280px;
  overflow-y: auto;
  padding: 8px 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}

.node-install-detail__log-item {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 4px 6px;
  border-radius: 5px;
}

.node-install-detail__log-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.node-install-detail__log-time {
  flex-shrink: 0;
  color: rgba(var(--v-theme-on-surface), 0.45);
  font-size: 11.5px;
}

.node-install-detail__log-step {
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: 4px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  font-size: 11.5px;
  font-weight: 600;
  min-width: 84px;
  text-align: center;
}

.node-install-detail__log-item--error .node-install-detail__log-step {
  background: rgba(var(--v-theme-error), 0.14);
  color: rgb(var(--v-theme-error));
}

.node-install-detail__log-item--warn .node-install-detail__log-step {
  background: rgba(var(--v-theme-warning), 0.14);
  color: rgb(var(--v-theme-warning));
}

.node-install-detail__log-message {
  flex: 1;
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.88);
  font-size: 12.5px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.node-install-detail__log-item--error .node-install-detail__log-message {
  color: rgb(var(--v-theme-error));
}

.node-install-detail__log-item--warn .node-install-detail__log-message {
  color: rgb(var(--v-theme-warning));
}

.node-install-detail__log-meta {
  flex-shrink: 0;
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-size: 11.5px;
}

@media screen and (max-width: 900px) {
  .node-install-form__action-row {
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  }
}

@media screen and (max-width: 1180px) {
  .node-install-form__primary-row,
  .node-install-form__fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .node-install-form__host,
  .node-install-form__wide-row {
    grid-column: span 2;
  }

  .node-install-form__secret {
    grid-column: auto;
  }
}

@media screen and (max-width: 720px) {
  .node-install-panel__toolbar,
  .node-install-block__header,
  .node-install-detail__header,
  .node-install-form__primary-row,
  .node-install-form__action-row,
  .node-install-form__fields {
    grid-template-columns: 1fr;
  }

  .node-install-panel__toolbar,
  .node-install-block__header,
  .node-install-detail__header {
    align-items: flex-start;
  }

  .node-install-form__host,
  .node-install-form__secret,
  .node-install-form__wide-row {
    grid-column: auto;
  }

  .node-install-form__private-key-row {
    grid-template-columns: 1fr;
  }

  .node-install-form__action-row :deep(.v-btn) {
    width: 100%;
  }

  .node-install-detail__log-item {
    grid-template-columns: 1fr;
  }
}
</style>
