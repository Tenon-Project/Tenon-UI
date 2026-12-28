<script setup lang="ts">
import InstallProgressPanel from '@/components/nodeControl/InstallProgressPanel.vue'
import NodeAgentUpgradeBanner from '@/components/nodeControl/NodeAgentUpgradeBanner.vue'
import SshCredentialDialog from '@/components/nodeControl/SshCredentialDialog.vue'
import SafeConfigSelector from '@/components/dialogs/node/wizard/SafeConfigSelector.vue'
import ManualDeployGuide from '@/components/dialogs/node/wizard/ManualDeployGuide.vue'
import { createDefaultSafeConfig, normalizeSafeConfig, type NodeSafeConfig, type SafeConfigPresetKey } from '@/scripts/node/nodeConfig'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import dialogs from '@/scripts/utils/dialogs'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import { isSameUuid } from '@/shared/utils/uuid'
import type { NodeControlBaseInfo } from '@/modules/nodes/node-control/protocol'
import {
  cancelNodeInstallApi,
  deleteNodeInstallCredentialApi,
  getNodeInstallCredentialApi,
  getNodeInstallTaskApi,
  listNodeInstallTasksApi,
  probeNodeSshApi,
  startNodeInstallApi,
  testNodeInstallCredentialApi,
  type NodeInstallAction,
  type NodeInstallAuthMethod,
  type NodeInstallCredentialSnapshot,
  type NodeInstallStartPayload,
  type NodeInstallTaskDetail,
  type NodeInstallTaskItem,
  type NodeInstallTaskLog,
  type NodeSshPrivilegeStatus,
  type NodeSshProbeResult,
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
  saveCredential: boolean
  allowUnknownHost: boolean
  enableDocker: boolean
  provisionSshKey: boolean
  autoElevateRoot: boolean
  sudoPassword: string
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

const props = withDefaults(defineProps<{
  nodeUuid: string
  baseInfo?: NodeControlBaseInfo | null
  online?: boolean
  canEdit?: boolean
  canViewCredentials?: boolean
  effectivePermissions?: readonly string[] | null
}>(), {
  baseInfo: null,
  online: false,
  canEdit: true,
  canViewCredentials: true,
  effectivePermissions: null,
})

const emit = defineEmits<{ (e: "node-version-refresh"): void }>()

const effectiveCanEdit = computed(() => {
  if (props.effectivePermissions) {
    return props.effectivePermissions.includes('*') || props.effectivePermissions.includes('node.edit')
  }
  return props.canEdit
})

const effectiveCanViewCredentials = computed(() => {
  if (props.effectivePermissions) {
    return props.effectivePermissions.includes('*') || props.effectivePermissions.includes('node.credential.reset')
  }
  return props.canViewCredentials
})

const deployMode = ref<'ssh' | 'manual'>('ssh')
const safeConfig = ref<NodeSafeConfig>(createDefaultSafeConfig())
const safeConfigDirty = ref(false)
const probing = ref(false)
const probeResult = ref<NodeSshProbeResult | null>(null)
const probeError = ref('')
const probedHostKeySha256 = ref('')

const loading = ref(false)
const starting = ref(false)
const deletingCredential = ref(false)
const testingCredential = ref(false)
const credentialDialogOpen = ref(false)
const maintenanceDialogAction = ref<'reinstall' | 'uninstall' | null>(null)
const maintenanceDialogOpen = computed({
  get: () => maintenanceDialogAction.value !== null,
  set: (value: boolean) => {
    if (!value) maintenanceDialogAction.value = null
  },
})
const isInstalledOnline = computed(() => Boolean(props.online))
const cancelingTaskId = ref('')
const taskLoading = ref(false)
const taskDetailLoading = ref(false)
const savedCredential = ref<NodeInstallCredentialSnapshot>({ exists: false })
const progressId = ref('')
const tasks = ref<NodeInstallTaskItem[]>([])
const taskPage = ref(1)
const taskMaxPage = ref(1)
const TASK_PAGE_SIZE = 20
const selectedTaskId = ref('')
const selectedTask = ref<NodeInstallTaskDetail | null>(null)
const privateKeyFileInput = ref<HTMLInputElement | null>(null)
const showPassword = ref(false)
const showPassphrase = ref(false)
const formShellRef = ref<HTMLFormElement | null>(null)
const detailSectionRef = ref<HTMLElement | null>(null)
let streamClient: NodeInstallTaskStreamClient | null = null
let listRevision = 0
let detailRevision = 0
let eventRevision = 0
const logList = ref<HTMLElement | null>(null)

const streamFailed = ref(false)

const form = reactive<InstallFormState>({
  action: 'install',
  useSavedCredential: false,
  saveCredential: true,
  allowUnknownHost: false,
  enableDocker: false,
  provisionSshKey: true,
  autoElevateRoot: true,
  sudoPassword: '',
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
  tasks.value.find((task) => Boolean(task.task_id)) ?? null
))

const startButtonLabel = computed(() => {
  if (form.action === 'reinstall') return t('node.control.install.actions.startReinstall')
  if (form.action === 'uninstall') return t('node.control.install.actions.startUninstall')
  return t('node.control.install.actions.start')
})

const nodeUpgradeEnabled = computed(() => Boolean(props.baseInfo?.safe_flags?.node_upgrade))
const nodeOsType = computed(() => String(props.baseInfo?.node_system_info?.system_type || ''))

const effectiveSshUsername = computed(() => (
  form.useSavedCredential
    ? String(savedCredential.value?.username || '').trim()
    : String(form.ssh.username || '').trim()
))

const showOptionalSudoPassword = computed(() => (
  form.autoElevateRoot
  && Boolean(effectiveSshUsername.value)
  && effectiveSshUsername.value.toLowerCase() !== 'root'
))

const canProvisionSshKey = computed(() => (
  form.action !== 'uninstall'
  && (form.useSavedCredential ? savedCredential.value?.auth_method === 1 : form.ssh.auth_method === 'password')
))

const savedCredentialEndpoint = computed(() => {
  if (!hasSavedCredential.value) return ''
  const user = savedCredential.value.username || '--'
  const host = savedCredential.value.host || '--'
  const port = savedCredential.value.port || 22
  return `${user}@${host}:${port}`
})

const actionOptions = computed(() => [
  { title: t('node.control.install.actions.install'), value: 'install' as NodeInstallAction },
  { title: t('node.control.install.actions.reinstall'), value: 'reinstall' as NodeInstallAction },
  { title: t('node.control.install.actions.uninstall'), value: 'uninstall' as NodeInstallAction },
])

const authMethodOptions = computed(() => [
  { title: t('node.control.install.authMethods.password'), value: 'password' as NodeInstallAuthMethod },
  { title: t('node.control.install.authMethods.privateKey'), value: 'private_key' as NodeInstallAuthMethod },
])

const taskTableLabels = computed(() => ({
  '--label-time': JSON.stringify(t('node.control.install.tasks.fields.time')),
  '--label-action': JSON.stringify(t('node.control.install.tasks.fields.action')),
  '--label-status': JSON.stringify(t('node.control.install.tasks.fields.status')),
  '--label-target': JSON.stringify(t('node.control.install.tasks.fields.target')),
  '--label-result': JSON.stringify(t('node.control.install.tasks.fields.result')),
  '--label-actions': JSON.stringify(t('node.control.install.tasks.fields.actions')),
}))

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

async function copyText(text: string, successKey: string) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    message.showSuccess(null, t(successKey))
  } catch {
    message.showError(null, t('common.feedback.operationFailed'))
  }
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
  await copyText(text, 'node.control.install.wizard.copiedLogs')
}

