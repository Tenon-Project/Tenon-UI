<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useWebsiteSettingStore } from '@/store/webSiteSetting'
import { hasPermission } from '@/shared/session/user'
import StepNodeInfoSingle, { type SingleNodeDraft } from '@/components/dialogs/node/wizard/StepNodeInfoSingle.vue'
import StepNodeInfoBatch from '@/components/dialogs/node/wizard/StepNodeInfoBatch.vue'
import StepDeployConfig from '@/components/dialogs/node/wizard/StepDeployConfig.vue'
import BatchInstallBoard from '@/components/dialogs/node/wizard/BatchInstallBoard.vue'
import ManualDeployGuide from '@/components/dialogs/node/wizard/ManualDeployGuide.vue'
import InstallProgressPanel from '@/components/nodeControl/InstallProgressPanel.vue'
import {
  createDefaultSshDraft,
  type BatchInstallTaskRow,
  type BatchNodeDraft,
  type DeployStrategy,
  type ManualPlatformKey,
  type SshConnectionDraft,
  type WizardAddMode,
} from '@/components/dialogs/node/wizard/types'
import {
  createDefaultSafeConfig,
  downloadNodeConfigPack,
  type NodeSafeConfig,
} from '@/scripts/node/nodeConfig'
import validate from '@/scripts/utils/validate'
import nodeManager, { saveImportNodesApi, validateNodeNamesApi } from '@/shared/api/node_manager'
import {
  batchNodeInstallApi,
  startNodeInstallApi,
  type NodeBatchInstallNodeItem,
  type NodeInstallSshPayload,
} from '@/shared/api/node_install'
import { isInstallRunningStatus, normalizeInstallStatus } from '@/shared/node/installSteps'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'

const props = defineProps<{
  flag: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'success', value?: Record<string, unknown>): void
}>()

const { t } = useI18n()
const router = useRouter()
const webSiteSettingStore = useWebsiteSettingStore()

const canRemoteInstall = computed(() => hasPermission('node.edit'))

const step = ref<1 | 2 | 3>(1)
const addMode = ref<WizardAddMode>(
  webSiteSettingStore.viewMode.nodeAddMode === 'Multiple' ? 'Multiple' : 'Single',
)
const deployStrategy = ref<DeployStrategy>(canRemoteInstall.value ? 'ssh' : 'manual')
const manualPlatform = ref<ManualPlatformKey>('linux:x86_64')
const safeConfig = ref<NodeSafeConfig>(createDefaultSafeConfig())
const sshDraft = ref<SshConnectionDraft>(createDefaultSshDraft())

const singleDraft = ref<SingleNodeDraft>({
  name: '',
  description: '',
  tags: [],
  group: null,
  authRestrictions: { enable: false, method: 1, value: null },
})
const singleNameError = ref('')
const batchRows = ref<BatchNodeDraft[]>([])

const stepSingleRef = ref<InstanceType<typeof StepNodeInfoSingle> | null>(null)
const stepBatchRef = ref<InstanceType<typeof StepNodeInfoBatch> | null>(null)
const stepDeployRef = ref<InstanceType<typeof StepDeployConfig> | null>(null)

const validatingStep1 = ref(false)
const submitting = ref(false)
const submitError = ref('')

// Step 3 状态：记录已落库的单节点，确保安装启动失败重试时绝不重复创建节点
const createdSingleNode = ref<{
  node_uuid: string
  node_name: string
  deploy_ticket: string
} | null>(null)
const installNodeUuid = ref('')
const installTaskId = ref('')
const installStatus = ref('pending')
const installStartError = ref('')
const singleResultMode = ref<'ssh' | 'manual' | 'ssh_failed'>('ssh')

// 批量 Step 3 状态
const batchId = ref('')
const batchInstallTasks = ref<BatchInstallTaskRow[]>([])
const batchManualSummary = ref<{
  createdCount: number
  failedItems: Array<{ node_name: string; error: string }>
  serverHost: string
  panelCaPem: string
  nodeDataList: Array<Record<string, unknown>>
} | null>(null)

const notifiedSuccess = ref(false)

const stepLabels = computed(() => [
  { num: 1 as const, label: t('node.control.install.wizard.steps.info') },
  { num: 2 as const, label: t('node.control.install.wizard.steps.deploy') },
  { num: 3 as const, label: t('node.control.install.wizard.steps.result') },
])

