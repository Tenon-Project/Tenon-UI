<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { hasPermission } from '@/shared/session/user'
import packageProxyApi from '@/shared/api/package_proxy'
import { PollingClient } from '@/shared/polling'
import GuardConfirmDialog from '@/features/guard-cards/surfaces/GuardConfirmDialog.vue'
import { useGuard } from '@/views/guard/composables/useGuard'
import message from '@/scripts/utils/message'
import dialogs from '@/scripts/utils/dialogs'
import { showRequestError } from '@/scripts/utils/apiError'

const { t } = useI18n()
const canRead = computed(() => hasPermission('package_proxy.read'))
const canConfigure = computed(() => canRead.value && hasPermission('package_proxy.configure'))
const canCleanup = computed(() => canRead.value && hasPermission('package_proxy.cleanup'))

const GIB = 1024 ** 3
const MIB = 1024 ** 2
const loading = ref(false)
const saving = ref(false)
const loadFailed = ref(false)
const capacity = ref<number | null>(null)
const autoClean = ref(false)
const original = ref<{ max_cache_bytes: number; lru_eviction_enabled: boolean } | null>(null)
const capacityBytes = computed(() => typeof capacity.value === 'number' ? Math.round(capacity.value * GIB) : NaN)
const validCapacity = computed(() => typeof capacity.value === 'number' && Number.isFinite(capacity.value) &&
  capacity.value >= 0 && Number.isSafeInteger(capacityBytes.value))
const dirty = computed(() => !!original.value &&
  (capacityBytes.value !== original.value.max_cache_bytes || autoClean.value !== original.value.lru_eviction_enabled))

let disposed = false
async function loadPolicy(): Promise<void> {
  if (!canRead.value || loading.value) return
  loading.value = true
  loadFailed.value = false
  try {
    const { data } = await packageProxyApi.getPolicy()
    if (disposed) return
    original.value = { max_cache_bytes: data.max_cache_bytes, lru_eviction_enabled: data.lru_eviction_enabled }
    capacity.value = data.max_cache_bytes / GIB
    autoClean.value = data.lru_eviction_enabled
  } catch (error) {
    if (disposed) return
    loadFailed.value = true
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    loading.value = false
  }
}

