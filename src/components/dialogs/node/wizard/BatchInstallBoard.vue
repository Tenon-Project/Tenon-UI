<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  getNodeInstallTaskApi,
  startNodeInstallApi,
  submitNodeInstallSudoPasswordApi,
  type NodeInstallAuthMethod,
  type NodeSafeConfigOverrides,
} from '@/shared/api/node_install'
import {
  createNodeInstallTaskStreamClient,
  type NodeInstallTaskChangedEvent,
  type NodeInstallTaskStreamClient,
} from '@/shared/realtime/nodeInstallTaskStream'
import { PollingClient } from '@/shared/polling'
import {
  installStatusColor,
  isInstallRunningStatus,
  isUntrustedHostKeyError,
  normalizeInstallStatus,
} from '@/shared/node/installSteps'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import type { BatchInstallTaskRow, SshConnectionDraft } from '@/components/dialogs/node/wizard/types'

const props = withDefaults(defineProps<{
  batchId: string
  tasks: BatchInstallTaskRow[]
  active: boolean
  defaultSsh?: Partial<SshConnectionDraft> | null
  safeConfig?: NodeSafeConfigOverrides | null
  enableDocker?: boolean
}>(), {
  defaultSsh: null,
  safeConfig: null,
  enableDocker: false,
})

const emit = defineEmits<{
  (e: 'inspect', task: BatchInstallTaskRow): void
  (e: 'update:tasks', tasks: BatchInstallTaskRow[]): void
}>()

const { t } = useI18n()

const sudoDialogOpen = ref(false)
const sudoTarget = ref<BatchInstallTaskRow | null>(null)
const sudoPassword = ref('')
const sudoSubmitting = ref(false)
const sudoError = ref('')

const retryDialogOpen = ref(false)
const retryTarget = ref<BatchInstallTaskRow | null>(null)
const retryHost = ref('')
const retryPort = ref<number | string>(22)
const retryUsername = ref('root')
const retryAuthMethod = ref<NodeInstallAuthMethod>('password')
const retryPassword = ref('')
const retryPrivateKey = ref('')
const retryPassphrase = ref('')
const retryAllowUnknownHost = ref(false)
const retryAutoElevateRoot = ref(true)
const retrySubmitting = ref(false)
const retryError = ref('')

let streamClient: NodeInstallTaskStreamClient | null = null
let fallbackPoller: PollingClient | null = null
let disposed = false

const counts = computed(() => {
  let success = 0
  let running = 0
  let waitingSudo = 0
  let failed = 0
  for (const row of props.tasks) {
    const status = row.error && !row.task_id ? 'failed' : normalizeInstallStatus(row.status)
    if (status === 'success') success += 1
    else if (status === 'waiting_sudo_password') waitingSudo += 1
    else if (status === 'failed' || status === 'canceled') failed += 1
    else running += 1
  }
  return { total: props.tasks.length, success, running, waitingSudo, failed }
})

const hasRunning = computed(() => (
  props.tasks.some((row) => Boolean(row.node_uuid && row.task_id) && isInstallRunningStatus(row.status))
))

function rowStatus(row: BatchInstallTaskRow): string {
  if (row.error && !row.task_id) return 'failed'
  return normalizeInstallStatus(row.status)
}

function rowStatusLabel(row: BatchInstallTaskRow): string {
  return t(`node.control.install.status.${rowStatus(row)}`)
}

function rowChipColor(row: BatchInstallTaskRow): string {
  return installStatusColor(rowStatus(row))
}

function applyTaskUpdate(event: NodeInstallTaskChangedEvent) {
  const idx = props.tasks.findIndex((item) => item.task_id === event.task_id)
  if (idx === -1) return
  const next = props.tasks.map((item, i) => {
    if (i !== idx) return item
    return {
      ...item,
      status: event.status !== undefined ? normalizeInstallStatus(event.status) : item.status,
      target_host: event.target_host || item.target_host,
      error: event.error_message !== undefined ? String(event.error_message || '') : item.error,
    }
  })
  emit('update:tasks', next)
}

async function pollOnce() {
  const activeRows = props.tasks.filter((row) => row.node_uuid && row.task_id && isInstallRunningStatus(row.status))
  if (activeRows.length === 0) {
    stopFallbackPolling()
    return
  }
  const updates = new Map<string, { status: string; error?: string; target_host?: string }>()
  await Promise.allSettled(
    activeRows.map(async (row) => {
      try {
        const res = await getNodeInstallTaskApi(row.node_uuid, row.task_id)
        const detail = res?.data
        if (!detail) return
        updates.set(row.task_id, {
          status: normalizeInstallStatus(detail.status),
          error: detail.error_message ? String(detail.error_message) : '',
          target_host: detail.target_host ? String(detail.target_host) : row.target_host,
        })
      } catch {
        // 单条拉取偶发失败不影响整批
      }
    }),
  )
  if (disposed || updates.size === 0) return
  const next = props.tasks.map((row) => {
    const u = updates.get(row.task_id)
    return u ? { ...row, ...u } : row
  })
  emit('update:tasks', next)
}

