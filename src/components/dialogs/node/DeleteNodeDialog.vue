<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import {
  batchDeleteNodesApi,
  deleteNodeApi,
  getNodeDeletePreflightApi,
  type NodeDeleteOptions,
  type NodeDeletePreflight,
} from '@/shared/api/node_manager'

export interface DeleteNodeTarget {
  uuid: string
  name: string
  online?: boolean
}

const props = withDefaults(defineProps<{
  modelValue: boolean
  targets: DeleteNodeTarget[]
}>(), {
  modelValue: false,
  targets: () => [],
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'deleted', payload: { nodeUuids: string[]; uninstallingTasks: Array<{ nodeUuid: string; taskId: string }> }): void
}>()

const { t } = useI18n()

const dialogOpen = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const isBatch = computed(() => props.targets.length > 1)
const singleTarget = computed(() => (props.targets.length === 1 ? props.targets[0] : null))

const preflightLoading = ref(false)
const submitting = ref(false)
const preflight = ref<NodeDeletePreflight | null>(null)
const uninstallAgent = ref(false)
const forceDelete = ref(false)
const useSavedCredential = ref(true)
const allowUnknownHost = ref(false)
const autoElevateRoot = ref(true)
const showPassword = ref(false)

const sshForm = reactive({
  host: '',
  port: 22,
  username: 'root',
  auth_method: 'password' as 'password' | 'private_key',
  password: '',
  private_key: '',
  passphrase: '',
})

const hasSavedCredential = computed(() => Boolean(preflight.value?.saved_credential?.exists))
const savedCredentialEndpoint = computed(() => {
  const cred = preflight.value?.saved_credential
  if (!cred?.exists) return ''
  return `${cred.username || 'root'}@${cred.host || '--'}:${cred.port || 22}`
})
const hasConflicts = computed(() => Boolean(preflight.value?.has_conflicts && preflight.value.conflicts.length > 0))
const isUninstallFailed = computed(() => preflight.value?.delete_state === 'uninstall_failed')
const needsManualSsh = computed(() => !isBatch.value && uninstallAgent.value && (!hasSavedCredential.value || !useSavedCredential.value))
const canSubmit = computed(() => {
  if (submitting.value || preflightLoading.value || props.targets.length === 0) return false
  if (!isBatch.value && hasConflicts.value && !forceDelete.value) return false
  if (needsManualSsh.value) {
    if (!sshForm.host.trim() || !sshForm.username.trim()) return false
    if (sshForm.auth_method === 'password' && !sshForm.password) return false
    if (sshForm.auth_method === 'private_key' && !sshForm.private_key.trim()) return false
  }
  return true
})

function resetState() {
  preflight.value = null
  uninstallAgent.value = false
  forceDelete.value = false
  useSavedCredential.value = true
  allowUnknownHost.value = false
  autoElevateRoot.value = true
  showPassword.value = false
  sshForm.host = ''
  sshForm.port = 22
  sshForm.username = 'root'
  sshForm.auth_method = 'password'
  sshForm.password = ''
  sshForm.private_key = ''
  sshForm.passphrase = ''
}

async function loadPreflight() {
  if (!singleTarget.value) return
  preflightLoading.value = true
  try {
    const res = await getNodeDeletePreflightApi(singleTarget.value.uuid)
    const data = (res?.data ?? res) as NodeDeletePreflight
    preflight.value = data
    useSavedCredential.value = Boolean(data?.saved_credential?.exists)
    if (data?.saved_credential?.exists) {
      sshForm.host = data.saved_credential.host || ''
      sshForm.port = data.saved_credential.port || 22
      sshForm.username = data.saved_credential.username || 'root'
    }
    if (data?.delete_state === 'uninstall_failed') {
      uninstallAgent.value = true
    }
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    preflightLoading.value = false
  }
}

watch(
  () => [props.modelValue, props.targets.map((item) => item.uuid).join(',')],
  ([open]) => {
    if (!open) {
      resetState()
      return
    }
    resetState()
    if (!isBatch.value && singleTarget.value) {
      void loadPreflight()
    }
  },
  { immediate: true },
)