const isSingleInstallProgress = computed(() => (
  step.value === 3 && Boolean(installTaskId.value)
))
const isSingleManualGuide = computed(() => (
  step.value === 3 && singleResultMode.value === 'manual' && Boolean(createdSingleNode.value?.node_uuid) && !installTaskId.value
))
const isSingleInstallStartFailed = computed(() => (
  step.value === 3 && singleResultMode.value === 'ssh_failed' && Boolean(createdSingleNode.value?.node_uuid)
))
const isBatchInstallBoard = computed(() => (
  step.value === 3 && batchInstallTasks.value.length > 0 && !installTaskId.value
))
const isBatchManualSummary = computed(() => (
  step.value === 3 && batchManualSummary.value !== null
))
const hasBatchList = computed(() => batchInstallTasks.value.length > 0)
const isInstallRunning = computed(() => isInstallRunningStatus(installStatus.value))
const isInstallSuccess = computed(() => normalizeInstallStatus(installStatus.value) === 'success')

const step2PrimaryLabel = computed(() => {
  if (createdSingleNode.value && deployStrategy.value === 'ssh') {
    return t('node.control.install.wizard.single.retryInstallOnly')
  }
  if (deployStrategy.value === 'defer') {
    return t('node.control.install.wizard.single.createOnly')
  }
  if (addMode.value === 'Multiple') {
    return deployStrategy.value === 'ssh'
      ? t('node.control.install.wizard.batchStartInstall')
      : t('node.create.saveAndDownloadConfig')
  }
  return deployStrategy.value === 'ssh'
    ? t('node.control.install.wizard.single.createAndInstall')
    : t('node.control.install.wizard.single.createAndGetConfig')
})

// 单节点限制 IP ↔ SSH 主机双向联动
watch(
  () => sshDraft.value.host,
  (host, oldHost) => {
    const current = (host || '').trim()
    if (!current || !validate.validateIpAddress(current)) return
    const auth = singleDraft.value.authRestrictions
    if (!auth.enable || auth.method !== 2) return
    const value = (auth.value ?? '').trim()
    if (!value || value === (oldHost ?? '').trim()) {
      singleDraft.value = {
        ...singleDraft.value,
        authRestrictions: { ...auth, value: current },
      }
    }
  },
)

watch(
  () => [
    singleDraft.value.authRestrictions.enable,
    singleDraft.value.authRestrictions.method,
    singleDraft.value.authRestrictions.value,
  ] as const,
  ([enable, method, value], [, , oldValue]) => {
    if (!enable || method !== 2) return
    const current = String(value ?? '').trim()
    if (current && validate.validateIpAddress(current)) {
      const host = (sshDraft.value.host || '').trim()
      if (!host || host === String(oldValue ?? '').trim()) {
        sshDraft.value = { ...sshDraft.value, host: current }
      }
    } else if (!current) {
      const host = (sshDraft.value.host || '').trim()
      if (host && validate.validateIpAddress(host)) {
        singleDraft.value = {
          ...singleDraft.value,
          authRestrictions: { ...singleDraft.value.authRestrictions, value: host },
        }
      }
    }
  },
)

function resetWizardState() {
  step.value = 1
  deployStrategy.value = canRemoteInstall.value ? 'ssh' : 'manual'
  manualPlatform.value = 'linux:x86_64'
  safeConfig.value = createDefaultSafeConfig()
  sshDraft.value = createDefaultSshDraft()
  singleDraft.value = {
    name: '',
    description: '',
    tags: [],
    group: null,
    authRestrictions: { enable: false, method: 1, value: null },
  }
  singleNameError.value = ''
  batchRows.value = []
  validatingStep1.value = false
  submitting.value = false
  submitError.value = ''
  createdSingleNode.value = null
  installNodeUuid.value = ''
  installTaskId.value = ''
  installStatus.value = 'pending'
  installStartError.value = ''
  singleResultMode.value = 'ssh'
  batchId.value = ''
  batchInstallTasks.value = []
  batchManualSummary.value = null
  notifiedSuccess.value = false
}

watch(
  () => props.flag,
  (open) => {
    if (open) {
      addMode.value = webSiteSettingStore.viewMode.nodeAddMode === 'Multiple' ? 'Multiple' : 'Single'
      deployStrategy.value = canRemoteInstall.value ? 'ssh' : 'manual'
    } else {
      resetWizardState()
    }
  },
)

function close() {
  if (step.value === 3 && !notifiedSuccess.value && (createdSingleNode.value || batchInstallTasks.value.length > 0)) {
    notifiedSuccess.value = true
    emit('success', { install_done: isInstallSuccess.value, node_uuid: installNodeUuid.value || createdSingleNode.value?.node_uuid })
  }
  resetWizardState()
  emit('close')
}

function goToStep(target: number) {
  if (step.value === 3 || submitting.value || validatingStep1.value) return
  if (target !== 1 && target !== 2) return
  if (target === 1 && createdSingleNode.value) return
  if (target < step.value) {
    submitError.value = ''
    step.value = target
  }
}