async function copyFingerprint() {
  const fingerprint = savedCredential.value?.host_key_sha256
  if (!fingerprint) return
  await copyText(fingerprint, 'common.feedback.copySuccess')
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

function focusFirstInvalidField() {
  const root = formShellRef.value
  if (!root) return
  const orderedNames = [
    hostErrors.value.length ? 'ssh_host' : '',
    portErrors.value.length ? 'ssh_port' : '',
    usernameErrors.value.length ? 'ssh_username' : '',
    authMethodErrors.value.length ? 'ssh_auth_method' : '',
    passwordErrors.value.length ? 'ssh_password' : '',
    privateKeyErrors.value.length ? 'ssh_private_key' : '',
  ].filter(Boolean)
  const firstName = orderedNames[0]
  if (!firstName) return
  const target = root.querySelector<HTMLElement>(`[name="${firstName}"]`)
  target?.focus()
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

  const valid = !hostErrors.value.length
    && !portErrors.value.length
    && !usernameErrors.value.length
    && !authMethodErrors.value.length
    && !passwordErrors.value.length
    && !privateKeyErrors.value.length

  if (!valid) {
    void nextTick(focusFirstInvalidField)
  }
  return valid
}

async function loadCredential() {
  try {
    const response = await getNodeInstallCredentialApi(props.nodeUuid)
    savedCredential.value = extractResponseData<NodeInstallCredentialSnapshot>(response)
    if (!savedCredential.value?.exists && form.useSavedCredential) {
      form.useSavedCredential = false
    }
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  }
}

async function loadTasks(selectFirst = true, page = taskPage.value) {
  const request = ++listRevision
  const before = eventRevision
  taskLoading.value = true
  try {
    const response = await listNodeInstallTasksApi(props.nodeUuid, { page, pageSize: TASK_PAGE_SIZE })
    const data = extractResponseData<{ list?: NodeInstallTaskItem[]; maxPage?: number; currentPage?: number; total?: number }>(response)
    const nextTasks = Array.isArray(data?.list) ? data.list.map((task) => normalizeTaskItem(task)) : []
    if (request !== listRevision || before !== eventRevision) return
    tasks.value = nextTasks
    const computedMaxPage = typeof data?.maxPage === 'number' && data.maxPage > 0
      ? data.maxPage
      : Math.max(1, Math.ceil(Number(data?.total ?? nextTasks.length) / TASK_PAGE_SIZE))
    taskMaxPage.value = computedMaxPage
    taskPage.value = typeof data?.currentPage === 'number' && data.currentPage > 0 ? data.currentPage : page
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

function handleTaskPageChange(nextPage: number) {
  taskPage.value = nextPage
  void loadTasks(false, nextPage)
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
  markRefreshed()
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
    if (Number(event.status) === 3 && event.node_uuid && isSameUuid(event.node_uuid, props.nodeUuid)) emit("node-version-refresh")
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
  markRefreshed()
  await ensureStreamClient()
}

function openMaintenanceDialog(action: 'reinstall' | 'uninstall') {
  clearValidationErrors()
  form.action = action
  form.useSavedCredential = hasSavedCredential.value
  form.saveCredential = action !== 'uninstall'
  maintenanceDialogAction.value = action
}

function handleStartClick(event?: Event) {
  event?.preventDefault()
  void startInstall()
}

let syncingDockerFromSafe = false

function setEnableDockerFromSafe(enabled: boolean) {
  if (form.enableDocker === enabled) return
  syncingDockerFromSafe = true
  try {
    form.enableDocker = enabled
  } finally {
    syncingDockerFromSafe = false
  }
}

function handleSafePresetChange(preset: SafeConfigPresetKey) {
  if (preset === 'docker_host' && !form.enableDocker) {
    setEnableDockerFromSafe(true)
  } else if (preset === 'minimal' && form.enableDocker) {
    setEnableDockerFromSafe(false)
  }
}

function handleSafeConfigUpdate(next: NodeSafeConfig) {
  safeConfig.value = next
  safeConfigDirty.value = true
  setEnableDockerFromSafe(Boolean(next.docker_manager))
}

async function runSshProbe() {
  if (!effectiveCanEdit.value || probing.value || form.useSavedCredential) return
  if (!validateForm()) return
  probing.value = true
  probeError.value = ''
  probeResult.value = null
  try {
    const res = await probeNodeSshApi({
      ssh: {
        host: String(form.ssh.host || '').trim(),
        port: Number(form.ssh.port) || 22,
        username: String(form.ssh.username || '').trim(),
        auth_method: form.ssh.auth_method,
        password: form.ssh.password,
        private_key: form.ssh.private_key,
        passphrase: form.ssh.passphrase,
        ...(probedHostKeySha256.value ? { host_key_sha256: probedHostKeySha256.value } : {}),
      },
      allow_unknown_host: !probedHostKeySha256.value,
      auto_elevate_root: form.autoElevateRoot,
      ...(showOptionalSudoPassword.value && form.sudoPassword.trim() ? { sudo_password: form.sudoPassword } : {}),
    })
    const result = extractResponseData<NodeSshProbeResult>(res)
    probeResult.value = result
    if (result?.host_key_sha256) {
      probedHostKeySha256.value = result.host_key_sha256
      form.allowUnknownHost = false
    }
  } catch (err: unknown) {
    const data = (err as { response?: { data?: { message?: string } } })?.response?.data
    probeError.value = data?.message || (err instanceof Error ? err.message : t('node.control.install.credential.testFailed'))
  } finally {
    probing.value = false
  }
}

function clearProbedFingerprint() {
  probedHostKeySha256.value = ''
  probeResult.value = null
}

const probePrivilegeMeta = computed<{ label: string; color: string } | null>(() => {
  const status: NodeSshPrivilegeStatus | undefined = probeResult.value?.privilege_status
  if (!status) return null
  switch (status) {
    case 'root':
      return { label: t('node.control.install.wizard.probe.privilegeRoot'), color: 'success' }
    case 'passwordless_sudo':
      return { label: t('node.control.install.wizard.probe.privilegePasswordlessSudo'), color: 'success' }
    case 'sudo_with_ssh_password':
      return { label: t('node.control.install.wizard.probe.privilegeSudoWithSsh'), color: 'success' }
    case 'sudo_password_verified':
      return { label: t('node.control.install.wizard.probe.privilegeSudoVerified'), color: 'success' }
    case 'sudo_password_required':
      return { label: t('node.control.install.wizard.probe.privilegeSudoRequired'), color: 'warning' }
    case 'admin':
      return { label: t('node.control.install.wizard.probe.privilegeAdmin'), color: 'success' }
    case 'not_admin':
      return { label: t('node.control.install.wizard.probe.privilegeNotAdmin'), color: 'error' }
    default:
      return { label: t('node.control.install.wizard.probe.privilegeNonRoot'), color: 'default' }
  }
})

async function startInstall(options?: { skipConfirm?: boolean }): Promise<boolean> {
  if (!effectiveCanEdit.value || starting.value) return false
  if (!validateForm()) {
    message.showError(null, t('node.control.install.validation.failed'))
    return false
  }

  if (!options?.skipConfirm) {
    const confirmTitle = form.action === 'uninstall'
      ? t('node.control.install.messages.uninstallConfirmTitle')
      : form.action === 'reinstall'
        ? t('node.control.install.messages.reinstallConfirmTitle')
        : t('node.control.install.messages.startConfirmTitle')
    const confirmText = form.action === 'uninstall'
      ? t('node.control.install.messages.uninstallConfirmText')
      : form.action === 'reinstall'
        ? t('node.control.install.messages.reinstallConfirmText')
        : t('node.control.install.messages.startConfirmText')

    const confirmed = await dialogs.confirm(
      confirmTitle,
      confirmText,
      'warning',
    )
    if (!confirmed) return false
  }

  const code = await collectOperationTwoFactorCode()
  if (code === null) return false

  starting.value = true
  try {
    const payload: NodeInstallStartPayload = {
      action: form.action,
      code,
      allow_unknown_host: !form.useSavedCredential && probedHostKeySha256.value ? false : form.allowUnknownHost,
      ...(form.action !== 'uninstall' && form.enableDocker ? { enable_docker: true } : {}),
      ...(form.action !== 'uninstall' && safeConfigDirty.value ? { safe_config: { ...safeConfig.value } } : {}),
      ...(form.provisionSshKey && canProvisionSshKey.value && (form.useSavedCredential || form.saveCredential) ? { provision_ssh_key: true } : {}),
      auto_elevate_root: form.autoElevateRoot,
      ...(showOptionalSudoPassword.value && form.sudoPassword.trim() ? { sudo_password: form.sudoPassword } : {}),
      use_saved_credential: form.useSavedCredential,
      ...(!form.useSavedCredential ? { save_credential: form.saveCredential } : {}),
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
        ...(probedHostKeySha256.value ? { host_key_sha256: probedHostKeySha256.value } : {}),
      }
    }
    const response = await startNodeInstallApi(props.nodeUuid, payload)
    form.sudoPassword = ''
    const data = extractResponseData<{ task_id?: string }>(response)
    message.showSuccess(null, t('node.control.install.messages.startSuccess'))
    await Promise.all([
      loadCredential(),
      loadTasks(false),
    ])
    if (data?.task_id) {
      await loadTaskDetail(String(data.task_id))
    }
    return true
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
    return false
  } finally {
    starting.value = false
  }
}

async function submitMaintenanceDialog() {
  const ok = await startInstall({ skipConfirm: true })
  if (ok) {
    maintenanceDialogAction.value = null
  }
}

async function cancelTask(task: NodeInstallTaskItem) {
  if (!effectiveCanEdit.value || !task.task_id) return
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

async function testSavedCredential() {
  if (!effectiveCanEdit.value || !hasSavedCredential.value || testingCredential.value) return
  testingCredential.value = true
  try {
    const res = await testNodeInstallCredentialApi(props.nodeUuid, {
      use_saved_credential: true,
      allow_unknown_host: form.allowUnknownHost,
    })
    const msg = (res as { message?: string })?.message || t('node.control.install.credential.testSuccess')
    message.showSuccess(null, msg)
  } catch (error) {
    showRequestError(message, null, error, t('node.control.install.credential.testFailed'))
  } finally {
    testingCredential.value = false
  }
}

function handleCredentialSaved(snapshot: NodeInstallCredentialSnapshot) {
  savedCredential.value = { ...snapshot, exists: true }
}

async function handleUpgradeSshTaskStarted(taskId: string) {
  progressId.value = taskId
  await loadTasks(false)
  await loadTaskDetail(taskId)
}

async function deleteCredential() {
  if (!effectiveCanEdit.value) return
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
    form.useSavedCredential = false
    message.showSuccess(null, t('node.control.install.messages.deleteSuccess'))
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    deletingCredential.value = false
  }
}

function selectTask(task: NodeInstallTaskItem, scrollToDetail = false) {
  if (!task.task_id) return
  void loadTaskDetail(task.task_id)
  if (scrollToDetail) {
    void nextTick(() => {
      detailSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    })
  }
}

/** 重试会生成新任务：进度面板跟随新任务，任务列表同步选中它。 */
async function followRetry(taskId: string) {
  progressId.value = taskId
  await loadTasks(true)
}

watch(
  () => form.ssh.auth_method,
  () => {
    authMethodErrors.value = []
  },
)

watch(
  () => form.action,
  (nextAction) => {
    form.saveCredential = nextAction !== 'uninstall'
  },
)

watch(
  () => [form.useSavedCredential, form.saveCredential],
  ([useSaved, saveCred]) => {
    if (!useSaved && !saveCred && form.provisionSshKey) {
      form.provisionSshKey = false
    }
  },
)

watch(
  () => form.enableDocker,
  (enabled) => {
    if (syncingDockerFromSafe) return
    const nextSafe = enabled
      ? normalizeSafeConfig({
          ...safeConfig.value,
          docker_manager: true,
          docker_image_manage: true,
          docker_container_manage: true,
          docker_network_manage: true,
          docker_volume_manage: true,
        })
      : normalizeSafeConfig({
          ...safeConfig.value,
          docker_manager: false,
        })
    if (
      nextSafe.docker_manager !== safeConfig.value.docker_manager
      || nextSafe.docker_image_manage !== safeConfig.value.docker_image_manage
      || nextSafe.docker_container_manage !== safeConfig.value.docker_container_manage
      || nextSafe.docker_network_manage !== safeConfig.value.docker_network_manage
      || nextSafe.docker_volume_manage !== safeConfig.value.docker_volume_manage
      || nextSafe.docker_config_manage !== safeConfig.value.docker_config_manage
      || nextSafe.docker_compose_manage !== safeConfig.value.docker_compose_manage
    ) {
      safeConfig.value = nextSafe
      safeConfigDirty.value = true
    }
  },
  { flush: 'sync' },
)

watch(
  () => [form.useSavedCredential, form.ssh.host, form.ssh.port, form.ssh.username, form.ssh.auth_method],
  () => {
    probeResult.value = null
    probeError.value = ''
    probedHostKeySha256.value = ''
  },
)

watch(
  () => props.nodeUuid,
  () => {
    listRevision++
    detailRevision++
    progressId.value = ''
    deployMode.value = 'ssh'
    safeConfig.value = createDefaultSafeConfig()
    safeConfigDirty.value = false
    probeResult.value = null
    probeError.value = ''
    probedHostKeySha256.value = ''
    tasks.value = []
    taskPage.value = 1
    taskMaxPage.value = 1
    setSelectedTask(null)
    if (!props.nodeUuid) return
    void initialize()
  },
)

const { markRefreshed } = usePanelRefresh(
  () => { void reloadTaskData() },
  {
    resume: () => {
      if (!streamClient && props.nodeUuid) {
        void ensureStreamClient()
      }
    },
    pause: () => {
      if (streamClient) {
        streamClient.close()
        streamClient = null
      }
    },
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

    <SshCredentialDialog
      v-model="credentialDialogOpen"
      :node-uuid="nodeUuid"
      :initial-credential="savedCredential"
      @saved="handleCredentialSaved"
    />

    <v-dialog v-model="maintenanceDialogOpen" max-width="640">
      <v-card v-if="maintenanceDialogAction" data-testid="node-install-maintenance-dialog">
        <div class="node-install-progress__header">
          <span class="node-install-panel__title">
            <v-icon
              :icon="maintenanceDialogAction === 'uninstall' ? 'mdi-delete-sweep-outline' : 'mdi-refresh-circle'"
              :color="maintenanceDialogAction === 'uninstall' ? 'error' : 'primary'"
              size="18"
            />
            <span>
              {{ maintenanceDialogAction === 'uninstall'
                ? t('node.control.install.maintenance.uninstallTitle')
                : t('node.control.install.maintenance.reinstallTitle') }}
            </span>
          </span>
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            :aria-label="t('common.actions.close')"
            @click="maintenanceDialogOpen = false"
          />
        </div>

        <v-card-text class="d-flex flex-column ga-3 pt-3">
          <v-alert
            :type="maintenanceDialogAction === 'uninstall' ? 'warning' : 'info'"
            variant="tonal"
            density="compact"
          >
            {{ maintenanceDialogAction === 'uninstall'
              ? t('node.control.install.maintenance.uninstallWarning')
              : t('node.control.install.maintenance.reinstallDesc') }}
          </v-alert>

          <v-alert
            v-if="generalErrors.length"
            type="warning"
            variant="tonal"
            density="compact"
            role="alert"
          >
            {{ generalErrors[0] }}
          </v-alert>

          <div class="d-flex align-center justify-space-between flex-wrap ga-2">
            <v-switch
              v-model="form.useSavedCredential"
              color="primary"
              density="compact"
              hide-details
              inset
              :disabled="!hasSavedCredential"
              :label="t('node.control.install.form.useSavedCredential')"
            />
            <span v-if="form.useSavedCredential && hasSavedCredential" class="text-caption node-install-panel__mono text-medium-emphasis">
              {{ savedCredentialEndpoint }}
            </span>
          </div>

          <div v-if="!form.useSavedCredential" class="node-install-form__fields">
            <v-text-field
              v-model="form.ssh.host"
              class="node-install-form__host"
              name="ssh_host"
              variant="outlined"
              density="compact"
              hide-details="auto"
              required
              :error-messages="hostErrors"
              :label="t('node.control.install.form.host')"
              @update:model-value="hostErrors = []"
            />
            <v-text-field
              v-model="form.ssh.port"
              class="node-install-form__port"
              name="ssh_port"
              type="text"
              inputmode="numeric"
              variant="outlined"
              density="compact"
              hide-details="auto"
              required
              :error-messages="portErrors"
              :label="t('node.control.install.form.port')"
              @update:model-value="portErrors = []"
            />
            <v-text-field
              v-model="form.ssh.username"
              class="node-install-form__username"
              name="ssh_username"
              variant="outlined"
              density="compact"
              hide-details="auto"
              required
              :error-messages="usernameErrors"
              :label="t('node.control.install.form.username')"
              @update:model-value="usernameErrors = []"
            />
            <div class="node-install-form__auth-method">
              <div class="node-install-segmented node-install-segmented--full">
                <label
                  v-for="option in authMethodOptions"
                  :key="option.value"
                  class="node-install-segmented__item"
                  :class="{ 'node-install-segmented__item--active': form.ssh.auth_method === option.value }"
                >
                  <input
                    v-model="form.ssh.auth_method"
                    class="node-install-sr-only"
                    type="radio"
                    name="dialog_ssh_auth_method"
                    :value="option.value"
                  />
                  <span>{{ option.title }}</span>
                </label>
              </div>
            </div>
            <v-text-field
              v-if="form.ssh.auth_method === 'password'"
              v-model="form.ssh.password"
              class="node-install-form__secret"
              name="ssh_password"
              :type="showPassword ? 'text' : 'password'"
              variant="outlined"
              density="compact"
              hide-details="auto"
              required
              :error-messages="passwordErrors"
              :label="t('node.control.install.form.password')"
              @update:model-value="passwordErrors = []"
            />
            <v-text-field
              v-if="form.ssh.auth_method === 'private_key'"
              v-model="form.ssh.passphrase"
              class="node-install-form__secret"
              name="ssh_passphrase"
              :type="showPassphrase ? 'text' : 'password'"
              variant="outlined"
              density="compact"
              hide-details="auto"
              :label="t('node.control.install.form.passphrase')"
            />
            <v-textarea
              v-if="form.ssh.auth_method === 'private_key'"
              v-model="form.ssh.private_key"
              class="node-install-form__private-key node-install-form__wide-row"
              name="ssh_private_key"
              variant="outlined"
              density="compact"
              hide-details="auto"
              rows="3"
              required
              :error-messages="privateKeyErrors"
              :label="t('node.control.install.form.privateKey')"
              @update:model-value="privateKeyErrors = []"
            />
          </div>

          <div class="node-install-form__options">
            <div class="node-install-form__option">
              <v-switch
                v-model="form.allowUnknownHost"
                color="primary"
                density="compact"
                hide-details
                inset
                :label="t('node.control.install.form.allowUnknownHost')"
              />
            </div>
            <div class="node-install-form__option">
              <v-switch
                v-model="form.autoElevateRoot"
                color="primary"
                density="compact"
                hide-details
                inset
                :label="t('node.control.install.form.autoElevateRoot')"
              />
            </div>
            <v-text-field
              v-if="showOptionalSudoPassword"
              v-model="form.sudoPassword"
              class="node-install-form__wide-row"
              type="password"
              variant="outlined"
              density="compact"
              hide-details="auto"
              autocomplete="off"
              :label="t('node.control.install.form.sudoPasswordOptional')"
              :hint="t('node.control.install.form.sudoPasswordHint')"
              persistent-hint
            />
            <div v-if="maintenanceDialogAction === 'reinstall'" class="node-install-form__option">
              <v-switch
                v-model="form.enableDocker"
                color="primary"
                density="compact"
                hide-details
                inset
                :label="t('node.control.install.form.enableDocker')"
              />
            </div>
            <div v-if="!form.useSavedCredential && maintenanceDialogAction === 'reinstall'" class="node-install-form__option">
              <v-switch
                v-model="form.saveCredential"
                color="primary"
                density="compact"
                hide-details
                inset
                :label="t('node.control.install.form.saveCredential')"
              />
            </div>
          </div>

          <div class="d-flex justify-end ga-2 pt-2">
            <v-btn variant="text" :disabled="starting" @click="maintenanceDialogOpen = false">
              {{ t('common.actions.cancel') }}
            </v-btn>
            <v-btn
              data-testid="node-install-maintenance-submit"
              :color="maintenanceDialogAction === 'uninstall' ? 'error' : 'primary'"
              variant="flat"
              :loading="starting"
              :disabled="!!activeTask || (form.useSavedCredential && !hasSavedCredential)"
              @click="submitMaintenanceDialog"
            >
              {{ maintenanceDialogAction === 'uninstall'
                ? t('node.control.install.actions.startUninstall')
                : t('node.control.install.actions.startReinstall') }}
            </v-btn>
          </div>
        </v-card-text>
      </v-card>
    </v-dialog>

    <header class="node-install-panel__toolbar">
      <div class="node-install-panel__title">
        <v-icon icon="mdi-cloud-download-outline" size="18" class="node-install-panel__title-icon" />
        <span>{{ t('node.control.tabs.install') }}</span>
      </div>
      <div class="node-install-panel__toolbar-actions">
        <v-btn
          data-testid="node-install-refresh"
          :loading="loading"
          size="small"
          variant="tonal"
          color="primary"
          prepend-icon="mdi-refresh"
          @click="refreshAll"
        >
          {{ t('node.control.install.actions.refresh') }}
        </v-btn>
      </div>
    </header>

    <NodeAgentUpgradeBanner
      :node-uuid="nodeUuid"
      :online="online"
      :agent-version="baseInfo?.agent_version || ''"
      :latest-agent-version="baseInfo?.latest_agent_version || ''"
      :upgrade-available="Boolean(baseInfo?.upgrade_available)"
      :has-saved-credential="hasSavedCredential"
      :node-upgrade-enabled="nodeUpgradeEnabled"
      :os-type="nodeOsType"
      @ssh-task-started="handleUpgradeSshTaskStarted"
      @upgrade-completed="emit('node-version-refresh')"
    />

    <section
      v-if="isInstalledOnline"
      class="node-install-surface node-install-maintenance"
      data-testid="node-install-maintenance-card"
    >
      <div class="node-install-surface__header">
        <div class="node-install-panel__title node-install-panel__title--small">
          <v-icon icon="mdi-wrench-outline" size="16" class="node-install-panel__title-icon" />
          <span>{{ t('node.control.install.maintenance.title') }}</span>
        </div>
        <div v-if="effectiveCanEdit" class="node-install-maintenance__actions">
          <v-btn
            data-testid="node-install-edit-credential"
            size="small"
            variant="tonal"
            color="primary"
            prepend-icon="mdi-key-outline"
            @click="credentialDialogOpen = true"
          >
            {{ t('node.control.install.maintenance.manageCredential') }}
          </v-btn>
          <v-btn
            data-testid="node-install-open-reinstall"
            size="small"
            variant="tonal"
            prepend-icon="mdi-refresh-circle"
            :disabled="!!activeTask"
            @click="openMaintenanceDialog('reinstall')"
          >
            {{ t('node.control.install.maintenance.reinstallAgent') }}
          </v-btn>
          <v-btn
            data-testid="node-install-open-uninstall"
            size="small"
            variant="tonal"
            color="error"
            prepend-icon="mdi-delete-sweep-outline"
            :disabled="!!activeTask"
            @click="openMaintenanceDialog('uninstall')"
          >
            {{ t('node.control.install.maintenance.uninstallAgent') }}
          </v-btn>
        </div>
      </div>

      <v-alert
        v-if="!effectiveCanEdit"
        type="info"
        variant="tonal"
        density="compact"
        data-testid="node-install-readonly-hint"
      >
        {{ t('node.control.install.messages.readOnlySshHint') }}
      </v-alert>

      <div v-if="hasSavedCredential" class="node-install-maintenance__cred">
        <div class="node-install-maintenance__cred-main">
          <v-icon icon="mdi-shield-check-outline" size="16" color="success" />
          <span class="text-caption text-medium-emphasis">{{ t('node.control.install.maintenance.savedCredentialSummary') }}:</span>
          <span class="node-install-panel__mono text-body-2 font-weight-medium">{{ savedCredentialEndpoint }}</span>
          <v-chip size="x-small" variant="tonal" color="primary">
            {{ formatAuthMethod(savedCredential.auth_method) }}
          </v-chip>
          <span v-if="savedCredential.updated_at" class="text-caption text-medium-emphasis node-install-panel__tabular">
            {{ formatDateTime(savedCredential.updated_at) }}
          </span>
        </div>
        <div v-if="effectiveCanEdit" class="d-flex align-center ga-1">
          <v-btn
            v-if="savedCredential.host_key_sha256"
            type="button"
            icon="mdi-content-copy"
            variant="text"
            size="x-small"
            :title="t('node.control.install.credential.fingerprint')"
            :aria-label="t('common.actions.copy')"
            @click="copyFingerprint"
          />
          <v-btn
            data-testid="node-install-test-credential"
            icon="mdi-lan-connect"
            color="primary"
            :title="t('node.control.install.credential.testButton')"
            :aria-label="t('node.control.install.credential.testButton')"
            variant="text"
            size="x-small"
            :loading="testingCredential"
            @click="testSavedCredential"
          />
          <v-btn
            data-testid="node-install-delete-credential"
            icon="mdi-delete-outline"
            color="error"
            :title="t('common.actions.delete')"
            :aria-label="t('common.actions.delete')"
            variant="text"
            size="x-small"
            :loading="deletingCredential"
            @click="deleteCredential"
          />
        </div>
      </div>
      <div v-else class="node-install-empty">
        <v-icon icon="mdi-key-remove" size="16" />
        <span>{{ t('node.control.install.maintenance.noSavedCredential') }}</span>
      </div>
    </section>

    <div v-else class="node-install-offline-shell">
      <div class="node-install-mode-bar" data-testid="node-install-mode-switch">
        <div class="node-install-segmented">
          <label
            class="node-install-segmented__item"
            :class="{ 'node-install-segmented__item--active': deployMode === 'ssh' }"
            data-testid="node-install-mode-ssh"
          >
            <input
              v-model="deployMode"
              class="node-install-sr-only"
              type="radio"
              name="node_install_deploy_mode"
              value="ssh"
            />
            <span>{{ t('node.control.install.wizard.manual.modeSsh') }}</span>
          </label>
          <label
            class="node-install-segmented__item"
            :class="{ 'node-install-segmented__item--active': deployMode === 'manual' }"
            data-testid="node-install-mode-manual"
          >
            <input
              v-model="deployMode"
              class="node-install-sr-only"
              type="radio"
              name="node_install_deploy_mode"
              value="manual"
            />
            <span>{{ t('node.control.install.wizard.manual.modeManual') }}</span>
          </label>
        </div>
      </div>

      <section
        v-if="deployMode === 'manual'"
        class="node-install-surface"
        data-testid="node-install-manual-guide"
      >
        <ManualDeployGuide
          :node-uuid="nodeUuid"
          :node-name="baseInfo?.node_name || ''"
          :initial-safe-config="safeConfig"
          :require-otp="true"
          :can-view-credentials="effectiveCanViewCredentials"
        />
      </section>

      <div v-else class="node-install-workspace">
      <form
        ref="formShellRef"
        class="node-install-surface node-install-form"
        data-testid="node-install-form-shell"
        aria-labelledby="node-install-form-heading"
        novalidate
        @submit.prevent="handleStartClick"
      >
        <div class="node-install-surface__header">
          <div id="node-install-form-heading" class="node-install-panel__title node-install-panel__title--small">
            <v-icon icon="mdi-tune-variant" size="16" class="node-install-panel__title-icon" />
            <span>{{ t('node.control.install.sections.form') }}</span>
          </div>
          <v-switch
            v-model="form.useSavedCredential"
            class="node-install-form__saved-switch"
            color="primary"
            density="compact"
            hide-details
            inset
            :disabled="!hasSavedCredential"
            :label="t('node.control.install.form.useSavedCredential')"
          />
        </div>

        <v-alert
          v-if="!effectiveCanEdit"
          type="info"
          variant="tonal"
          density="compact"
          data-testid="node-install-readonly-hint"
        >
          {{ t('node.control.install.messages.readOnlySshHint') }}
        </v-alert>

        <v-alert
          v-if="generalErrors.length"
          type="warning"
          variant="tonal"
          density="compact"
          role="alert"
        >
          {{ generalErrors[0] }}
        </v-alert>

        <div class="node-install-form__primary-row" data-testid="node-install-primary-row">
          <span class="node-install-form__row-label">{{ t('node.control.install.form.action') }}</span>
          <fieldset class="node-install-fieldset">
            <legend class="node-install-sr-only">{{ t('node.control.install.form.action') }}</legend>
            <div class="node-install-segmented">
              <label
                v-for="option in actionOptions"
                :key="option.value"
                class="node-install-segmented__item"
                :class="{
                  'node-install-segmented__item--active': form.action === option.value,
                  'node-install-segmented__item--danger': form.action === option.value && option.value === 'uninstall',
                }"
              >
                <input
                  v-model="form.action"
                  class="node-install-sr-only"
                  type="radio"
                  name="install_action"
                  :value="option.value"
                />
                <span>{{ option.title }}</span>
              </label>
            </div>
          </fieldset>
        </div>

        <div
          v-if="form.useSavedCredential && hasSavedCredential"
          class="node-install-form__saved-banner"
        >
          <v-icon icon="mdi-shield-check-outline" size="16" color="primary" />
          <span class="node-install-panel__mono">{{ savedCredentialEndpoint }}</span>
          <v-chip size="x-small" variant="tonal" color="primary">
            {{ formatAuthMethod(savedCredential.auth_method) }}
          </v-chip>
        </div>

        <div
          v-if="!form.useSavedCredential"
          class="node-install-form__fields"
          data-testid="node-install-ssh-fields"
        >
          <v-text-field
            v-model="form.ssh.host"
            class="node-install-form__host"
            name="ssh_host"
            variant="outlined"
            density="compact"
            hide-details="auto"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            enterkeyhint="next"
            required
            :error-messages="hostErrors"
            :label="t('node.control.install.form.host')"
            @update:model-value="hostErrors = []"
          />
          <v-text-field
            v-model="form.ssh.port"
            class="node-install-form__port"
            name="ssh_port"
            type="text"
            inputmode="numeric"
            variant="outlined"
            density="compact"
            hide-details="auto"
            enterkeyhint="next"
            required
            :error-messages="portErrors"
            :label="t('node.control.install.form.port')"
            @update:model-value="portErrors = []"
          />
          <v-text-field
            v-model="form.ssh.username"
            class="node-install-form__username"
            name="ssh_username"
            variant="outlined"
            density="compact"
            hide-details="auto"
            autocomplete="username"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            enterkeyhint="next"
            required
            :error-messages="usernameErrors"
            :label="t('node.control.install.form.username')"
            @update:model-value="usernameErrors = []"
          />

          <div class="node-install-form__auth-method">
            <fieldset class="node-install-fieldset">
              <legend class="node-install-sr-only">{{ t('node.control.install.form.authMethod') }}</legend>
              <div class="node-install-segmented node-install-segmented--full">
                <label
                  v-for="option in authMethodOptions"
                  :key="option.value"
                  class="node-install-segmented__item"
                  :class="{ 'node-install-segmented__item--active': form.ssh.auth_method === option.value }"
                >
                  <input
                    v-model="form.ssh.auth_method"
                    class="node-install-sr-only"
                    type="radio"
                    name="ssh_auth_method"
                    :value="option.value"
                  />
                  <span>{{ option.title }}</span>
                </label>
              </div>
            </fieldset>
            <div v-if="authMethodErrors.length" class="node-install-form__field-error" role="alert">
              {{ authMethodErrors[0] }}
            </div>
          </div>

          <v-text-field
            v-if="form.ssh.auth_method === 'password'"
            v-model="form.ssh.password"
            class="node-install-form__secret"
            name="ssh_password"
            :type="showPassword ? 'text' : 'password'"
            variant="outlined"
            density="compact"
            hide-details="auto"
            autocomplete="current-password"
            enterkeyhint="done"
            required
            :error-messages="passwordErrors"
            :label="t('node.control.install.form.password')"
            @update:model-value="passwordErrors = []"
          >
            <template #append-inner>
              <button
                type="button"
                class="node-install-icon-toggle"
                :aria-pressed="showPassword"
                :aria-label="t('node.control.install.form.password')"
                @click="showPassword = !showPassword"
              >
                <v-icon :icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" size="18" />
              </button>
            </template>
          </v-text-field>

          <v-text-field
            v-if="form.ssh.auth_method === 'private_key'"
            v-model="form.ssh.passphrase"
            class="node-install-form__secret"
            data-testid="node-install-passphrase-field"
            name="ssh_passphrase"
            :type="showPassphrase ? 'text' : 'password'"
            variant="outlined"
            density="compact"
            hide-details="auto"
            enterkeyhint="next"
            :label="t('node.control.install.form.passphrase')"
          >
            <template #append-inner>
              <button
                type="button"
                class="node-install-icon-toggle"
                :aria-pressed="showPassphrase"
                :aria-label="t('node.control.install.form.passphrase')"
                @click="showPassphrase = !showPassphrase"
              >
                <v-icon :icon="showPassphrase ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" size="18" />
              </button>
            </template>
          </v-text-field>

          <div
            v-if="form.ssh.auth_method === 'private_key'"
            class="node-install-form__private-key-row node-install-form__wide-row"
            data-testid="node-install-private-key-row"
          >
            <div class="node-install-form__private-key-tools">
              <v-btn
                type="button"
                data-testid="node-install-import-private-key"
                variant="tonal"
                size="x-small"
                prepend-icon="mdi-file-key-outline"
                @click="openPrivateKeyFilePicker"
              >
                {{ t('node.control.install.actions.importPrivateKey') }}
              </v-btn>
              <input
                ref="privateKeyFileInput"
                data-testid="node-install-private-key-file"
                class="node-install-sr-only"
                type="file"
                @change="importPrivateKeyFile"
              />
            </div>
            <v-textarea
              v-model="form.ssh.private_key"
              class="node-install-form__private-key"
              data-testid="node-install-private-key-textarea"
              name="ssh_private_key"
              variant="outlined"
              density="compact"
              hide-details="auto"
              rows="3"
              required
              :error-messages="privateKeyErrors"
              :label="t('node.control.install.form.privateKey')"
              @update:model-value="privateKeyErrors = []"
            />
          </div>
        </div>

        <SafeConfigSelector
          v-if="form.action !== 'uninstall'"
          :model-value="safeConfig"
          compact
          @update:model-value="handleSafeConfigUpdate"
          @preset-change="handleSafePresetChange"
        />

        <div class="node-install-form__action-row" data-testid="node-install-action-row">
          <div class="node-install-form__options">
            <div class="node-install-form__option">
              <v-switch
                v-model="form.allowUnknownHost"
                data-testid="node-install-allow-unknown-host"
                class="node-install-form__switch"
                color="primary"
                density="compact"
                hide-details
                inset
                :disabled="!form.useSavedCredential && Boolean(probedHostKeySha256)"
                :label="t('node.control.install.form.allowUnknownHost')"
              />
            </div>
            <div class="node-install-form__option">
              <v-switch
                v-model="form.autoElevateRoot"
                class="node-install-form__switch"
                color="primary"
                density="compact"
                hide-details
                inset
                :label="t('node.control.install.form.autoElevateRoot')"
              />
              <span class="node-install-form__option-hint">
                {{ t('node.control.install.form.autoElevateRootHint') }}
              </span>
            </div>
            <div v-if="showOptionalSudoPassword" class="node-install-form__option node-install-form__option--wide">
              <v-text-field
                v-model="form.sudoPassword"
                type="password"
                variant="outlined"
                density="compact"
                hide-details="auto"
                autocomplete="off"
                :label="t('node.control.install.form.sudoPasswordOptional')"
                :hint="t('node.control.install.form.sudoPasswordHint')"
                persistent-hint
              />
            </div>
            <div v-if="!form.useSavedCredential" class="node-install-form__option">
              <v-switch
                v-model="form.saveCredential"
                data-testid="node-install-save-credential"
                class="node-install-form__switch"
                color="primary"
                density="compact"
                hide-details
                inset
                :label="t('node.control.install.form.saveCredential')"
              />
            </div>
            <div v-if="form.action !== 'uninstall'" class="node-install-form__option">
              <v-switch
                v-model="form.enableDocker"
                data-testid="node-install-enable-docker"
                class="node-install-form__switch"
                color="primary"
                density="compact"
                hide-details
                inset
                :label="t('node.control.install.form.enableDocker')"
              />
            </div>
            <div v-if="canProvisionSshKey" class="node-install-form__option node-install-form__option--wide">
              <v-switch
                v-model="form.provisionSshKey"
                data-testid="node-install-provision-ssh-key"
                class="node-install-form__switch"
                color="primary"
                density="compact"
                hide-details
                inset
                :disabled="!form.useSavedCredential && !form.saveCredential"
                :label="t('node.control.install.form.provisionSshKey')"
              />
            </div>
          </div>

          <div v-if="!form.useSavedCredential && (probeResult || probeError)" class="node-install-form__probe-status" data-testid="node-install-probe-status">
            <template v-if="probeResult">
              <v-chip size="x-small" color="success" variant="tonal" prepend-icon="mdi-check-circle-outline">
                {{ probeResult.os }}/{{ probeResult.arch }}
              </v-chip>
              <v-chip
                v-if="probePrivilegeMeta"
                size="x-small"
                :color="probePrivilegeMeta.color"
                variant="tonal"
              >
                {{ probePrivilegeMeta.label }}
              </v-chip>
              <v-chip
                v-if="probedHostKeySha256"
                size="x-small"
                color="info"
                variant="tonal"
                closable
                prepend-icon="mdi-fingerprint"
                :title="probedHostKeySha256"
                @click:close="clearProbedFingerprint"
              >
                {{ t('node.control.install.wizard.probe.pinnedFingerprint') }}
              </v-chip>
              <v-chip
                v-if="!probeResult.artifact_available"
                size="x-small"
                color="warning"
                variant="tonal"
                prepend-icon="mdi-package-variant-remove"
              >
                {{ t('node.control.install.wizard.probe.artifactMissing') }}
              </v-chip>
            </template>
            <span v-else-if="probeError" class="node-install-form__probe-error" role="alert">
              {{ probeError }}
            </span>
          </div>

          <div class="node-install-form__submit-bar">
            <v-btn
              v-if="effectiveCanEdit && !form.useSavedCredential"
              type="button"
              data-testid="node-install-probe-btn"
              variant="tonal"
              color="primary"
              prepend-icon="mdi-lan-connect"
              :loading="probing"
              :disabled="starting"
              @click="runSshProbe"
            >
              {{ probing ? t('node.control.install.wizard.probe.testing') : t('node.control.install.wizard.probe.button') }}
            </v-btn>
            <v-btn
              v-if="effectiveCanEdit"
              type="submit"
              data-testid="node-install-start"
              :color="form.action === 'uninstall' ? 'error' : 'primary'"
              variant="flat"
              :prepend-icon="form.action === 'uninstall' ? 'mdi-delete-sweep-outline' : 'mdi-rocket-launch-outline'"
              :loading="starting"
              :disabled="!!activeTask || (form.useSavedCredential && !hasSavedCredential)"
              @click="handleStartClick"
            >
              {{ startButtonLabel }}
            </v-btn>
          </div>
        </div>
      </form>

      <aside
        class="node-install-surface node-install-credential"
        :class="{ 'node-install-credential--active': form.useSavedCredential && hasSavedCredential }"
      >
        <div class="node-install-surface__header">
          <div class="node-install-panel__title node-install-panel__title--small">
            <v-icon icon="mdi-key-outline" size="16" class="node-install-panel__title-icon" />
            <span>{{ t('node.control.install.sections.credential') }}</span>
          </div>
          <div class="d-flex align-center ga-1">
            <v-btn
              v-if="hasSavedCredential && effectiveCanEdit"
              data-testid="node-install-test-credential"
              icon="mdi-lan-connect"
              color="primary"
              :title="t('node.control.install.credential.testButton')"
              :aria-label="t('node.control.install.credential.testButton')"
              variant="text"
              size="small"
              :loading="testingCredential"
              @click="testSavedCredential"
            />
            <v-btn
              v-if="effectiveCanEdit"
              data-testid="node-install-edit-credential"
              :icon="hasSavedCredential ? 'mdi-pencil-outline' : 'mdi-plus'"
              color="primary"
              :title="t('node.control.install.credential.editTitle')"
              :aria-label="t('node.control.install.credential.editTitle')"
              variant="text"
              size="small"
              @click="credentialDialogOpen = true"
            />
            <v-btn
              v-if="hasSavedCredential && effectiveCanEdit"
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
        </div>

        <div
          v-if="!hasSavedCredential"
          class="node-install-empty node-install-credential__empty"
        >
          <v-icon icon="mdi-information-outline" size="18" />
          <span>{{ t('node.control.install.credential.empty') }}</span>
        </div>

        <dl v-else class="node-install-credential__list">
          <div class="node-install-credential__item">
            <dt>{{ t('node.control.install.credential.host') }}</dt>
            <dd class="node-install-panel__mono">{{ savedCredential.host || '--' }}</dd>
          </div>
          <div class="node-install-credential__item">
            <dt>{{ t('node.control.install.credential.port') }}</dt>
            <dd class="node-install-panel__mono node-install-panel__tabular">{{ savedCredential.port || '--' }}</dd>
          </div>
          <div class="node-install-credential__item">
            <dt>{{ t('node.control.install.credential.username') }}</dt>
            <dd class="node-install-panel__mono">{{ savedCredential.username || '--' }}</dd>
          </div>
          <div class="node-install-credential__item">
            <dt>{{ t('node.control.install.credential.authMethod') }}</dt>
            <dd>
              <v-chip size="x-small" variant="tonal" color="primary">
                {{ formatAuthMethod(savedCredential.auth_method) }}
              </v-chip>
            </dd>
          </div>
          <div class="node-install-credential__item node-install-credential__item--wide">
            <dt>{{ t('node.control.install.credential.fingerprint') }}</dt>
            <dd class="node-install-credential__fingerprint">
              <span
                class="node-install-ellipsis node-install-panel__mono"
                :title="savedCredential.host_key_sha256 || ''"
              >
                {{ savedCredential.host_key_sha256 || '--' }}
              </span>
              <v-btn
                v-if="savedCredential.host_key_sha256"
                type="button"
                icon="mdi-content-copy"
                variant="text"
                size="x-small"
                :title="t('common.actions.copy')"
                :aria-label="t('common.actions.copy')"
                @click="copyFingerprint"
              />
            </dd>
          </div>
          <div class="node-install-credential__item node-install-credential__item--wide">
            <dt>{{ t('node.control.install.credential.updatedAt') }}</dt>
            <dd class="node-install-panel__tabular">{{ formatDateTime(savedCredential.updated_at) }}</dd>
          </div>
        </dl>
      </aside>
      </div>
    </div>

    <section class="node-install-surface node-install-block">
      <div class="node-install-block__header">
        <div id="node-install-tasks-heading" class="node-install-panel__title node-install-panel__title--small">
          <v-icon icon="mdi-format-list-bulleted" size="16" class="node-install-panel__title-icon" />
          <span>{{ isInstalledOnline ? t('node.control.install.maintenance.historyTitle') : t('node.control.install.sections.tasks') }}</span>
          <span v-if="tasks.length" class="node-install-detail__log-count">{{ tasks.length }}</span>
        </div>
        <span v-if="streamFailed" class="text-error text-caption" role="status">{{ t('node.control.install.stream.failed') }}</span>
      </div>

      <div
        v-if="activeTask"
        class="node-install-active-task"
      >
        <div class="node-install-active-task__header">
          <div class="node-install-active-task__progress-meta">
            <span class="node-install-active-task__message">
              {{ activeTask.error_message || (liveLogs.at(-1)?.step ? formatStepLabel(liveLogs.at(-1)?.step) : t('node.control.install.wizard.steps.progress')) }}
            </span>
          </div>
          <v-btn
            v-if="isRunningStatus(activeTask.status) && effectiveCanEdit"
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
        <v-progress-linear
          :indeterminate="!activeTask.progress || !(activeTask.progress.total && activeTask.progress.total > 0)"
          :model-value="activeTask.progress && activeTask.progress.total ? Math.min(100, Math.round(((activeTask.progress.current || 0) / activeTask.progress.total) * 100)) : 0"
          :color="taskStatusColor(activeTask.status)"
          height="6"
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

      <div
        v-if="tasks.length"
        tabindex="0"
        role="region"
        aria-labelledby="node-install-tasks-heading"
        class="node-install-table-wrap"
        :style="taskTableLabels"
      >
        <v-table density="compact" class="node-install-table node-install-table--tasks">
          <colgroup>
            <col class="node-install-col--time" />
            <col class="node-install-col--action" />
            <col class="node-install-col--status" />
            <col class="node-install-col--target" />
            <col class="node-install-col--result" />
            <col class="node-install-col--actions" />
          </colgroup>
          <thead>
            <tr>
              <th>{{ t('node.control.install.tasks.fields.time') }}</th>
              <th>{{ t('node.control.install.tasks.fields.action') }}</th>
              <th>{{ t('node.control.install.tasks.fields.status') }}</th>
              <th>{{ t('node.control.install.tasks.fields.target') }}</th>
              <th>{{ t('node.control.install.tasks.fields.result') }}</th>
              <th class="node-install-table__th-actions">{{ t('node.control.install.tasks.fields.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="task in tasks"
              :key="task.task_id"
              class="node-install-table__row"
              :class="{ 'node-install-table__row--selected': selectedTaskId === task.task_id }"
              @click="selectTask(task)"
            >
              <td class="node-install-cell--time node-install-panel__tabular">
                {{ formatDateTime(task.created_at as string | null) }}
              </td>
              <td class="node-install-cell--action">
                <v-chip size="small" variant="tonal" color="primary">{{ formatAction(task.action) }}</v-chip>
              </td>
              <td class="node-install-cell--status">
                <v-chip size="small" variant="tonal" :color="taskStatusColor(task.status)">
                  <v-icon v-if="taskStatusIcon(task.status)" :icon="taskStatusIcon(task.status)" size="13" class="mr-1" />
                  {{ formatStatus(task.status) }}
                </v-chip>
              </td>
              <td class="node-install-cell--target node-install-panel__mono" :title="task.target_host || ''">
                <span class="node-install-ellipsis">{{ task.target_host || '--' }}</span>
              </td>
              <td
                class="node-install-cell--result"
                :title="task.error_message || task.target_os || ''"
              >
                <span
                  class="node-install-ellipsis"
                  :class="{ 'node-install-cell--error': Boolean(task.error_message) }"
                >
                  {{ task.error_message || task.target_os || '--' }}
                </span>
              </td>
              <td class="node-install-cell--actions">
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
                    @click="selectTask(task, true)"
                  />
                  <v-btn
                    v-if="isRunningStatus(task.status) && effectiveCanEdit"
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
        <div v-if="taskMaxPage > 1" class="d-flex justify-center pt-2">
          <v-pagination
            v-model="taskPage"
            :length="taskMaxPage"
            :total-visible="5"
            density="compact"
            data-testid="node-install-task-pagination"
            @update:model-value="handleTaskPageChange"
          />
        </div>
      </div>

      <section v-if="selectedTask" ref="detailSectionRef" class="node-install-detail">
        <div class="node-install-detail__header">
          <div class="node-install-detail__heading">
            <div class="node-install-panel__title node-install-panel__title--small">
              <v-icon icon="mdi-text-box-outline" size="16" class="node-install-panel__title-icon" />
              <span>{{ t('node.control.install.tasks.detail') }}</span>
            </div>
            <v-chip size="x-small" variant="tonal" color="primary">
              {{ formatAction(selectedTask.action) }}
            </v-chip>
            <v-chip size="x-small" variant="tonal" :color="taskStatusColor(selectedTask.status)">
              {{ formatStatus(selectedTask.status) }}
            </v-chip>
            <span class="node-install-detail__id node-install-panel__mono" :title="selectedTask.task_id">
              {{ selectedTask.task_id }}
            </span>
          </div>
        </div>

        <v-skeleton-loader
          v-if="taskDetailLoading"
          type="list-item-three-line"
        />
        <template v-else>
          <dl class="node-install-detail__meta">
            <div class="node-install-detail__meta-item">
              <dt>{{ t('node.control.install.tasks.fields.platform') }}</dt>
              <dd>{{ selectedTask.target_os || '--' }} / {{ selectedTask.target_arch || '--' }}</dd>
            </div>
            <div class="node-install-detail__meta-item">
              <dt>{{ t('node.control.install.tasks.fields.worker') }}</dt>
              <dd class="node-install-panel__mono">{{ selectedTask.worker_task_id || '--' }}</dd>
            </div>
            <div class="node-install-detail__meta-item">
              <dt>{{ t('node.control.install.tasks.fields.updated') }}</dt>
              <dd class="node-install-panel__tabular">
                {{ formatDateTime(selectedTask.finished_at || selectedTask.started_at || selectedTask.created_at) }}
              </dd>
            </div>
          </dl>

          <v-alert
            v-if="selectedTask.error_message"
            type="error"
            variant="tonal"
            density="compact"
          >
            {{ selectedTask.error_message }}
          </v-alert>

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
  container: install-panel / inline-size;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-inline-size: 0;
}

.node-install-sr-only {
  position: absolute;
  clip-path: inset(50%);
  overflow: hidden;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  white-space: nowrap;
}

.node-install-ellipsis {
  display: block;
  min-inline-size: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.node-install-panel__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-inline-size: 0;
  padding: 0 2px;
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
  color: rgb(var(--v-theme-on-surface));
  font-size: 14px;
  font-weight: 700;
  line-height: 1.35;
}

.node-install-panel__title--small {
  font-size: 13.5px;
}

.node-install-panel__title-icon {
  color: rgb(var(--v-theme-primary));
  opacity: 0.9;
}

.node-install-panel__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}

.node-install-panel__tabular {
  font-variant-numeric: tabular-nums;
}

.node-install-surface {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-inline-size: 0;
  padding: 14px 16px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.node-install-surface__header,
.node-install-block__header,
.node-install-detail__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-inline-size: 0;
  flex-wrap: wrap;
}

.node-install-offline-shell {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-inline-size: 0;
}

.node-install-mode-bar {
  display: flex;
  align-items: center;
  justify-content: flex-start;
}

.node-install-form__probe-status {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.node-install-form__probe-error {
  color: rgb(var(--v-theme-error));
  font-size: 12.5px;
  line-height: 1.4;
}

.node-install-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  align-items: start;
  min-inline-size: 0;
}

.node-install-maintenance__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.node-install-maintenance__cred {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.node-install-maintenance__cred-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-inline-size: 0;
}

@container install-panel (inline-size >= 740px) {
  .node-install-workspace {
    grid-template-columns: minmax(0, 1.55fr) minmax(248px, 0.85fr);
  }
}

.node-install-form__saved-switch {
  flex: 0 0 auto;
}

.node-install-form__primary-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.node-install-form__row-label {
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}

.node-install-fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  min-inline-size: 0;
}

.node-install-segmented {
  display: inline-grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  align-items: stretch;
  gap: 3px;
  padding: 3px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  block-size: 36px;
  box-sizing: border-box;
}

.node-install-segmented--full {
  display: grid;
  inline-size: 100%;
  block-size: 40px;
}

.node-install-segmented__item {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  block-size: 100%;
  padding: 0 14px;
  border-radius: 6px;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
}

.node-install-segmented__item:hover {
  color: rgb(var(--v-theme-on-surface));
}

.node-install-segmented__item:has(input:focus-visible) {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 1px;
}

.node-install-segmented__item--active {
  background: rgba(var(--v-theme-primary), 0.18);
  color: rgb(var(--v-theme-primary));
}

.node-install-segmented__item--danger {
  background: rgba(var(--v-theme-error), 0.18);
  color: rgb(var(--v-theme-error));
}

.node-install-form__saved-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-theme-primary), 0.25);
  background: rgba(var(--v-theme-primary), 0.06);
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.88);
}

