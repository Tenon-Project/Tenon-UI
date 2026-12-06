<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { getNodeSystemOperationSummaryApi, submitNodeSystemOperationApi } from '@/shared/api/node_manager'

type SystemOperation = 'reboot' | 'shutdown'
type OperationStatus = Record<string, unknown>

const { t } = useI18n()

const props = defineProps<{
  nodeUuid: string | null
  nodeName: string | null
  online: boolean
  operationEvent?: OperationStatus | null
}>()

const dialog = ref(false)
const selected = ref<SystemOperation>('reboot')
const reason = ref('')
const shutdownConfirmation = ref('')
const submitting = ref(false)
const runningTaskCount = ref<number | null>(null)
const pluginRunningTaskCount = ref<number | null>(null)
const systemOperationEnabled = ref(false)
const activeOperationStatus = ref('')
const operationStatus = ref<OperationStatus | null>(null)

const actionLabel = computed(() => t(`node.control.systemOperations.actions.${selected.value}`))
const nodeOnlineLabel = computed(() => t(props.online
  ? 'node.control.systemOperations.online'
  : 'node.control.systemOperations.offline'))
const operationStatusLabel = computed(() => {
  const status = String(operationStatus.value?.status || '')
  return t(`node.control.systemOperations.status.${status}`, status)
})
const statusDetail = computed(() => t('node.control.systemOperations.details.status', {
  status: operationStatusLabel.value,
}))
const hasActiveOperation = computed(() => Boolean(activeOperationStatus.value))
const totalRunningTaskCount = computed(() => {
  if (runningTaskCount.value === null || pluginRunningTaskCount.value === null) return null
  return runningTaskCount.value + pluginRunningTaskCount.value
})
const canOpen = computed(() => (
  props.online
  && systemOperationEnabled.value
  && totalRunningTaskCount.value === 0
  && !hasActiveOperation.value
))
const canSubmit = computed(() => (
  canOpen.value
  && (!submitting.value)
  && (selected.value !== 'shutdown' || shutdownConfirmation.value === props.nodeName)
))

async function loadSummary() {
  if (!props.nodeUuid || !props.online) return
  try {
    const response = await getNodeSystemOperationSummaryApi(props.nodeUuid)
    const data = response?.data || {}
    runningTaskCount.value = Number(data.running_task_count ?? 0)
    pluginRunningTaskCount.value = data.plugin_running_task_count === null
      ? null
      : Number(data.plugin_running_task_count ?? 0)
    systemOperationEnabled.value = Boolean(data.system_operation_enabled)
    activeOperationStatus.value = String(data.active_operation_status || '')
  } catch {
    runningTaskCount.value = null
    pluginRunningTaskCount.value = null
    systemOperationEnabled.value = false
    activeOperationStatus.value = ''
  }
}

async function open(operation: SystemOperation) {
  selected.value = operation
  reason.value = ''
  shutdownConfirmation.value = ''
  await loadSummary()
  dialog.value = true
}

async function submit() {
  if (!props.nodeUuid || !canSubmit.value) return
  submitting.value = true
  try {
    const response = await submitNodeSystemOperationApi(props.nodeUuid, {
      operation: selected.value,
      idempotency_key: crypto.randomUUID(),
      reason: reason.value,
    })
    operationStatus.value = response?.data || null
    dialog.value = false
    message.showSuccess(null, t('node.control.systemOperations.messages.submitted', { action: actionLabel.value }))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemOperations.messages.submitFailed', { action: actionLabel.value }))
    await loadSummary()
  } finally {
    submitting.value = false
  }
}

watch([() => props.nodeUuid, () => props.online], () => {
  operationStatus.value = null
  runningTaskCount.value = null
  pluginRunningTaskCount.value = null
  systemOperationEnabled.value = false
  activeOperationStatus.value = ''
  void loadSummary()
}, { immediate: true })