function startFallbackPolling() {
  if (fallbackPoller || !hasRunning.value || !props.active) return
  fallbackPoller = new PollingClient(
    async () => pollOnce(),
    {
      interval: 3000,
      backoffMultiplier: 1.5,
      maxInterval: 15000,
      enabled: () => props.active && hasRunning.value && document.visibilityState === 'visible',
    },
  )
  fallbackPoller.start()
}

function stopFallbackPolling() {
  fallbackPoller?.stop()
  fallbackPoller = null
}

function stopStream() {
  if (streamClient) {
    streamClient.close()
    streamClient = null
  }
}

function startSync() {
  stopStream()
  stopFallbackPolling()
  if (!props.active || !hasRunning.value) return
  if (!props.batchId) {
    startFallbackPolling()
    return
  }
  streamClient = createNodeInstallTaskStreamClient({
    batchId: props.batchId,
    onStatus: (status) => {
      if (status === 'failed') {
        startFallbackPolling()
      } else if (status === 'open') {
        stopFallbackPolling()
        void pollOnce()
      } else if (status === 'reconnecting') {
        void pollOnce()
      }
    },
  })
  streamClient.onEvent(applyTaskUpdate)
  streamClient.connect().catch(() => {
    startFallbackPolling()
  })
}

function openSudoDialog(row: BatchInstallTaskRow) {
  sudoTarget.value = row
  sudoPassword.value = ''
  sudoError.value = ''
  sudoDialogOpen.value = true
}

function openRetryDialog(row: BatchInstallTaskRow) {
  retryTarget.value = row
  retryHost.value = row.target_host || ''
  retryPort.value = props.defaultSsh?.port ?? 22
  retryUsername.value = props.defaultSsh?.username || 'root'
  retryAuthMethod.value = props.defaultSsh?.authMethod === 'private_key' ? 'private_key' : 'password'
  retryPassword.value = ''
  retryPrivateKey.value = ''
  retryPassphrase.value = ''
  retryAllowUnknownHost.value = Boolean(props.defaultSsh?.allowUnknownHost) || isUntrustedHostKeyError(row.error || '')
  retryAutoElevateRoot.value = props.defaultSsh?.autoElevateRoot ?? true
  retryError.value = ''
  retryDialogOpen.value = true
}

const canSubmitRowRetry = computed(() => {
  if (retrySubmitting.value || !retryTarget.value?.node_uuid) return false
  if (!retryHost.value.trim()) return false
  if (retryAuthMethod.value === 'password' && !retryPassword.value) return false
  if (retryAuthMethod.value === 'private_key' && !retryPrivateKey.value.trim()) return false
  return true
})

async function submitRowRetry() {
  if (!canSubmitRowRetry.value || !retryTarget.value) return
  const code = await collectOperationTwoFactorCode()
  if (code === null) return
  retrySubmitting.value = true
  retryError.value = ''
  try {
    const targetNodeUuid = retryTarget.value.node_uuid
    const trimmedHost = retryHost.value.trim()
    const res = await startNodeInstallApi(targetNodeUuid, {
      action: 'install',
      code,
      ...(props.batchId ? { batch_id: props.batchId } : {}),
      enable_docker: Boolean(props.enableDocker),
      ...(props.safeConfig && Object.keys(props.safeConfig).length ? { safe_config: { ...props.safeConfig } } : {}),
      auto_elevate_root: retryAutoElevateRoot.value,
      allow_unknown_host: retryAllowUnknownHost.value,
      use_saved_credential: false,
      save_credential: props.defaultSsh?.saveCredential ?? true,
      ssh: {
        host: trimmedHost,
        port: Number(retryPort.value) || 22,
        username: retryUsername.value.trim() || 'root',
        auth_method: retryAuthMethod.value,
        password: retryAuthMethod.value === 'password' ? retryPassword.value : undefined,
        private_key: retryAuthMethod.value === 'private_key' ? retryPrivateKey.value : undefined,
        passphrase: retryAuthMethod.value === 'private_key' && retryPassphrase.value ? retryPassphrase.value : undefined,
      },
    })
    const newTaskId = String(res?.data?.task_id || '')
    emit(
      'update:tasks',
      props.tasks.map((row) => (
        row.node_uuid === targetNodeUuid
          ? { ...row, task_id: newTaskId, target_host: trimmedHost, status: 'pending', error: '' }
          : row
      )),
    )
    retryDialogOpen.value = false
    retryPassword.value = ''
    retryPrivateKey.value = ''
    retryPassphrase.value = ''
  } catch (err: unknown) {
    const respMsg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
    retryError.value = respMsg || (err instanceof Error ? err.message : t('common.feedback.operationFailed'))
  } finally {
    retrySubmitting.value = false
  }
}

