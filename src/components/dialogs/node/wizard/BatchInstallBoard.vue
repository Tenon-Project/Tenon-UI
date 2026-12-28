<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  getNodeInstallTaskApi,
  submitNodeInstallSudoPasswordApi,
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
  normalizeInstallStatus,
} from '@/shared/node/installSteps'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import type { BatchInstallTaskRow } from '@/components/dialogs/node/wizard/types'

const props = defineProps<{
  batchId: string
  tasks: BatchInstallTaskRow[]
  active: boolean
}>()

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

let streamClient: NodeInstallTaskStreamClient | null = null
let fallbackPoller: PollingClient | null = null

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
  if (updates.size === 0) return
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
</style>
