<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getUserCascadePreviewApi, updateUserInfoApi } from '@/shared/api/users'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import UserAvatar from '@/components/users/UserAvatar.vue'
import UserSelector from '@/components/users/UserSelector.vue'
import type { UpdateUserInfoPayload, UserCascadePreviewData, UserListItem } from '@/types/user'

const props = defineProps<{
  modelValue: boolean
  user: UserListItem | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  disabled: []
}>()

const { t } = useI18n()

const previewLoading = ref(false)
const submitting = ref(false)
const preview = ref<UserCascadePreviewData | null>(null)
const driftRecipientId = ref<number | null>(null)
let previewSeq = 0

const driftProfilesCount = computed(() => Number(preview.value?.drift_profiles) || 0)

const cascadeItems = computed(() => {
  const data = preview.value
  if (!data) return []
  const candidates = [
    { key: 'sessions', count: Number(data.sessions) || 0, label: t('userManagement.messages.disableCascadeSessions') },
    { key: 'ws_connections', count: Number(data.ws_connections) || 0, label: t('userManagement.messages.disableCascadeWsConnections') },
    { key: 'drift_profiles', count: Number(data.drift_profiles) || 0, label: t('userManagement.messages.disableCascadeDriftProfiles') },
    { key: 'scheduled_tasks', count: Number(data.scheduled_tasks) || 0, label: t('userManagement.messages.disableCascadeScheduledTasks') },
  ]
  return candidates.filter((item) => item.count > 0)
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

async function confirmDisable(): Promise<void> {
  if (!props.user || submitting.value) return
  submitting.value = true
  try {
    const payload: UpdateUserInfoPayload = { disable: true }
    if (driftProfilesCount.value > 0 && driftRecipientId.value) {
      payload.driftProfileRecipientId = driftRecipientId.value
    }
    await updateUserInfoApi(props.user.id, payload)
    message.showSuccess(null, t('userManagement.extraMessages.userDisabled', { name: props.user.userName }))
    emit('disabled')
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
    if (open && uid) {
      driftRecipientId.value = null
      void loadPreview(Number(uid))
    } else {
      previewSeq += 1
      preview.value = null
      driftRecipientId.value = null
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
          <v-icon icon="mdi-account-cancel-outline" color="warning" size="20" />
          <span>{{ t('userManagement.messages.disableCascadeTitle') }}</span>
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
        <div v-if="user" class="disable-target">
          <UserAvatar :name="user.userName" :real-name="user.realName" :size="36" />
          <div class="min-w-0">
            <div class="font-weight-bold text-body-2 text-truncate">{{ user.userName }}</div>
            <div class="text-caption text-medium-emphasis text-truncate">
              {{ user.realName || user.email || t('userManagement.empty.notSet') }}
            </div>
          </div>
        </div>

        <p class="text-body-2 mb-0">{{ t('userManagement.messages.disableCascadeSubtitle') }}</p>

        <v-progress-linear v-if="previewLoading" indeterminate color="primary" rounded />

        <v-list v-else-if="cascadeItems.length > 0" density="compact" class="bg-surface-variant rounded-lg">
          <v-list-item v-for="item in cascadeItems" :key="item.key">
            <template #prepend>
              <v-icon icon="mdi-alert-circle-outline" color="warning" size="18" class="mr-2" />
            </template>
            <v-list-item-title class="text-body-2">{{ item.label }}</v-list-item-title>
            <template #append>
              <v-chip size="small" color="warning" variant="tonal">{{ item.count }}</v-chip>
            </template>
          </v-list-item>
        </v-list>

        <v-alert v-else type="info" variant="tonal" density="compact">
          {{ t('userManagement.messages.disableCascadeGenericWarning') }}
        </v-alert>

        <div v-if="driftProfilesCount > 0 && user" class="mt-1">
          <div class="text-caption text-medium-emphasis mb-2">
            {{ t('userManagement.hints.driftRecipientHint', { count: driftProfilesCount }) }}
          </div>
          <UserSelector
            v-model="driftRecipientId"
            :label="t('userManagement.extraFields.driftRecipient')"
            :exclude-ids="[user.id]"
            enabled-only
            density="comfortable"
            hide-details="auto"
          />
        </div>
      </v-card-text>

      <v-divider />
      <v-card-actions>
        <v-spacer />
        <v-btn type="button" variant="text" :disabled="submitting" @click="close">
          {{ t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          type="button"
          color="warning"
          variant="flat"
          :loading="submitting || previewLoading"
          :disabled="submitting || previewLoading"
          @click="confirmDisable"
        >
          {{ t('userManagement.extraActions.disableUser') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.disable-target {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.5);
}
</style>