async function handleNextFromStep1() {
  if (validatingStep1.value) return
  submitError.value = ''
  singleNameError.value = ''

  if (addMode.value === 'Single') {
    if (!stepSingleRef.value?.validate()) return
    validatingStep1.value = true
    try {
      const res = await validateNodeNamesApi([singleDraft.value.name.trim()])
      const data = res.data as { duplicates?: string[]; invalid?: Record<string, string> }
      const name = singleDraft.value.name.trim()
      if (data?.invalid?.[name]) {
        singleNameError.value = data.invalid[name]
        return
      }
      if (Array.isArray(data?.duplicates) && data.duplicates.includes(name)) {
        singleNameError.value = t('node.control.install.wizard.batch.duplicateName')
        return
      }
      step.value = 2
    } catch (err: unknown) {
      const respMsg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
      singleNameError.value = respMsg || (err instanceof Error ? err.message : t('common.feedback.operationFailed'))
    } finally {
      validatingStep1.value = false
    }
    return
  }

  if (!stepBatchRef.value?.validate()) return
  validatingStep1.value = true
  try {
    const names = batchRows.value.map((row) => row.nodeName.trim())
    const res = await validateNodeNamesApi(names)
    const data = res.data as { duplicates?: string[]; invalid?: Record<string, string> }
    const duplicates = Array.isArray(data?.duplicates) ? data.duplicates : []
    const invalid = data?.invalid && typeof data.invalid === 'object' ? data.invalid : {}
    if (duplicates.length > 0 || Object.keys(invalid).length > 0) {
      stepBatchRef.value?.applyBackendNameErrors(duplicates, invalid)
      return
    }
    step.value = 2
  } catch (err: unknown) {
    const respMsg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
    submitError.value = respMsg || (err instanceof Error ? err.message : t('common.feedback.operationFailed'))
  } finally {
    validatingStep1.value = false
  }
}

function handleApplyBatchHosts(pattern: string, startIp: number) {
  batchRows.value = batchRows.value.map((row, idx) => {
    const host = /\{(?:n|ip|i)\}/i.test(pattern)
      ? pattern.replace(/\{(?:n|ip|i)\}/gi, String(startIp + idx))
      : pattern
    const nextAuth = row.authRestrictions.enable && row.authRestrictions.method === 2 && validate.validateIpAddress(host)
      ? { ...row.authRestrictions, value: host }
      : row.authRestrictions
    return { ...row, sshHost: host, authRestrictions: nextAuth }
  })
}

function buildSshPayload(hostOverride?: string): NodeInstallSshPayload {
  const s = sshDraft.value
  const host = (hostOverride ?? s.host).trim()
  const payload: NodeInstallSshPayload = {
    host,
    port: Number(s.port) || 22,
    username: s.username.trim() || 'root',
    auth_method: s.authMethod,
  }
  if (s.authMethod === 'password') {
    payload.password = s.password
  } else {
    payload.private_key = s.privateKey
    if (s.passphrase) payload.passphrase = s.passphrase
  }
  if (!hostOverride && s.hostKeySha256) {
    payload.host_key_sha256 = s.hostKeySha256
  }
  return payload
}

function extractErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { message?: string } }; message?: string }
  return e?.response?.data?.message || (err instanceof Error ? err.message : t('common.feedback.operationFailed'))
}

async function submitSingle() {
  if (!stepDeployRef.value?.validate()) return
  submitError.value = ''

  let code = ''
  if (deployStrategy.value === 'ssh') {
    const collected = await collectOperationTwoFactorCode()
    if (collected === null) return
    code = collected
  }

  submitting.value = true
  try {
    // 若先前已创建节点（安装启动失败后重试场景），跳过 add_node 避免重复建节点
    if (!createdSingleNode.value) {
      const createRes = await nodeManager.add_node(
        singleDraft.value.name.trim(),
        singleDraft.value.description,
        singleDraft.value.tags,
        singleDraft.value.group,
        singleDraft.value.authRestrictions,
      )
      const data = createRes.data || {}
      createdSingleNode.value = {
        node_uuid: String(data.node_uuid || ''),
        node_name: String(data.node_name || singleDraft.value.name.trim()),
        deploy_ticket: String(data.deploy_ticket || ''),
      }
      // 通知父列表即时刷新，确保即使后续中途关闭也看得到新节点
      emit('success', { created_only: true, node_uuid: createdSingleNode.value.node_uuid, node_name: createdSingleNode.value.node_name })
    }

    const created = createdSingleNode.value
    if (!created?.node_uuid) {
      submitError.value = t('common.feedback.operationFailed')
      return
    }

    if (deployStrategy.value === 'defer') {
      notifiedSuccess.value = true
      resetWizardState()
      emit('close')
      return
    }

    if (deployStrategy.value === 'manual') {
      singleResultMode.value = 'manual'
      step.value = 3
      return
    }

    // SSH 远程自动安装
    try {
      const s = sshDraft.value
      const installRes = await startNodeInstallApi(created.node_uuid, {
        action: 'install',
        code,
        allow_unknown_host: s.hostKeySha256 ? false : s.allowUnknownHost,
        save_credential: s.saveCredential,
        enable_docker: s.enableDocker,
        safe_config: { ...safeConfig.value },
        ...(s.provisionSshKey && s.authMethod === 'password' && s.saveCredential ? { provision_ssh_key: true } : {}),
        auto_elevate_root: s.autoElevateRoot,
        ...(s.autoElevateRoot && s.sudoPassword.trim() ? { sudo_password: s.sudoPassword } : {}),
        ...(s.targetVersion ? { target_version: s.targetVersion } : {}),
        use_saved_credential: false,
        ssh: buildSshPayload(),
      })
      installNodeUuid.value = created.node_uuid
      installTaskId.value = String(installRes.data?.task_id || '')
      installStatus.value = 'pending'
      installStartError.value = ''
      singleResultMode.value = 'ssh'
      step.value = 3
    } catch (installErr: unknown) {
      installStartError.value = extractErrorMessage(installErr)
      singleResultMode.value = 'ssh_failed'
      step.value = 3
    }
  } catch (createErr: unknown) {
    submitError.value = extractErrorMessage(createErr)
  } finally {
    submitting.value = false
  }
}