async function submitRowSudoPassword() {
  if (!sudoTarget.value || !sudoPassword.value || sudoSubmitting.value) return
  const code = await collectOperationTwoFactorCode()
  if (code === null) return
  sudoSubmitting.value = true
  sudoError.value = ''
  try {
    await submitNodeInstallSudoPasswordApi(sudoTarget.value.node_uuid, sudoTarget.value.task_id, {
      password: sudoPassword.value,
      code,
    })
    const targetId = sudoTarget.value.task_id
    emit(
      'update:tasks',
      props.tasks.map((row) => (row.task_id === targetId ? { ...row, status: 'running' } : row)),
    )
    sudoDialogOpen.value = false
    sudoPassword.value = ''
  } catch (err: unknown) {
    const respMsg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
    sudoError.value = respMsg || (err instanceof Error ? err.message : t('common.feedback.operationFailed'))
  } finally {
    sudoSubmitting.value = false
  }
}

watch(
  () => [props.active, props.batchId, hasRunning.value] as const,
  ([isActive, , running]) => {
    if (isActive && running) {
      if (!streamClient && !fallbackPoller) startSync()
    } else {
      stopStream()
      stopFallbackPolling()
    }
  },
)

onMounted(() => {
  startSync()
})

onBeforeUnmount(() => {
  disposed = true
  stopStream()
  stopFallbackPolling()
})
</script>

