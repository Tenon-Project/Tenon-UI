<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { updateUserInfoApi } from '@/shared/api/users'
import { protectPassword } from '@/scripts/utils/passwordTransport'
import message from '@/scripts/utils/message'
import { getApiErrorMessage, showRequestError } from '@/scripts/utils/apiError'
import { evaluatePasswordStrength, generateStrongPassword } from '@/shared/users/passwordGenerator'
import UserAvatar from '@/components/users/UserAvatar.vue'
import type { UserListItem } from '@/types/user'

const props = defineProps<{
  modelValue: boolean
  user: UserListItem | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: []
}>()

const { t } = useI18n()
const formRef = ref<HTMLElement | null>(null)
const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const submitting = ref(false)
const submitError = ref('')

const errors = reactive<Record<'password' | 'confirmPassword', string[]>>({
  password: [],
  confirmPassword: [],
})

const passwordStrength = computed(() => evaluatePasswordStrength(password.value))

function reset(): void {
  password.value = ''
  confirmPassword.value = ''
  showPassword.value = false
  submitting.value = false
  submitError.value = ''
  errors.password = []
  errors.confirmPassword = []
}

function handleGenerate(): void {
  const generated = generateStrongPassword(16)
  password.value = generated
  confirmPassword.value = generated
  showPassword.value = true
  errors.password = []
  errors.confirmPassword = []
}

async function handleCopy(): Promise<void> {
  if (!password.value) return
  try {
    await navigator.clipboard.writeText(password.value)
    message.showSuccess(null, t('userManagement.extraMessages.passwordCopied'))
  } catch {
    message.showWarning(null, t('common.feedback.operationFailed'))
  }
}

function validateField(field: 'password' | 'confirmPassword'): boolean {
  if (field === 'password') {
    if (!password.value) {
      errors.password = [t('common.validation.required')]
      return false
    }
    if (password.value.length < 6) {
      errors.password = [t('userManagement.validation.passwordComplexity')]
      return false
    }
    errors.password = []
    return true
  }
  if (!confirmPassword.value) {
    errors.confirmPassword = [t('common.validation.required')]
    return false
  }
  if (confirmPassword.value !== password.value) {
    errors.confirmPassword = [t('userManagement.extraValidation.passwordConfirmMismatch')]
    return false
  }
  errors.confirmPassword = []
  return true
}

function validate(): boolean {
  const ok1 = validateField('password')
  const ok2 = validateField('confirmPassword')
  if (!ok1 || !ok2) {
    const first = !ok1 ? 'password' : 'confirmPassword'
    void nextTick(() => {
      formRef.value?.querySelector<HTMLElement>(`[data-field="${first}"] input`)?.focus()
    })
    return false
  }
  return true
}