async function submitBatch() {
  if (!stepDeployRef.value?.validate()) return
  submitError.value = ''

  const code = await collectOperationTwoFactorCode()
  if (code === null) return

  submitting.value = true
  try {
    if (deployStrategy.value === 'ssh') {
      const s = sshDraft.value
      const nodes: NodeBatchInstallNodeItem[] = batchRows.value.map((row) => ({
        node_name: row.nodeName.trim(),
        description: row.description,
        node_tags: row.nodeTags,
        node_group: row.groupId,
        node_auth_restrictions: row.authRestrictions,
        ssh: buildSshPayload(row.sshHost),
        allow_unknown_host: s.allowUnknownHost,
        save_credential: s.saveCredential,
        enable_docker: s.enableDocker,
        safe_config: { ...safeConfig.value },
        ...(s.provisionSshKey && s.authMethod === 'password' && s.saveCredential ? { provision_ssh_key: true } : {}),
        auto_elevate_root: s.autoElevateRoot,
        ...(s.autoElevateRoot && s.sudoPassword.trim() ? { sudo_password: s.sudoPassword } : {}),
      }))
      const res = await batchNodeInstallApi({ code, nodes })
      const data = res.data || {}
      batchId.value = String(data.batch_id || '')
      const rawTasks = Array.isArray(data.tasks) ? data.tasks : []
      batchInstallTasks.value = rawTasks.map((task: BatchInstallTaskRow, idx: number) => ({
        ...task,
        target_host: task.target_host || batchRows.value[idx]?.sshHost || '',
        status: task.error && !task.task_id ? 'failed' : normalizeInstallStatus(task.status),
      }))
      emit('success', { batch_install: true, batch_id: batchId.value, tasks: batchInstallTasks.value })
      notifiedSuccess.value = true
      step.value = 3
      return
    }

    // 批量手动部署 或 暂不安装：统一走结构化 import/save（经 NodeLifecycleService.create_node）
    const structuredNodes = batchRows.value.map((row) => ({
      node_name: row.nodeName.trim(),
      description: row.description,
      node_tags: row.nodeTags,
      node_group: row.groupId,
      node_auth_restrictions: row.authRestrictions,
    }))
    const saveRes = await saveImportNodesApi({
      nodes: structuredNodes,
      safe_config: { ...safeConfig.value },
      code,
    })
    const saved = saveRes.data || {}
    emit('success', { created_only: true, node_count: saved.node_count })
    notifiedSuccess.value = true

    if (deployStrategy.value === 'defer' && !(saved.failed_count > 0)) {
      resetWizardState()
      emit('close')
      return
    }

    let nodeDataList: Array<Record<string, unknown>> = []
    let serverHost = window.location.origin
    let panelCaPem = ''
    if (deployStrategy.value === 'manual' && saved.config_ticket) {
      const cfgRes = await nodeManager.consume_import_node_config_ticket(String(saved.config_ticket))
      const cfg = cfgRes.data || {}
      nodeDataList = Array.isArray(cfg.node_data_list) ? cfg.node_data_list : []
      serverHost = String(cfg.server_host || window.location.origin)
      panelCaPem = String(cfg.panel_ca_pem || '')
      if (nodeDataList.length > 0) {
        void downloadNodeConfigPack(serverHost, nodeDataList, safeConfig.value, {
          t,
          fileName: t('node.create.configPackFileName'),
          panelCaPem,
        })
      }
    }

    batchManualSummary.value = {
      createdCount: Number(saved.node_count || nodeDataList.length || 0),
      failedItems: Array.isArray(saved.failed_items) ? saved.failed_items : [],
      serverHost,
      panelCaPem,
      nodeDataList,
    }
    step.value = 3
  } catch (err: unknown) {
    submitError.value = extractErrorMessage(err)
  } finally {
    submitting.value = false
  }
}