async function submitDelete(skipUninstallOverride = false) {
  if (submitting.value || props.targets.length === 0) return
  const code = await collectOperationTwoFactorCode()
  if (code === null) return

  submitting.value = true
  try {
    if (isBatch.value) {
      const nodeUuids = props.targets.map((item) => item.uuid)
      const res = await batchDeleteNodesApi({
        node_uuids: nodeUuids,
        code,
        uninstall_agent: uninstallAgent.value,
        force: forceDelete.value,
      })
      const items = ((res?.data?.items ?? []) as Array<{ node_uuid: string; status: string; task_id?: string; error?: string }>)
      const uninstallingTasks = items
        .filter((item) => item.status === 'uninstalling' && item.task_id)
        .map((item) => ({ nodeUuid: item.node_uuid, taskId: String(item.task_id) }))
      const failedCount = items.filter((item) => item.status === 'error' || item.status === 'conflict').length
      if (failedCount > 0) {
        message.showWarning(
          null,
          t('node.deleteDialog.batchPartial', {
            total: items.length,
            failed: failedCount,
          }),
        )
      } else {
        message.showSuccess(null, t('node.deleteDialog.batchSubmitted'))
      }
      emit('deleted', { nodeUuids, uninstallingTasks })
      dialogOpen.value = false
      return
    }

    const target = singleTarget.value!
    const doUninstall = skipUninstallOverride ? false : uninstallAgent.value
    const options: NodeDeleteOptions = {
      code,
      uninstall_agent: doUninstall,
      force: forceDelete.value || skipUninstallOverride,
    }
    if (doUninstall) {
      options.use_saved_credential = hasSavedCredential.value && useSavedCredential.value
      options.allow_unknown_host = allowUnknownHost.value
      options.auto_elevate_root = autoElevateRoot.value
      if (!options.use_saved_credential) {
        options.ssh = {
          host: sshForm.host.trim(),
          port: Number(sshForm.port) || 22,
          username: sshForm.username.trim(),
          auth_method: sshForm.auth_method,
          ...(sshForm.auth_method === 'password'
            ? { password: sshForm.password }
            : { private_key: sshForm.private_key, passphrase: sshForm.passphrase }),
        }
      }
    }

    const res = await deleteNodeApi(target.uuid, options)
    const data = (res?.data ?? {}) as { delete_state?: string; task_id?: string }
    if (data.delete_state === 'uninstalling' && data.task_id) {
      message.showSuccess(null, t('node.deleteDialog.uninstallQueued'))
      emit('deleted', {
        nodeUuids: [target.uuid],
        uninstallingTasks: [{ nodeUuid: target.uuid, taskId: String(data.task_id) }],
      })
    } else {
      message.showSuccess(null, t('node.deleteDialog.deletedSuccess'))
      emit('deleted', { nodeUuids: [target.uuid], uninstallingTasks: [] })
    }
    dialogOpen.value = false
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <v-dialog v-model="dialogOpen" max-width="580" persistent>
    <v-card data-testid="delete-node-dialog">
      <v-card-title class="d-flex align-center ga-2 pt-4 px-5">
        <v-icon icon="mdi-delete-alert-outline" color="error" />
        <span>
          {{ isBatch ? $t('node.deleteDialog.batchTitle', { count: targets.length }) : $t('node.deleteDialog.title') }}
        </span>
      </v-card-title>

      <v-card-text class="px-5 pb-2 d-flex flex-column ga-3">
        <v-progress-linear v-if="preflightLoading" indeterminate color="primary" rounded />

        <template v-if="isBatch">
          <p class="text-body-2 mb-0">
            {{ $t('node.deleteDialog.batchDesc', { count: targets.length }) }}
          </p>
          <div class="d-flex flex-wrap ga-1">
            <v-chip v-for="item in targets.slice(0, 8)" :key="item.uuid" size="small" variant="tonal">
              {{ item.name || item.uuid }}
            </v-chip>
            <v-chip v-if="targets.length > 8" size="small" variant="outlined">
              +{{ targets.length - 8 }}
            </v-chip>
          </div>
        </template>

        <template v-else-if="singleTarget">
          <div class="d-flex align-center justify-space-between pa-3 rounded border">
            <div class="d-flex flex-column">
              <span class="text-subtitle-2 font-weight-bold">{{ preflight?.node_name || singleTarget.name }}</span>
              <code class="text-caption text-medium-emphasis">{{ singleTarget.uuid }}</code>
            </div>
            <v-chip
              size="x-small"
              variant="tonal"
              :color="(preflight?.online ?? singleTarget.online) ? 'success' : 'default'"
            >
              {{ (preflight?.online ?? singleTarget.online) ? $t('node.control.summary.online') : $t('node.control.summary.offline') }}
            </v-chip>
          </div>

          <v-alert v-if="isUninstallFailed" type="error" variant="tonal" density="compact">
            {{ $t('node.deleteDialog.uninstallFailedHint') }}
          </v-alert>

          <v-alert v-if="hasConflicts" type="warning" variant="tonal" density="compact">
            <div class="font-weight-medium mb-1">{{ $t('node.deleteDialog.conflictsTitle') }}</div>
            <ul class="pl-4 mb-2 text-body-2">
              <li v-for="item in preflight?.conflicts" :key="item.kind">{{ item.label }}</li>
            </ul>
            <v-checkbox
              v-model="forceDelete"
              data-testid="delete-node-force"
              density="compact"
              hide-details
              color="error"
              :label="$t('node.deleteDialog.forceConfirm')"
            />
          </v-alert>
        </template>

        <v-divider />

        <div>
          <v-switch
            v-model="uninstallAgent"
            data-testid="delete-node-uninstall-toggle"
            color="warning"
            density="compact"
            hide-details="auto"
            :label="$t('node.deleteDialog.uninstallToggle')"
            :hint="$t('node.deleteDialog.uninstallHint')"
            persistent-hint
          />
        </div>

        <v-checkbox
          v-if="isBatch"
          v-model="forceDelete"
          density="compact"
          hide-details
          color="error"
          :label="$t('node.deleteDialog.forceConfirm')"
        />

        <template v-if="uninstallAgent && !isBatch">
          <v-alert
            v-if="hasSavedCredential"
            type="info"
            variant="tonal"
            density="compact"
          >
            <div class="d-flex align-center justify-space-between ga-2 flex-wrap">
              <span>{{ $t('node.deleteDialog.savedCredentialSummary', { endpoint: savedCredentialEndpoint }) }}</span>
              <v-btn
                size="x-small"
                variant="text"
                @click="useSavedCredential = !useSavedCredential"
              >
                {{ useSavedCredential ? $t('node.deleteDialog.useTempSsh') : $t('node.deleteDialog.useSavedSsh') }}
              </v-btn>
            </div>
          </v-alert>

          <div v-if="needsManualSsh" class="d-flex flex-column ga-2 pa-3 rounded border">
            <div class="text-caption text-medium-emphasis">
              {{ $t('node.deleteDialog.tempSshDesc') }}
            </div>
            <div class="delete-ssh-grid">
              <v-text-field
                v-model="sshForm.host"
                density="compact"
                variant="outlined"
                hide-details
                :label="$t('node.control.install.form.host')"
              />
              <v-text-field
                v-model.number="sshForm.port"
                type="number"
                density="compact"
                variant="outlined"
                hide-details
                :label="$t('node.control.install.form.port')"
              />
              <v-text-field
                v-model="sshForm.username"
                density="compact"
                variant="outlined"
                hide-details
                :label="$t('node.control.install.form.username')"
              />
            </div>

            <v-btn-toggle
              v-model="sshForm.auth_method"
              mandatory
              density="compact"
              variant="outlined"
              divided
              color="primary"
            >
              <v-btn value="password" size="small">{{ $t('node.control.install.authMethods.password') }}</v-btn>
              <v-btn value="private_key" size="small">{{ $t('node.control.install.authMethods.privateKey') }}</v-btn>
            </v-btn-toggle>

            <v-text-field
              v-if="sshForm.auth_method === 'password'"
              v-model="sshForm.password"
              :type="showPassword ? 'text' : 'password'"
              :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.install.form.password')"
              @click:append-inner="showPassword = !showPassword"
            />
            <template v-else>
              <v-textarea
                v-model="sshForm.private_key"
                rows="3"
                density="compact"
                variant="outlined"
                hide-details
                :label="$t('node.control.install.form.privateKey')"
              />
              <v-text-field
                v-model="sshForm.passphrase"
                type="password"
                density="compact"
                variant="outlined"
                hide-details
                :label="$t('node.control.install.form.passphrase')"
              />
            </template>

            <div class="d-flex flex-wrap ga-4">
              <v-checkbox
                v-model="allowUnknownHost"
                density="compact"
                hide-details
                :label="$t('node.control.install.form.allowUnknownHost')"
              />
              <v-checkbox
                v-model="autoElevateRoot"
                density="compact"
                hide-details
                :label="$t('node.control.install.form.autoElevateRoot')"
              />
            </div>
          </div>
        </template>
      </v-card-text>

      <v-card-actions class="px-5 pb-4 pt-2 flex-wrap ga-2">
        <v-btn
          v-if="isUninstallFailed && !isBatch"
          color="warning"
          variant="tonal"
          :loading="submitting"
          @click="submitDelete(true)"
        >
          {{ $t('node.deleteDialog.skipUninstallDeleteOnly') }}
        </v-btn>
        <v-spacer />
        <v-btn variant="text" :disabled="submitting" @click="dialogOpen = false">
          {{ $t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          data-testid="delete-node-confirm"
          color="error"
          variant="flat"
          :loading="submitting"
          :disabled="!canSubmit"
          @click="submitDelete(false)"
        >
          {{ uninstallAgent ? $t('node.deleteDialog.confirmUninstallAndDelete') : $t('node.deleteDialog.confirmDeleteOnly') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.delete-ssh-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) 90px minmax(0, 1.2fr);
  gap: 8px;
}

@media (max-width: 520px) {
  .delete-ssh-grid {
    grid-template-columns: 1fr;
  }
}
</style>