.node-install-form__fields {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}

.node-install-form__host {
  grid-column: span 6;
}

.node-install-form__port {
  grid-column: span 2;
}

.node-install-form__username {
  grid-column: span 4;
}

.node-install-form__auth-method {
  grid-column: span 4;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-inline-size: 0;
}

.node-install-form__secret {
  grid-column: span 8;
}

.node-install-form__wide-row {
  grid-column: 1 / -1;
}

.node-install-form__field-error {
  color: rgb(var(--v-theme-error));
  font-size: 12px;
  line-height: 1.3;
  padding-inline-start: 4px;
}

.node-install-icon-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.56);
  cursor: pointer;
}

.node-install-icon-toggle:hover {
  color: rgb(var(--v-theme-on-surface));
}

.node-install-icon-toggle:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 1px;
}

.node-install-form__private-key-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.node-install-form__private-key-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.node-install-form__private-key :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 12.5px;
}

.node-install-form__action-row {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.node-install-form__options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  padding-top: 10px;
  border-top: 1px solid rgba(var(--v-border-color), 0.08);
}

.node-install-form__option {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-inline-size: 0;
}

.node-install-form__option--wide {
  grid-column: 1 / -1;
}

.node-install-form__option-hint {
  padding-inline-start: 56px;
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 11.5px;
  line-height: 1.35;
}