async function submit(): Promise<void> {
  if (submitting.value || !props.user) return
  submitError.value = ''
  if (!validate()) return
  submitting.value = true
  try {
    const encrypted = await protectPassword(password.value, 'password', 'encrypted_password')
    await updateUserInfoApi(props.user.id, encrypted)
    message.showSuccess(null, t('userManagement.extraMessages.passwordResetSuccess'))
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
  () => props.modelValue,
  (open) => {
    if (!open) reset()
  },
)
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="500"
    persistent
    @update:model-value="(val) => { if (!val) close() }"
  >
    <v-card>
      <v-card-title class="d-flex align-center justify-space-between">
        <div class="d-flex align-center ga-2">
          <v-icon icon="mdi-lock-reset" color="warning" size="20" />
          <span>{{ t('userManagement.dialogs.resetPassword') }}</span>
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
        <div v-if="user" class="reset-pwd-target mb-3">
          <UserAvatar :name="user.userName" :real-name="user.realName" :disabled="Boolean(user.disable)" :size="36" />
          <div class="min-w-0">
            <div class="font-weight-bold text-body-2 text-truncate">{{ user.userName }}</div>
            <div class="text-caption text-medium-emphasis text-truncate">
              {{ user.realName || user.email || t('userManagement.empty.notSet') }}
            </div>
          </div>
        </div>

        <v-alert type="warning" variant="tonal" density="compact" class="mb-4">
          {{ t('userManagement.hints.resetPasswordSessionWarning') }}
        </v-alert>

        <v-alert v-if="submitError" type="error" variant="tonal" density="compact" class="mb-4" role="alert">
          {{ submitError }}
        </v-alert>

        <v-form id="reset-user-password-form" novalidate @submit.prevent="submit">
          <div class="d-flex align-center justify-end ga-1 mb-2">
            <v-btn
              type="button"
              size="x-small"
              variant="tonal"
              color="primary"
              prepend-icon="mdi-key-plus"
              @click="handleGenerate"
            >
              {{ t('userManagement.extraActions.generatePassword') }}
            </v-btn>
            <v-btn
              v-if="password"
              type="button"
              size="x-small"
              variant="text"
              prepend-icon="mdi-content-copy"
              @click="handleCopy"
            >
              {{ t('userManagement.extraActions.copyPassword') }}
            </v-btn>
          </div>

          <v-text-field
            v-model="password"
            data-field="password"
            required
            :type="showPassword ? 'text' : 'password'"
            :label="t('userManagement.placeholders.newPassword')"
            :error-messages="errors.password"
            autocomplete="new-password"
            density="comfortable"
            variant="outlined"
            hide-details="auto"
            class="mb-3"
            @update:model-value="errors.password = []"
            @blur="validateField('password')"
          >
            <template #append-inner>
              <v-btn
                type="button"
                :icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                size="x-small"
                variant="text"
                :aria-label="showPassword ? t('userManagement.extraActions.hidePassword') : t('userManagement.extraActions.showPassword')"
                :aria-pressed="showPassword"
                @click="showPassword = !showPassword"
              />
            </template>
          </v-text-field>

          <div v-if="password" class="mb-5">
            <div class="d-flex align-center justify-space-between mb-1">
              <span class="text-caption font-weight-medium" :class="`text-${passwordStrength.color}`">
                {{ t(passwordStrength.labelKey) }}
              </span>
              <div class="d-flex flex-wrap ga-1">
                <v-chip size="x-small" :color="passwordStrength.hasMinLength ? 'success' : undefined" variant="tonal">
                  {{ t('userManagement.passwordStrength.ruleLength') }}
                </v-chip>
                <v-chip size="x-small" :color="passwordStrength.hasUpper ? 'success' : undefined" variant="tonal">
                  {{ t('userManagement.passwordStrength.ruleUpper') }}
                </v-chip>
                <v-chip size="x-small" :color="passwordStrength.hasLower ? 'success' : undefined" variant="tonal">
                  {{ t('userManagement.passwordStrength.ruleLower') }}
                </v-chip>
                <v-chip size="x-small" :color="passwordStrength.hasDigit ? 'success' : undefined" variant="tonal">
                  {{ t('userManagement.passwordStrength.ruleDigit') }}
                </v-chip>
                <v-chip size="x-small" :color="passwordStrength.hasSymbol ? 'success' : undefined" variant="tonal">
                  {{ t('userManagement.passwordStrength.ruleSymbol') }}
                </v-chip>
              </div>
            </div>
            <v-progress-linear
              :model-value="passwordStrength.score * 25"
              :color="passwordStrength.color"
              height="4"
              rounded
            />
          </div>

          <v-text-field
            v-model="confirmPassword"
            data-field="confirmPassword"
            required
            :type="showPassword ? 'text' : 'password'"
            :label="t('userManagement.extraFields.confirmPassword')"
            :error-messages="errors.confirmPassword"
            autocomplete="new-password"
            density="comfortable"
            variant="outlined"
            hide-details="auto"
            @update:model-value="errors.confirmPassword = []"
            @blur="validateField('confirmPassword')"
          />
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
          form="reset-user-password-form"
          color="warning"
          variant="flat"
          :loading="submitting"
          :disabled="submitting"
        >
          {{ t('userManagement.actions.resetPassword') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.reset-pwd-target {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.5);
}
</style>