async function handleSubmitStep2() {
  if (submitting.value) return
  if (addMode.value === 'Single') {
    await submitSingle()
  } else {
    await submitBatch()
  }
}

function retrySingleInstallOnStep2() {
  deployStrategy.value = 'ssh'
  installStartError.value = ''
  step.value = 2
}

function switchCreatedNodeToManual() {
  installStartError.value = ''
  singleResultMode.value = 'manual'
  step.value = 3
}

function inspectBatchTask(task: BatchInstallTaskRow) {
  if (!task.node_uuid || !task.task_id) return
  installNodeUuid.value = task.node_uuid
  installTaskId.value = task.task_id
  installStatus.value = normalizeInstallStatus(task.status)
}

function backToBatchList() {
  installNodeUuid.value = ''
  installTaskId.value = ''
  installStatus.value = 'pending'
}

function onInstallStatusChange(status: string) {
  installStatus.value = status
  if (installTaskId.value && batchInstallTasks.value.length > 0) {
    batchInstallTasks.value = batchInstallTasks.value.map((row) => (
      row.task_id === installTaskId.value ? { ...row, status: normalizeInstallStatus(status) } : row
    ))
  }
  if (status === 'success' && !notifiedSuccess.value) {
    notifiedSuccess.value = true
    emit('success', { install_done: true, node_uuid: installNodeUuid.value })
  }
}

function onInstallTaskChange(newTaskId: string) {
  if (installTaskId.value && batchInstallTasks.value.length > 0) {
    batchInstallTasks.value = batchInstallTasks.value.map((row) => (
      row.task_id === installTaskId.value
        ? { ...row, task_id: newTaskId, status: 'pending', error: '' }
        : row
    ))
  }
  installTaskId.value = newTaskId
  installStatus.value = 'pending'
  notifiedSuccess.value = false
}

function onInstallFinished() {
  if (!notifiedSuccess.value) {
    notifiedSuccess.value = true
    emit('success', { install_done: isInstallSuccess.value, node_uuid: installNodeUuid.value })
  }
  resetWizardState()
  emit('close')
}

function openNodeControl() {
  const uuid = installNodeUuid.value || createdSingleNode.value?.node_uuid
  if (!uuid) return
  close()
  void router.push({ name: 'nodeControl', hash: `#${uuid}` })
}

function redownloadBatchZip() {
  const summary = batchManualSummary.value
  if (!summary || summary.nodeDataList.length === 0) return
  void downloadNodeConfigPack(summary.serverHost, summary.nodeDataList, safeConfig.value, {
    t,
    fileName: t('node.create.configPackFileName'),
    panelCaPem: summary.panelCaPem,
  })
}

function continueAddAnother() {
  if (!notifiedSuccess.value) {
    emit('success', { install_done: isInstallSuccess.value, node_uuid: installNodeUuid.value || createdSingleNode.value?.node_uuid })
  }
  resetWizardState()
}
</script>