watch(() => props.operationEvent, (value) => {
  if (value) operationStatus.value = value
})
</script>

<template>
  <div v-if="online" class="node-system-operations">
    <div class="node-system-operations__heading">
      <div class="node-system-operations__actions">
        <v-btn v-permission="'node.power.reboot'" size="small" color="warning" variant="tonal" prepend-icon="mdi-restart" :disabled="!canOpen" @click="open('reboot')">{{ $t('node.control.systemOperations.actions.reboot') }}</v-btn>
        <v-btn v-permission="'node.power.shutdown'" size="small" color="error" variant="tonal" prepend-icon="mdi-power" :disabled="!canOpen" @click="open('shutdown')">{{ $t('node.control.systemOperations.actions.shutdown') }}</v-btn>
      </div>
    </div>
    <p v-if="!systemOperationEnabled" class="node-system-operations__hint">{{ $t('node.control.systemOperations.hints.disabled') }}</p>
    <p v-else-if="totalRunningTaskCount !== null && totalRunningTaskCount > 0" class="node-system-operations__hint">{{ $t('node.control.systemOperations.hints.runningTasks', { count: totalRunningTaskCount }) }}</p>
    <p v-else-if="hasActiveOperation" class="node-system-operations__hint">{{ $t('node.control.systemOperations.hints.activeOperation') }}</p>
    <v-alert v-if="operationStatus" density="compact" variant="tonal" type="info" class="mt-2">
      {{ statusDetail }}<span v-if="operationStatus.error_message">{{ $t('node.control.systemOperations.details.error', { message: operationStatus.error_message }) }}</span>
    </v-alert>

    <v-dialog v-model="dialog" max-width="520" persistent>
      <v-card>
        <v-card-title>{{ actionLabel }}</v-card-title>
        <v-card-text>
          <p>{{ $t('node.control.systemOperations.details.node', { name: nodeName || '--' }) }}</p>
          <p>{{ $t('node.control.systemOperations.details.status', { status: nodeOnlineLabel }) }}</p>
          <p>{{ $t('node.control.systemOperations.details.runningTasks', { count: totalRunningTaskCount === null ? $t('node.control.systemOperations.checking') : totalRunningTaskCount }) }}</p>
          <v-alert v-if="selected === 'reboot'" type="warning" variant="tonal" density="compact">{{ $t('node.control.systemOperations.warnings.reboot') }}</v-alert>
          <v-alert v-else type="error" variant="tonal" density="compact">{{ $t('node.control.systemOperations.warnings.shutdown') }}</v-alert>
          <v-text-field v-model="reason" class="mt-3" :label="$t('node.control.systemOperations.reason')" maxlength="512" />
          <v-text-field v-if="selected === 'shutdown'" v-model="shutdownConfirmation" :label="$t('node.control.systemOperations.shutdownConfirmation')" :hint="nodeName || ''" persistent-hint />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" :disabled="submitting" @click="dialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn :color="selected === 'shutdown' ? 'error' : 'warning'" :loading="submitting" :disabled="!canSubmit" @click="submit">{{ selected === 'shutdown' ? $t('node.control.systemOperations.confirmShutdown') : $t('node.control.systemOperations.confirmReboot') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.node-system-operations { display: grid; gap: 10px; }
.node-system-operations__heading { display: flex; justify-content: space-between; gap: 16px; align-items: center; min-height: 40px; }
.node-system-operations__heading > div:first-child { min-width: 0; }
.node-system-operations__heading strong { display: block; font-size: 14px; }
.node-system-operations__hint { display: block; color: rgba(var(--v-theme-on-surface), .58); font-size: 12px; line-height: 1.5; margin: 3px 0 0; }
.node-system-operations__actions { display: flex; gap: 8px; flex-wrap: wrap; }

@media (max-width: 560px) {
  .node-system-operations__heading { align-items: flex-start; flex-direction: column; }
}
</style>