async function savePolicy(): Promise<void> {
  if (!canConfigure.value || !original.value || !validCapacity.value || !dirty.value || saving.value) return
  saving.value = true
  const payload = { max_cache_bytes: capacityBytes.value, lru_eviction_enabled: autoClean.value }
  try {
    await packageProxyApi.updatePolicy(payload)
    if (disposed) return
    original.value = payload
    capacity.value = payload.max_cache_bytes / GIB
    message.showSuccess(null, t('settings.messages.saved'))
  } catch (error) {
    if (!disposed) showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

const { run, confirmPreflight, confirmOpen, completeConfirm, cancelConfirm } = useGuard()
const cleanupDialog = ref(false)
const cleanupMiB = ref<number | null>(0)
const cleanupRunning = ref(false)
const validTarget = computed(() => typeof cleanupMiB.value === 'number' &&
  Number.isInteger(cleanupMiB.value) && cleanupMiB.value >= 0 && Number.isSafeInteger(cleanupMiB.value * MIB))
const cleanupTicket = ref('')
let cleanupDeadline = 0

async function confirmCleanup(): Promise<void> {
  if (!canCleanup.value || cleanupRunning.value || cleanupTicket.value || !validTarget.value) return
  cleanupDialog.value = false
  cleanupRunning.value = true
  try {
    const payload = { target_free_bytes: (cleanupMiB.value ?? 0) * MIB }
    const submit = async (token?: string) => {
      const { data } = await packageProxyApi.triggerCleanup(payload, token)
      if (data.pending_approval) {
        message.showSuccess(null, t('packageProxy.pendingApproval'))
        return
      }
      if (!data.accepted || !data.ticket) throw new Error(t('common.feedback.operationFailed'))
      cleanupTicket.value = data.ticket
      cleanupDeadline = Date.now() + 300000
      message.showSuccess(null, t('packageProxy.cleanup.accepted'))
    }
    const result = await run({ kind: 'package_proxy.cleanup', payload,
      submit: receipt => submit(receipt.token), submitPending: () => submit() })
    if (result.state === 'denied') throw new Error(result.message)
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    cleanupRunning.value = false
  }
}

function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(unit ? 2 : 0)} ${units[unit]}`
}

const cleanupUpdates = new PollingClient(async signal => {
  if (Date.now() > cleanupDeadline) {
    cleanupTicket.value = ''
    showRequestError(message, null, new Error(t('packageProxy.cleanupTimeout')), t('packageProxy.cleanupTimeout'))
    return
  }
  const { data } = await packageProxyApi.cleanupResult(cleanupTicket.value, signal)
  if (signal.aborted || data.status === 'pending') return
  cleanupTicket.value = ''
  if (data.status === 'done') {
    const summary = t('packageProxy.cleanupResult', { count: data.evicted, size: formatBytes(data.freed_bytes), failed: data.failed_skipped })
    if (data.failed_skipped) showRequestError(message, null, new Error(summary), summary)
    else message.showSuccess(null, summary)
  } else {
    showRequestError(message, null, new Error(t('common.feedback.operationFailed')), t('common.feedback.operationFailed'))
  }
}, { interval: 3000, enabled: () => !!cleanupTicket.value && !document.hidden && canCleanup.value && !saving.value })

async function canLeaveSection(): Promise<boolean> {
  if (saving.value || cleanupRunning.value) return false
  if (!dirty.value) return true
  try {
    await dialogs.confirm(t('settings.messages.unsavedChangesTitle'), t('settings.messages.unsavedChanges'), 'warning')
    return true
  } catch {
    return false
  }
}
defineExpose({ canLeaveSection })

onMounted(() => { void loadPolicy(); cleanupUpdates.start() })
onUnmounted(() => { disposed = true; cleanupUpdates.stop(); cancelConfirm() })
</script>

<template>
  <div class="package-cache-settings">
    <v-alert v-if="!canRead" type="info" variant="tonal">
      {{ t('common.feedback.permissionDenied') }}
    </v-alert>
    <v-progress-linear v-else-if="loading" indeterminate color="primary" />
    <v-alert v-else-if="loadFailed" type="error" variant="tonal">
      {{ t('packageProxy.loadFailed') }}
      <template #append>
        <v-btn variant="text" @click="loadPolicy">{{ t('common.actions.retry') }}</v-btn>
      </template>
    </v-alert>
    <template v-else-if="original">
      <div class="package-cache-settings__heading">{{ t('packageProxy.cacheSection.policyTitle') }}</div>
      <v-form class="package-cache-settings__row" @submit.prevent="savePolicy">
        <v-text-field
          v-model.number="capacity"
          type="number"
          min="0"
          step="any"
          density="compact"
          variant="outlined"
          :label="t('packageProxy.capacity')"
          :disabled="!canConfigure || saving"
          hide-details
          data-test="package-cache-capacity"
          class="package-cache-settings__capacity"
        />
        <v-switch
          v-model="autoClean"
          color="primary"
          density="compact"
          :label="t('packageProxy.autoClean')"
          :disabled="!canConfigure || saving"
          hide-details
          data-test="package-cache-autoclean"
        />
        <v-btn
          v-if="canConfigure"
          type="submit"
          color="primary"
          variant="flat"
          size="small"
          :disabled="!validCapacity || !dirty"
          :loading="saving"
          data-test="package-cache-save"
        >
          {{ t('common.actions.save') }}
        </v-btn>
      </v-form>
    </template>

    <template v-if="canCleanup">
      <v-divider class="my-4" />
      <div class="package-cache-settings__row">
        <span class="package-cache-settings__heading">{{ t('packageProxy.cleanup.trigger') }}</span>
        <v-spacer />
        <v-btn
          color="warning"
          variant="tonal"
          prepend-icon="mdi-broom"
          size="small"
          :loading="cleanupRunning || !!cleanupTicket"
          data-test="package-cache-cleanup"
          @click="cleanupDialog = true"
        >
          {{ t('packageProxy.cleanup.trigger') }}
        </v-btn>
      </div>
      <GuardConfirmDialog
        v-if="confirmPreflight"
        v-model="confirmOpen"
        :preflight="confirmPreflight"
        :kind-label="t('packageProxy.cleanup.trigger')"
        :summary="t('packageProxy.cleanup.trigger')"
        @confirmed="completeConfirm"
        @cancelled="cancelConfirm"
      />
      <v-dialog v-model="cleanupDialog" max-width="460">
        <v-card>
          <v-card-title class="d-flex align-center">
            <v-icon icon="mdi-broom" color="warning" size="20" class="me-2" />
            {{ t('packageProxy.cleanup.trigger') }}
            <v-spacer />
            <v-btn icon="mdi-close" variant="text" size="small" @click="cleanupDialog = false" />
          </v-card-title>
          <v-divider />
          <v-card-text>
            <v-text-field
              v-model.number="cleanupMiB"
              type="number"
              min="0"
              step="1"
              density="compact"
              variant="outlined"
              :label="t('packageProxy.cleanupSize')"
              data-test="package-cache-cleanup-size"
            />
            <v-alert type="warning" variant="tonal" density="compact">
              {{ t('packageProxy.confirmCleanup') }}
            </v-alert>
          </v-card-text>
          <v-divider />
          <v-card-actions class="justify-end">
            <v-btn variant="text" @click="cleanupDialog = false">{{ t('common.actions.cancel') }}</v-btn>
            <v-btn color="error" variant="flat" :loading="cleanupRunning" :disabled="!validTarget"
              data-test="package-cache-cleanup-confirm" @click="confirmCleanup">
              {{ t('packageProxy.cleanup.trigger') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
  </div>
</template>

<style scoped>
.package-cache-settings {
  padding: 16px;
}
.package-cache-settings__heading {
  font-size: 14px;
  font-weight: 600;
}
.package-cache-settings__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  margin-top: 12px;
}
.package-cache-settings__capacity {
  flex: 1 1 200px;
  max-inline-size: 300px;
}
</style>