<template>
  <v-dialog
    max-width="920px"
    width="min(920px, calc(100vw - 32px))"
    persistent
    :model-value="flag"
    scrollable
  >
    <v-card class="add-node-dialog" data-testid="add-node-wizard">
      <!-- 顶部标题 + 紧凑 3 步指示器 -->
      <div class="add-node-dialog__header">
        <div class="add-node-dialog__header-main">
          <span class="add-node-dialog__title">{{ t('node.create.title') }}</span>
          <nav class="wizard-stepper" :aria-label="t('node.create.title')">
            <button
              v-for="(item, idx) in stepLabels"
              :key="item.num"
              type="button"
              class="wizard-stepper__item"
              :class="{
                'is-active': step === item.num,
                'is-done': step > item.num,
                'is-clickable': item.num < step && step < 3 && !(item.num === 1 && createdSingleNode),
              }"
              :disabled="!(item.num < step && step < 3 && !(item.num === 1 && createdSingleNode))"
              :data-testid="`wizard-step-indicator-${item.num}`"
              @click="goToStep(item.num)"
            >
              <span class="wizard-stepper__num">
                <v-icon v-if="step > item.num" icon="mdi-check" size="12" />
                <span v-else>{{ item.num }}</span>
              </span>
              <span class="wizard-stepper__label">{{ item.label }}</span>
              <v-icon v-if="idx < stepLabels.length - 1" icon="mdi-chevron-right" size="14" class="wizard-stepper__sep" />
            </button>
          </nav>
        </div>

        <v-btn
          icon="mdi-close"
          size="small"
          variant="text"
          rounded="lg"
          :aria-label="t('common.actions.close')"
          @click="close"
        />
      </div>

      <!-- Step 1：节点信息（单个 / 批量） -->
      <template v-if="step === 1">
        <div class="add-node-dialog__mode-bar">
          <v-tabs v-model="addMode" density="compact" color="primary">
            <v-tab value="Single" data-testid="wizard-tab-single">{{ t('node.create.single') }}</v-tab>
            <v-tab value="Multiple" data-testid="wizard-tab-multiple">{{ t('node.create.multiple') }}</v-tab>
          </v-tabs>
        </div>

        <v-card-text class="add-node-dialog__body">
          <StepNodeInfoSingle
            v-if="addMode === 'Single'"
            ref="stepSingleRef"
            v-model="singleDraft"
            :name-error="singleNameError"
            @clear-name-error="singleNameError = ''"
          />
          <StepNodeInfoBatch
            v-else
            ref="stepBatchRef"
            v-model="batchRows"
          />
        </v-card-text>

        <v-card-actions class="add-node-dialog__actions">
          <span v-if="submitError" class="add-node-dialog__inline-err">{{ submitError }}</span>
          <v-spacer />
          <v-btn variant="text" @click="close">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn
            data-testid="wizard-next-btn"
            color="primary"
            variant="flat"
            rounded="lg"
            append-icon="mdi-arrow-right"
            :loading="validatingStep1"
            @click="handleNextFromStep1"
          >
            {{ t('node.control.install.wizard.single.nextStep') }}
          </v-btn>
        </v-card-actions>
      </template>

      <!-- Step 2：部署方式与参数 -->
      <template v-else-if="step === 2">
        <v-card-text class="add-node-dialog__body">
          <StepDeployConfig
            ref="stepDeployRef"
            :mode="addMode"
            :strategy="deployStrategy"
            :ssh-draft="sshDraft"
            :safe-config="safeConfig"
            :manual-platform="manualPlatform"
            :single-node-name="singleDraft.name.trim()"
            :batch-rows="batchRows"
            :can-remote-install="canRemoteInstall"
            @update:strategy="(val) => { submitError = ''; deployStrategy = val }"
            @update:ssh-draft="(val) => { sshDraft = val }"
            @update:safe-config="(val) => { safeConfig = val }"
            @update:manual-platform="(val) => { manualPlatform = val }"
            @apply-batch-hosts="handleApplyBatchHosts"
          />
        </v-card-text>

        <v-card-actions class="add-node-dialog__actions">
          <v-btn
            v-if="!createdSingleNode"
            data-testid="wizard-prev-btn"
            variant="text"
            prepend-icon="mdi-arrow-left"
            :disabled="submitting"
            @click="goToStep(1)"
          >
            {{ t('node.control.install.wizard.single.prevStep') }}
          </v-btn>
          <span v-if="submitError" class="add-node-dialog__inline-err" data-testid="wizard-submit-error">
            {{ submitError }}
          </span>
          <v-spacer />
          <v-btn variant="text" :disabled="submitting" @click="close">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn
            data-testid="add-node-submit-btn"
            color="primary"
            variant="flat"
            rounded="lg"
            :loading="submitting"
            @click="handleSubmitStep2"
          >
            {{ step2PrimaryLabel }}
          </v-btn>
        </v-card-actions>
      </template>

      <!-- Step 3：接入验收（同窗闭环） -->
      <template v-else>
        <!-- 3A：单节点 / 批量钻取 安装进度 -->
        <template v-if="isSingleInstallProgress">
          <v-card-text class="add-node-dialog__body add-node-dialog__body--progress">
            <InstallProgressPanel
              :node-uuid="installNodeUuid"
              :task-id="installTaskId"
              :batch-id="hasBatchList ? batchId : ''"
              @status-change="onInstallStatusChange"
              @task-change="onInstallTaskChange"
              @success="onInstallFinished"
            />
          </v-card-text>
          <v-card-actions class="add-node-dialog__actions add-node-dialog__actions--progress">
            <span v-if="isInstallRunning" class="add-node-dialog__bg-hint">
              {{ t('node.control.install.wizard.backgroundHint') }}
            </span>
            <v-spacer />
            <div class="add-node-dialog__progress-btns">
              <v-btn
                v-if="hasBatchList"
                data-testid="back-to-batch-list-btn"
                variant="tonal"
                rounded="lg"
                prepend-icon="mdi-arrow-left"
                @click="backToBatchList"
              >
                {{ t('node.control.install.wizard.backToBatchList') }}
              </v-btn>
              <v-btn
                v-else
                variant="text"
                rounded="lg"
                prepend-icon="mdi-plus"
                @click="continueAddAnother"
              >
                {{ t('node.control.install.wizard.continueAdd') }}
              </v-btn>
              <v-btn
                v-if="isInstallSuccess"
                color="primary"
                variant="flat"
                rounded="lg"
                prepend-icon="mdi-console"
                data-testid="wizard-open-control-btn"
                @click="openNodeControl"
              >
                {{ t('node.control.install.wizard.single.openControl') }}
              </v-btn>
              <v-btn
                :color="isInstallSuccess ? undefined : 'primary'"
                :variant="isInstallSuccess ? 'tonal' : 'tonal'"
                rounded="lg"
                @click="onInstallFinished"
              >
                {{ isInstallRunning ? t('node.control.install.wizard.runInBackground') : t('common.actions.close') }}
              </v-btn>
            </div>
          </v-card-actions>
        </template>

        <!-- 3B：单节点已创建但 SSH 安装启动失败恢复态（绝不重复建节点） -->
        <template v-else-if="isSingleInstallStartFailed">
          <v-card-text class="add-node-dialog__body">
            <div class="wizard-recovery" data-testid="wizard-install-recovery">
              <div class="wizard-recovery__head">
                <v-icon icon="mdi-alert-circle-outline" color="warning" size="22" />
                <strong>
                  {{ t('node.control.install.wizard.single.installStartFailed', { name: createdSingleNode?.node_name }) }}
                </strong>
              </div>
              <p class="wizard-recovery__reason">{{ installStartError }}</p>
              <div class="wizard-recovery__actions">
                <v-btn
                  color="primary"
                  variant="flat"
                  rounded="lg"
                  prepend-icon="mdi-refresh"
                  data-testid="wizard-retry-install-only-btn"
                  @click="retrySingleInstallOnStep2"
                >
                  {{ t('node.control.install.wizard.single.retryInstallOnly') }}
                </v-btn>
                <v-btn
                  variant="tonal"
                  rounded="lg"
                  prepend-icon="mdi-file-code-outline"
                  data-testid="wizard-switch-manual-btn"
                  @click="switchCreatedNodeToManual"
                >
                  {{ t('node.control.install.wizard.single.switchToManual') }}
                </v-btn>
              </div>
            </div>
          </v-card-text>
          <v-card-actions class="add-node-dialog__actions">
            <v-spacer />
            <v-btn variant="text" @click="close">{{ t('common.actions.close') }}</v-btn>
          </v-card-actions>
        </template>

        <!-- 3C：单节点手动部署引导（同窗闭环） -->
        <template v-else-if="isSingleManualGuide">
          <v-card-text class="add-node-dialog__body">
            <ManualDeployGuide
              :node-uuid="createdSingleNode!.node_uuid"
              :node-name="createdSingleNode!.node_name"
              :deploy-ticket="createdSingleNode!.deploy_ticket"
              :initial-platform="manualPlatform"
              :initial-safe-config="safeConfig"
              :can-view-credentials="hasPermission('node.credential.reset')"
              @open-control="close"
            />
          </v-card-text>
          <v-card-actions class="add-node-dialog__actions">
            <v-btn
              variant="text"
              rounded="lg"
              prepend-icon="mdi-plus"
              @click="continueAddAnother"
            >
              {{ t('node.control.install.wizard.continueAdd') }}
            </v-btn>
            <v-spacer />
            <v-btn color="primary" variant="flat" rounded="lg" @click="close">
              {{ t('common.actions.complete') }}
            </v-btn>
          </v-card-actions>
        </template>

        <!-- 3D：批量 SSH 实时进度看板 -->
        <template v-else-if="isBatchInstallBoard">
          <v-card-text class="add-node-dialog__body">
            <BatchInstallBoard
              :batch-id="batchId"
              :tasks="batchInstallTasks"
              :active="flag"
              :default-ssh="sshDraft"
              :safe-config="safeConfig"
              :enable-docker="sshDraft.enableDocker"
              @inspect="inspectBatchTask"
              @update:tasks="(next) => { batchInstallTasks = next }"
            />
          </v-card-text>
          <v-card-actions class="add-node-dialog__actions">
            <span class="add-node-dialog__bg-hint">
              {{ t('node.control.install.wizard.backgroundHint') }}
            </span>
            <v-spacer />
            <v-btn color="primary" variant="flat" rounded="lg" @click="close">
              {{ t('common.actions.close') }}
            </v-btn>
          </v-card-actions>
        </template>

        <!-- 3E：批量手动部署 / 部分失败摘要 -->
        <template v-else-if="isBatchManualSummary">
          <v-card-text class="add-node-dialog__body">
            <div class="batch-manual-done" data-testid="batch-manual-summary">
              <div class="batch-manual-done__chips">
                <v-chip color="success" variant="tonal" prepend-icon="mdi-check-circle-outline">
                  {{ t('node.control.install.wizard.batch.createdCount', { count: batchManualSummary!.createdCount }) }}
                </v-chip>
                <v-chip
                  v-if="batchManualSummary!.failedItems.length"
                  color="error"
                  variant="tonal"
                  prepend-icon="mdi-alert-circle-outline"
                >
                  {{ t('node.control.install.wizard.batch.failedCount', { count: batchManualSummary!.failedItems.length }) }}
                </v-chip>
                <v-spacer />
                <v-btn
                  v-if="batchManualSummary!.nodeDataList.length"
                  size="small"
                  color="primary"
                  variant="tonal"
                  prepend-icon="mdi-download"
                  @click="redownloadBatchZip"
                >
                  {{ t('node.control.install.wizard.batch.downloadZip') }}
                </v-btn>
              </div>

              <v-table v-if="batchManualSummary!.failedItems.length" density="compact" class="border rounded">
                <thead>
                  <tr>
                    <th>{{ t('node.fields.name') }}</th>
                    <th>{{ t('node.control.install.tasks.fields.result') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in batchManualSummary!.failedItems" :key="item.node_name">
                    <td>{{ item.node_name }}</td>
                    <td class="text-error text-caption">{{ item.error }}</td>
                  </tr>
                </tbody>
              </v-table>
            </div>
          </v-card-text>
          <v-card-actions class="add-node-dialog__actions">
            <v-spacer />
            <v-btn color="primary" variant="flat" rounded="lg" @click="close">
              {{ t('common.actions.complete') }}
            </v-btn>
          </v-card-actions>
        </template>
      </template>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.add-node-dialog {
  border-radius: 10px;
  overflow: hidden;
}

.add-node-dialog__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 50px;
  padding: 10px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  background: rgb(var(--v-theme-surface));
}

.add-node-dialog__header-main {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
  min-width: 0;
}

.add-node-dialog__title {
  font-size: 15.5px;
  font-weight: 650;
  color: rgb(var(--v-theme-on-surface));
  white-space: nowrap;
}

.wizard-stepper {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.wizard-stepper__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 4px;
  border: 0;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.46);
  font-size: 12.5px;
  font-weight: 500;
  cursor: default;
}