<template>
  <div class="batch-board" data-testid="batch-install-board">
    <!-- 顶部紧凑状态统计徽标（替代 v-alert） -->
    <div class="batch-board__stats">
      <v-chip size="small" variant="tonal">
        {{ t('node.control.install.wizard.batch.summaryTotal', { count: counts.total }) }}
      </v-chip>
      <v-chip v-if="counts.success" size="small" color="success" variant="tonal">
        {{ t('node.control.install.wizard.batch.summarySuccess', { count: counts.success }) }}
      </v-chip>
      <v-chip v-if="counts.running" size="small" color="primary" variant="tonal">
        {{ t('node.control.install.wizard.batch.summaryRunning', { count: counts.running }) }}
      </v-chip>
      <v-chip v-if="counts.waitingSudo" size="small" color="warning" variant="tonal">
        {{ t('node.control.install.wizard.batch.summaryWaitingSudo', { count: counts.waitingSudo }) }}
      </v-chip>
      <v-chip v-if="counts.failed" size="small" color="error" variant="tonal">
        {{ t('node.control.install.wizard.batch.summaryFailed', { count: counts.failed }) }}
      </v-chip>
    </div>

    <v-table density="compact" class="batch-board__table">
      <thead>
        <tr>
          <th>{{ t('node.fields.name') }}</th>
          <th>{{ t('node.control.install.form.host') }}</th>
          <th>{{ t('common.fields.status') }}</th>
          <th>{{ t('node.control.install.tasks.fields.result') }}</th>
          <th class="text-right">{{ t('node.list.table.actions') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="task in tasks" :key="task.node_uuid || task.node_name">
          <td class="font-weight-medium">{{ task.node_name }}</td>
          <td class="text-caption batch-board__mono">{{ task.target_host || '—' }}</td>
          <td>
            <v-chip size="x-small" variant="tonal" :color="rowChipColor(task)">
              {{ rowStatusLabel(task) }}
            </v-chip>
          </td>
          <td class="text-caption text-medium-emphasis batch-board__result">
            {{ task.error || '—' }}
          </td>
          <td class="text-right">
            <div class="batch-board__row-actions">
              <v-btn
                v-if="rowStatus(task) === 'waiting_sudo_password' && task.node_uuid && task.task_id"
                data-testid="batch-task-sudo-btn"
                size="x-small"
                variant="tonal"
                color="warning"
                @click="openSudoDialog(task)"
              >
                {{ t('node.control.install.wizard.batch.inputSudo') }}
              </v-btn>
              <v-btn
                v-if="(rowStatus(task) === 'failed' || rowStatus(task) === 'canceled') && task.node_uuid"
                data-testid="batch-task-retry-btn"
                size="x-small"
                variant="tonal"
                color="primary"
                @click="openRetryDialog(task)"
              >
                {{ t('node.control.install.wizard.batch.retryInstall') }}
              </v-btn>
              <v-btn
                v-if="task.node_uuid && task.task_id"
                data-testid="batch-task-inspect-btn"
                size="x-small"
                variant="text"
                color="primary"
                @click="emit('inspect', task)"
              >
                {{ t('node.control.install.wizard.steps.progress') }}
              </v-btn>
            </div>
          </td>
        </tr>
      </tbody>
    </v-table>

    <v-dialog v-model="sudoDialogOpen" max-width="400">
      <v-card>
        <v-card-title class="text-subtitle-1">
          {{ t('node.control.install.wizard.sudoPromptTitle') }} · {{ sudoTarget?.node_name }}
        </v-card-title>
        <v-card-text class="pt-2">
          <v-text-field
            v-model="sudoPassword"
            type="password"
            density="compact"
            variant="outlined"
            hide-details="auto"
            autofocus
            :label="t('node.control.install.wizard.sudoPasswordLabel')"
            :error-messages="sudoError ? [sudoError] : []"
            @keyup.enter="submitRowSudoPassword"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="sudoDialogOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :disabled="!sudoPassword"
            :loading="sudoSubmitting"
            @click="submitRowSudoPassword"
          >
            {{ t('node.control.install.wizard.sudoPasswordContinue') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="retryDialogOpen" max-width="480">
      <v-card data-testid="batch-retry-dialog">
        <v-card-title class="text-subtitle-1">
          {{ t('node.control.install.wizard.batch.retryInstall') }} · {{ retryTarget?.node_name }}
        </v-card-title>
        <v-card-text class="d-flex flex-column ga-2 pt-2">
          <div class="batch-board__retry-grid">
            <v-text-field
              v-model="retryHost"
              data-testid="batch-retry-host"
              density="compact"
              variant="outlined"
              hide-details
              :label="t('node.control.install.form.host')"
            />
            <v-text-field
              v-model="retryPort"
              type="number"
              density="compact"
              variant="outlined"
              hide-details
              :label="t('node.control.install.form.port')"
            />
            <v-text-field
              v-model="retryUsername"
              density="compact"
              variant="outlined"
              hide-details
              :label="t('node.control.install.form.username')"
            />
          </div>
          <v-select
            v-model="retryAuthMethod"
            density="compact"
            variant="outlined"
            hide-details
            :items="[
              { title: t('node.control.install.authMethods.password'), value: 'password' },
              { title: t('node.control.install.authMethods.privateKey'), value: 'private_key' },
            ]"
            :label="t('node.control.install.form.authMethod')"
          />
          <v-text-field
            v-if="retryAuthMethod === 'password'"
            v-model="retryPassword"
            data-testid="batch-retry-password"
            type="password"
            density="compact"
            variant="outlined"
            hide-details="auto"
            :label="t('node.control.install.form.password')"
            :error-messages="retryError ? [retryError] : []"
          />
          <template v-else>
            <v-textarea
              v-model="retryPrivateKey"
              data-testid="batch-retry-private-key"
              density="compact"
              variant="outlined"
              rows="2"
              hide-details="auto"
              :label="t('node.control.install.form.privateKey')"
              :error-messages="retryError ? [retryError] : []"
            />
            <v-text-field
              v-model="retryPassphrase"
              type="password"
              density="compact"
              variant="outlined"
              hide-details
              :label="t('node.control.install.form.passphrase')"
            />
          </template>
          <div class="d-flex flex-wrap ga-3">
            <v-switch
              v-model="retryAllowUnknownHost"
              density="compact"
              color="primary"
              hide-details
              inset
              :label="t('node.control.install.form.allowUnknownHost')"
            />
            <v-switch
              v-model="retryAutoElevateRoot"
              density="compact"
              color="primary"
              hide-details
              inset
              :label="t('node.control.install.form.autoElevateRoot')"
            />
          </div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="retryDialogOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn
            data-testid="batch-retry-submit"
            color="primary"
            variant="flat"
            :disabled="!canSubmitRowRetry"
            :loading="retrySubmitting"
            @click="submitRowRetry"
          >
            {{ t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.batch-board {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.batch-board__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.batch-board__table {
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.batch-board__table :deep(th),
.batch-board__table :deep(td) {
  vertical-align: middle !important;
}

.batch-board__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.batch-board__result {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.batch-board__row-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.batch-board__retry-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) 82px minmax(0, 1fr);
  gap: 8px;
}
</style>
