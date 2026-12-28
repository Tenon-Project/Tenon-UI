<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { deleteUserApi, getUserCascadePreviewApi } from '@/shared/api/users'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import UserAvatar from '@/components/users/UserAvatar.vue'
import type { UserCascadePreviewData, UserListItem } from '@/types/user'

const props = defineProps<{
  modelValue: boolean
  user: UserListItem | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  deleted: []
}>()

const { t } = useI18n()

const previewLoading = ref(false)
const submitting = ref(false)
const confirmInput = ref('')
const confirmError = ref('')
const preview = ref<UserCascadePreviewData | null>(null)
let previewSeq = 0

const targetName = computed(() => String(props.user?.userName || ''))
const isConfirmed = computed(() => Boolean(targetName.value) && confirmInput.value.trim() === targetName.value)

const impactItems = computed(() => {
  const data = preview.value
  if (!data) return []
  const c = data.cascade || {}
  const list = [
    { key: 'sessions', count: Number(data.sessions) || 0, label: t('userManagement.messages.disableCascadeSessions') },
    { key: 'login_devices', count: Number(c.login_devices) || 0, label: t('userManagement.cascade.loginDevices') },
    { key: 'drift_profiles', count: Number(data.drift_profiles) || 0, label: t('userManagement.messages.disableCascadeDriftProfiles') },
    { key: 'scheduled_tasks', count: Number(data.scheduled_tasks) || 0, label: t('userManagement.messages.disableCascadeScheduledTasks') },
    { key: 'messages', count: Number(c.messages) || 0, label: t('userManagement.cascade.messages') },
    { key: 'recovery_codes', count: Number(c.recovery_codes) || 0, label: t('userManagement.cascade.recoveryCodes') },
    { key: 'audit_logs', count: Number(c.audit_logs) || 0, label: t('userManagement.cascade.auditLogs') },
  ]
  return list.filter((item) => item.count > 0)
})

async function loadPreview(uid: number): Promise<void> {
  const seq = ++previewSeq
  preview.value = null
  previewLoading.value = true
  try {
    const res = await getUserCascadePreviewApi(uid)
    if (seq !== previewSeq) return
    preview.value = (res?.data || {}) as UserCascadePreviewData
  } catch {
    if (seq === previewSeq) preview.value = null
  } finally {
    if (seq === previewSeq) previewLoading.value = false
  }
}

async function confirmDelete(): Promise<void> {
  if (!props.user || submitting.value) return
  if (!isConfirmed.value) {
    confirmError.value = t('userManagement.extraValidation.confirmUsernameMismatch')
    return
  }
  const code = await collectOperationTwoFactorCode()
  if (code === null) return

  submitting.value = true
  try {
    await deleteUserApi(props.user.id, code)
    message.showSuccess(null, t('userManagement.extraMessages.userDeleted', { name: props.user.userName }))
    emit('deleted')
    emit('update:modelValue', false)
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    submitting.value = false
  }
}

function close(): void {
  if (submitting.value) return
  emit('update:modelValue', false)
}

watch(
  () => [props.modelValue, props.user?.id] as const,
  ([open, uid]) => {
    confirmInput.value = ''
    confirmError.value = ''
    if (open && uid) {
      void loadPreview(Number(uid))
    } else {
      previewSeq += 1
      preview.value = null
    }
  },
  { immediate: true },
)
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="520"
    persistent
    @update:model-value="(val) => { if (!val) close() }"
  >
    <v-card>
      <v-card-title class="d-flex align-center justify-space-between">
        <div class="d-flex align-center ga-2">
          <v-icon icon="mdi-delete-alert-outline" color="error" size="20" />
          <span>{{ t('userManagement.extraDialogs.deleteUser') }}</span>
        </div>
        <v-btn
          icon="mdi-close"
          variant="text"
          size="small"
          :aria-label="t('common.actions.close')"
          :disabled="submitting"
          @click="close"
        />
      </v-card-title>
      <v-divider />

      <v-card-text class="d-flex flex-column ga-3">
        <div v-if="user" class="delete-target">
          <UserAvatar :name="user.userName" :real-name="user.realName" :disabled="Boolean(user.disable)" :size="38" />
          <div class="min-w-0">
            <div class="font-weight-bold text-body-2 text-truncate">{{ user.userName }}</div>
            <div class="text-caption text-medium-emphasis text-truncate">
              {{ [user.realName, user.email].filter(Boolean).join(' · ') || t('userManagement.empty.notSet') }}
            </div>
          </div>
        </div>

        <v-alert type="error" variant="tonal" density="compact">
          {{ t('userManagement.hints.deleteIrreversible') }}
        </v-alert>

        <v-progress-linear v-if="previewLoading" indeterminate color="primary" rounded />

        <v-list v-else-if="impactItems.length > 0" density="compact" class="bg-surface-variant rounded-lg">
          <v-list-item v-for="item in impactItems" :key="item.key">
            <template #prepend>
              <v-icon icon="mdi-database-alert-outline" color="error" size="18" class="mr-2" />
            </template>
            <v-list-item-title class="text-body-2">{{ item.label }}</v-list-item-title>
            <template #append>
              <v-chip size="small" color="error" variant="tonal">{{ item.count }}</v-chip>
            </template>
          </v-list-item>
        </v-list>

        <v-form id="delete-user-confirm-form" novalidate @submit.prevent="confirmDelete">
          <v-text-field
            v-model="confirmInput"
            :label="t('userManagement.hints.confirmUsernameLabel', { username: targetName })"
            :placeholder="targetName"
            :error-messages="confirmError ? [confirmError] : []"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            density="comfortable"
            variant="outlined"
            hide-details="auto"
            @update:model-value="confirmError = ''"
          />
        </v-form>
      </v-card-text>

      <v-divider />
      <v-card-actions>
        <v-spacer />
        <v-btn type="button" variant="text" :disabled="submitting" autofocus @click="close">
          {{ t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          type="submit"
          form="delete-user-confirm-form"
          color="error"
          variant="flat"
          :loading="submitting"
          :disabled="submitting || !isConfirmed"
        >
          {{ t('userManagement.extraActions.deleteUser') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.delete-target {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.5);
}
</style>
