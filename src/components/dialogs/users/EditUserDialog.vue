<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { updateUserInfoApi } from '@/shared/api/users'
import message from '@/scripts/utils/message'
import { getApiErrorMessage, showRequestError } from '@/scripts/utils/apiError'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'
import UserAvatar from '@/components/users/UserAvatar.vue'
import type { UpdateUserInfoPayload, UserListItem } from '@/types/user'

const props = defineProps<{
  modelValue: boolean
  user: UserListItem | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: []
}>()

const { t } = useI18n()
const messageCenter = useMessageCenter()
const showPhoneField = computed(
  () => messageCenter.phoneBindingEnabled.value || Boolean(props.user?.phone),
)

const formRef = ref<HTMLElement | null>(null)
const form = reactive({
  userName: '',
  realName: '',
  email: '',
  phone: '',
  maxLoginDevices: 3,
})

const initial = reactive({
  userName: '',
  realName: '',
  email: '',
  phone: '',
  maxLoginDevices: 3,
})

const errors = reactive<Record<'userName' | 'realName' | 'email' | 'phone' | 'maxLoginDevices', string[]>>({
  userName: [],
  realName: [],
  email: [],
  phone: [],
  maxLoginDevices: [],
})

const submitting = ref(false)
const submitError = ref('')
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{5,20}$/

const hasChanges = computed(() => (
  form.userName.trim() !== initial.userName
  || form.realName.trim() !== initial.realName
  || form.email.trim() !== initial.email
  || (showPhoneField.value && form.phone.trim() !== initial.phone)
  || Number(form.maxLoginDevices) !== initial.maxLoginDevices
))

function clearErrors(): void {
  errors.userName = []
  errors.realName = []
  errors.email = []
  errors.phone = []
  errors.maxLoginDevices = []
  submitError.value = ''
}

function hydrateFromUser(target: UserListItem | null): void {
  clearErrors()
  form.userName = String(target?.userName || '')
  form.realName = String(target?.realName || '')
  form.email = String(target?.email || '')
  form.phone = String(target?.phone || '')
  form.maxLoginDevices = Number(target?.maxLoginDevices ?? 3)
  initial.userName = form.userName
  initial.realName = form.realName
  initial.email = form.email
  initial.phone = form.phone
  initial.maxLoginDevices = form.maxLoginDevices
}

function validateField(field: keyof typeof errors): boolean {
  if (field === 'userName') {
    const val = form.userName.trim()
    if (!val) {
      errors.userName = [t('common.validation.required')]
      return false
    }
    if (val.length < 3 || val.length > 20) {
      errors.userName = [t('userManagement.validation.usernameLength')]
      return false
    }
    errors.userName = []
    return true
  }
  if (field === 'realName') {
    const val = form.realName.trim()
    if (val && (val.length < 2 || val.length > 20)) {
      errors.realName = [t('userManagement.validation.realNameLength')]
      return false
    }
    errors.realName = []
    return true
  }
  if (field === 'email') {
    const val = form.email.trim()
    if (val && !EMAIL_PATTERN.test(val)) {
      errors.email = [t('common.validation.email')]
      return false
    }
    errors.email = []
    return true
  }
  if (field === 'phone') {
    const val = form.phone.trim()
    if (showPhoneField.value && val && !PHONE_PATTERN.test(val)) {
      errors.phone = [t('userManagement.extraValidation.phoneInvalid')]
      return false
    }
    errors.phone = []
    return true
  }
  const num = Number(form.maxLoginDevices)
  if (!Number.isInteger(num) || num < 1 || num > 50) {
    errors.maxLoginDevices = [t('userManagement.validation.maxLoginDevices')]
    return false
  }
  errors.maxLoginDevices = []
  return true
}

function validate(): boolean {
  const fields: Array<keyof typeof errors> = ['userName', 'realName', 'email', 'phone', 'maxLoginDevices']
  let firstInvalid: keyof typeof errors | null = null
  for (const field of fields) {
    if (!validateField(field) && firstInvalid === null) firstInvalid = field
  }
  if (firstInvalid) {
    void nextTick(() => {
      formRef.value?.querySelector<HTMLElement>(`[data-field="${firstInvalid}"] input`)?.focus()
    })
    return false
  }
  return true
}