.node-install-form__switch {
  min-inline-size: 0;
}

.node-install-form__submit-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid rgba(var(--v-border-color), 0.08);
}

.node-install-form :deep(.v-field) {
  border-radius: 8px;
}

.node-install-form :deep(.v-select),
.node-install-form :deep(.v-text-field),
.node-install-form :deep(.v-textarea) {
  min-inline-size: 0;
}

.node-install-credential {
}

.node-install-credential--active {
  border-color: rgba(var(--v-theme-primary), 0.48);
}

.node-install-credential__empty {
  min-block-size: 64px;
  justify-content: center;
}

.node-install-credential__list {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(72px, 0.75fr);
  gap: 10px 10px;
  margin: 0;
}

.node-install-credential__item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-inline-size: 0;
  padding: 6px 8px;
  border-radius: 7px;
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.node-install-credential__item--wide {
  grid-column: 1 / -1;
}

.node-install-credential__item dt {
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 11.5px;
  line-height: 1.3;
}

.node-install-credential__item dd {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.9);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.4;
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.node-install-credential__fingerprint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.node-install-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  min-block-size: 36px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 13px;
  line-height: 1.45;
}

.node-install-table-wrap {
  container: tasks-table / inline-size;
  overflow: auto;
  max-inline-size: 100%;
  max-block-size: 270px;
  border: 1px solid rgba(var(--v-border-color), 0.1);
  border-radius: 8px;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

.node-install-table-wrap:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.node-install-table {
  inline-size: 100%;
  background: transparent !important;
}

.node-install-table--tasks :deep(table) {
  table-layout: fixed;
  inline-size: 100%;
  border-collapse: separate;
  border-spacing: 0;
}

.node-install-col--time {
  inline-size: 152px;
}

.node-install-col--action {
  inline-size: 72px;
}

.node-install-col--status {
  inline-size: 98px;
}

.node-install-col--target {
  inline-size: 148px;
}

.node-install-col--result {
  inline-size: auto;
}

.node-install-col--actions {
  inline-size: 96px;
}

.node-install-table :deep(thead th) {
  position: sticky;
  inset-block-start: 0;
  z-index: 1;
  background: rgb(var(--v-theme-surface));
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 700;
  text-align: start;
  white-space: nowrap;
  padding: 8px 10px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}

.node-install-table :deep(td) {
  padding: 8px 10px;
  font-size: 13px;
  vertical-align: middle;
}

.node-install-table :deep(tr + tr td) {
  border-top: 1px solid rgba(var(--v-border-color), 0.06);
}

.node-install-table__th-actions {
  text-align: end !important;
}

.node-install-table__row {
  cursor: pointer;
}

.node-install-table__row:hover {
  background: rgba(var(--v-theme-on-surface), 0.035);
}

.node-install-table__row--selected {
  background: rgba(var(--v-theme-primary), 0.08);
}

.node-install-table__row--selected :deep(td:first-child) {
  box-shadow: inset 3px 0 0 rgb(var(--v-theme-primary));
}

.node-install-cell--time,
.node-install-cell--action,
.node-install-cell--status,
.node-install-cell--actions {
  white-space: nowrap;
}

.node-install-cell--error {
  color: rgb(var(--v-theme-error));
}

.node-install-table__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
}