.wizard-stepper__item.is-clickable {
  cursor: pointer;
}

.wizard-stepper__item.is-clickable:hover {
  color: rgb(var(--v-theme-on-surface));
}

.wizard-stepper__item.is-active {
  color: rgb(var(--v-theme-primary));
  font-weight: 650;
}

.wizard-stepper__item.is-done {
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.wizard-stepper__num {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid currentColor;
}

.wizard-stepper__item.is-active .wizard-stepper__num {
  background: rgb(var(--v-theme-primary));
  border-color: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}

.wizard-stepper__item.is-done .wizard-stepper__num {
  background: rgb(var(--v-theme-success));
  border-color: rgb(var(--v-theme-success));
  color: rgb(var(--v-theme-on-success));
}

.wizard-stepper__sep {
  opacity: 0.4;
}

.add-node-dialog__mode-bar {
  padding: 0 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.add-node-dialog__body {
  padding: 16px 18px 12px;
}

.add-node-dialog__body--progress {
  padding: 16px 18px;
}

.add-node-dialog__actions {
  position: sticky;
  bottom: 0;
  z-index: 1;
  min-height: 50px;
  padding: 10px 18px;
  border-top: 1px solid rgba(var(--v-border-color), 0.12);
  background: rgb(var(--v-theme-surface));
  gap: 10px;
  flex-wrap: wrap;
}

.add-node-dialog__inline-err {
  font-size: 12px;
  color: rgb(var(--v-theme-error));
}

.add-node-dialog__bg-hint {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.56);
}

.add-node-dialog__progress-btns {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.wizard-recovery {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px;
  border: 1px solid rgba(var(--v-theme-warning), 0.28);
  border-radius: 8px;
  background: rgba(var(--v-theme-warning), 0.05);
}

.wizard-recovery__head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}

.wizard-recovery__reason {
  margin: 0;
  font-size: 12.5px;
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.wizard-recovery__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 4px;
}

.batch-manual-done {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.batch-manual-done__chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

@media screen and (max-width: 640px) {
  .add-node-dialog__header,
  .add-node-dialog__mode-bar,
  .add-node-dialog__body,
  .add-node-dialog__body--progress,
  .add-node-dialog__actions {
    padding-left: 14px;
    padding-right: 14px;
  }

  .wizard-stepper__label {
    display: none;
  }

  .add-node-dialog__progress-btns {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