async function submit(): Promise<void> {
  if (submitting.value || !props.user) return
  submitError.value = ''
  if (!validate()) return
  if (!hasChanges.value) {
    message.showInfo(null, t('userManagement.hints.noChanges'))
    emit('update:modelValue', false)
    return
  }

  const patch: UpdateUserInfoPayload = {}
  const nextUserName = form.userName.trim()
  const nextRealName = form.realName.trim()
  const nextEmail = form.email.trim()
  const nextPhone = form.phone.trim()
  const nextMaxDevices = Number(form.maxLoginDevices)

  if (nextUserName !== initial.userName) patch.userName = nextUserName
  if (nextRealName !== initial.realName) patch.realName = nextRealName || null
  if (nextEmail !== initial.email) patch.email = nextEmail || null
  if (showPhoneField.value && nextPhone !== initial.phone) patch.phone = nextPhone || null
  if (nextMaxDevices !== initial.maxLoginDevices) patch.maxLoginDevices = nextMaxDevices

  submitting.value = true
  try {
    await updateUserInfoApi(props.user.id, patch)
    message.showSuccess(null, t('userManagement.messages.updated'))
    emit('saved')
    emit('update:modelValue', false)
  } catch (err) {
    submitError.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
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
  () => [props.modelValue, props.user] as const,
  ([open, target]) => {
    if (open) {
      void messageCenter.refreshMeta(true)
      hydrateFromUser(target)
    } else {
      clearErrors()
    }
  },
  { immediate: true },
)
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="560"
    scrollable
    persistent
    @update:model-value="(val) => { if (!val) close() }"
  >
    <v-card>
      <v-card-title class="d-flex align-center justify-space-between">
        <div class="d-flex align-center ga-2">
          <v-icon icon="mdi-account-edit-outline" color="primary" size="20" />
          <span>{{ t('userManagement.extraDialogs.editProfile') }}</span>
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

      <v-card-text>
        <div ref="formRef">
        <div v-if="user" class="edit-user-banner mb-4">
          <UserAvatar :name="user.userName" :real-name="user.realName" :disabled="Boolean(user.disable)" :size="40" />
          <div class="min-w-0">
            <div class="font-weight-bold text-body-1 text-truncate">{{ user.userName }}</div>
            <div class="text-caption text-medium-emphasis text-truncate">
              {{ user.realName || t('userManagement.empty.notSet') }}
              <span v-if="user.primaryGroupName"> · {{ user.primaryGroupName }}</span>
            </div>
          </div>
        </div>

        <v-alert v-if="submitError" type="error" variant="tonal" density="compact" class="mb-4" role="alert">
          {{ submitError }}
        </v-alert>

        <v-form id="edit-user-profile-form" novalidate @submit.prevent="submit">
          <v-row dense>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="form.userName"
                data-field="userName"
                required
                :label="t('userManagement.fields.username')"
                :hint="t('userManagement.validation.usernameLength')"
                persistent-hint
                :error-messages="errors.userName"
                autocomplete="off"
                autocorrect="off"
                autocapitalize="none"
                spellcheck="false"
                density="comfortable"
                variant="outlined"
                hide-details="auto"
                class="mb-2"
                @update:model-value="errors.userName = []"
                @blur="validateField('userName')"
              />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="form.realName"
                data-field="realName"
                :label="t('userManagement.fields.realName')"
                :error-messages="errors.realName"
                autocomplete="name"
                density="comfortable"
                variant="outlined"
                hide-details="auto"
                class="mb-2"
                @update:model-value="errors.realName = []"
                @blur="validateField('realName')"
              />
            </v-col>
            <v-col cols="12" :sm="showPhoneField ? 6 : 12">
              <v-text-field
                v-model="form.email"
                data-field="email"
                type="email"
                :label="t('userManagement.fields.emailAddress')"
                :error-messages="errors.email"
                autocomplete="email"
                autocorrect="off"
                autocapitalize="none"
                spellcheck="false"
                density="comfortable"
                variant="outlined"
                hide-details="auto"
                class="mb-2"
                @update:model-value="errors.email = []"
                @blur="validateField('email')"
              />
            </v-col>
            <v-col v-if="showPhoneField" cols="12" sm="6">
              <v-text-field
                v-model="form.phone"
                data-field="phone"
                type="tel"
                :label="t('messages.fields.phone')"
                placeholder="+8613800138000"
                :error-messages="errors.phone"
                autocomplete="tel"
                density="comfortable"
                variant="outlined"
                hide-details="auto"
                class="mb-2"
                @update:model-value="errors.phone = []"
                @blur="validateField('phone')"
              />
            </v-col>
            <v-col cols="12">
              <v-text-field
                v-model.number="form.maxLoginDevices"
                data-field="maxLoginDevices"
                type="number"
                min="1"
                max="50"
                required
                :label="t('userManagement.fields.maxLoginDevices')"
                :hint="t('userManagement.hints.maxLoginDevices')"
                persistent-hint
                :error-messages="errors.maxLoginDevices"
                density="comfortable"
                variant="outlined"
                hide-details="auto"
                @update:model-value="errors.maxLoginDevices = []"
                @blur="validateField('maxLoginDevices')"
              />
            </v-col>
          </v-row>
        </v-form>
        </div>
      </v-card-text>

      <v-divider />
      <v-card-actions>
        <v-spacer />
        <v-btn type="button" variant="text" :disabled="submitting" @click="close">
          {{ t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          type="submit"
          form="edit-user-profile-form"
          color="primary"
          variant="flat"
          :loading="submitting"
          :disabled="submitting"
        >
          {{ t('common.actions.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.edit-user-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.5);
}
</style>