.node-install-live-logs {
  padding: 8px 12px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.045);
  font: 12px/1.6 ui-monospace, monospace;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  max-block-size: 140px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

.node-install-live-logs time {
  margin-inline-end: 8px;
  opacity: 0.7;
}

.node-install-active-task {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-theme-primary), 0.28);
  background: rgba(var(--v-theme-primary), 0.04);
}

.node-install-active-task__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.node-install-active-task__progress-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  min-inline-size: 0;
  font-size: 12.5px;
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.node-install-active-task__message {
  color: rgba(var(--v-theme-on-surface), 0.88);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
}

.node-install-detail {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
}

.node-install-detail__heading {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-inline-size: 0;
}

.node-install-detail__id {
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 11.5px;
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.node-install-detail__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  margin: 0;
  padding: 8px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-border-color), 0.08);
}

.node-install-detail__meta-item {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-inline-size: 0;
  font-size: 12.5px;
}

.node-install-detail__meta-item dt {
  color: rgba(var(--v-theme-on-surface), 0.54);
  white-space: nowrap;
}

.node-install-detail__meta-item dd {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.88);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.node-install-detail__logs {
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  background: rgba(var(--v-theme-on-surface), 0.03);
  overflow: hidden;
}

.node-install-detail__logs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.node-install-detail__log-count {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.64);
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
  max-block-size: 260px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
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
  min-inline-size: 84px;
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
  min-inline-size: 0;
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

@container install-panel (inline-size < 640px) {
  .node-install-form__fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .node-install-form__host,
  .node-install-form__auth-method,
  .node-install-form__secret,
  .node-install-form__wide-row {
    grid-column: 1 / -1;
  }

  .node-install-form__port,
  .node-install-form__username {
    grid-column: span 1;
  }

  .node-install-form__options {
    grid-template-columns: 1fr;
  }

  .node-install-form__submit-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .node-install-form__submit-bar :deep(.v-btn) {
    inline-size: 100%;
  }

  .node-install-detail__log-item {
    flex-wrap: wrap;
    gap: 4px 8px;
  }

  .node-install-detail__log-message {
    flex: 1 0 100%;
    order: 3;
  }

  .node-install-table-wrap {
    max-block-size: none;
    border: 0;
    overflow: visible;
  }
}

@container tasks-table (inline-size < 640px) {
  .node-install-table--tasks :deep(.v-table__wrapper) {
    overflow: visible !important;
  }

  .node-install-table--tasks :deep(table),
  .node-install-table--tasks :deep(thead),
  .node-install-table--tasks :deep(tbody),
  .node-install-table--tasks :deep(tr),
  .node-install-table--tasks :deep(td) {
    display: block;
  }

  .node-install-table--tasks :deep(colgroup),
  .node-install-table--tasks :deep(thead) {
    display: none;
  }

  .node-install-table--tasks :deep(tbody) {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .node-install-table--tasks :deep(tr) {
    padding: 8px 12px;
    border: 1px solid rgba(var(--v-border-color), 0.14);
    border-radius: 8px;
    background: rgba(var(--v-theme-on-surface), 0.02);
  }

  .node-install-table--tasks :deep(tr.node-install-table__row--selected) {
    border-color: rgba(var(--v-theme-primary), 0.45);
    box-shadow: inset 3px 0 0 rgb(var(--v-theme-primary));
  }

  .node-install-table--tasks :deep(tr.node-install-table__row--selected td:first-child) {
    box-shadow: none;
  }

  .node-install-table--tasks :deep(td) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    block-size: auto !important;
    padding: 4px 0 !important;
    border-top: 0 !important;
    border-bottom: 0 !important;
    white-space: normal;
  }

  .node-install-table--tasks :deep(td::before) {
    color: rgba(var(--v-theme-on-surface), 0.54);
    font-size: 11.5px;
    font-weight: 600;
    flex-shrink: 0;
  }

  .node-install-table--tasks :deep(td.node-install-cell--time::before) {
    content: var(--label-time);
  }

  .node-install-table--tasks :deep(td.node-install-cell--action::before) {
    content: var(--label-action);
  }

  .node-install-table--tasks :deep(td.node-install-cell--status::before) {
    content: var(--label-status);
  }

  .node-install-table--tasks :deep(td.node-install-cell--target::before) {
    content: var(--label-target);
  }

  .node-install-table--tasks :deep(td.node-install-cell--result::before) {
    content: var(--label-result);
  }

  .node-install-table--tasks :deep(td.node-install-cell--actions::before) {
    content: var(--label-actions);
  }
}
</style>
