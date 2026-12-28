<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { addUserApi } from '@/shared/api/users'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { getApiErrorMessage, showRequestError } from '@/scripts/utils/apiError'
import { protectPassword } from '@/scripts/utils/passwordTransport'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'
import { evaluatePasswordStrength, generateStrongPassword } from '@/shared/users/passwordGenerator'
import type { PermissionGroupSummary } from '@/types/permission'

const props = defineProps<{
  flag: boolean
}>()

const emit = defineEmits<{
  close: []
  created: []
}>()

const { t, te } = useI18n()
const messageCenter = useMessageCenter()
const phoneBindingEnabled = computed(() => messageCenter.phoneBindingEnabled.value)

const formRef = ref<HTMLElement | null>(null)
const userName = ref('')
const realName = ref('')
const email = ref('')
const phone = ref('')
const password = ref('')
const showPassword = ref(false)
const disable = ref(false)
const groupIds = ref<number[]>([])
const maxLoginDevices = ref<number>(3)
const advancedOpen = ref<string[]>([])

const submitting = ref(false)
const submitError = ref('')
const groupsLoading = ref(false)
const availableGroups = ref<PermissionGroupSummary[]>([])
let groupsSeq = 0

const errors = reactive<Record<'userName' | 'realName' | 'email' | 'phone' | 'password' | 'groupIds' | 'maxLoginDevices', string[]>>({
  userName: [],
  realName: [],
  email: [],
  phone: [],
  password: [],
  groupIds: [],
  maxLoginDevices: [],
})

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{5,20}$/

const passwordStrength = computed(() => evaluatePasswordStrength(password.value))

function groupTitle(group: PermissionGroupSummary): string {
  if (group.nameKey && te(group.nameKey)) return t(group.nameKey)
  return group.name
}

function onGroupIdsUpdate(val: number[] | null): void {
  groupIds.value = Array.isArray(val) ? val : []
}

function clearErrors(): void {
  errors.userName = []
  errors.realName = []
  errors.email = []
  errors.phone = []
  errors.password = []
  errors.groupIds = []
  errors.maxLoginDevices = []
  submitError.value = ''
}

function validateField(field: keyof typeof errors): boolean {
  if (field === 'userName') {
    const val = userName.value.trim()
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
    const val = realName.value.trim()
    if (val && (val.length < 2 || val.length > 20)) {
      errors.realName = [t('userManagement.validation.realNameLength')]
      return false
    }
    errors.realName = []
    return true
  }
  if (field === 'email') {
    const val = email.value.trim()
    if (val && !EMAIL_PATTERN.test(val)) {
      errors.email = [t('common.validation.email')]
      return false
    }
    errors.email = []
    return true
  }
  if (field === 'phone') {
    const val = phone.value.trim()
    if (phoneBindingEnabled.value && val && !PHONE_PATTERN.test(val)) {
      errors.phone = [t('userManagement.extraValidation.phoneInvalid')]
      return false
    }
    errors.phone = []
    return true
  }
  if (field === 'password') {
    if (!password.value) {
      errors.password = [t('common.validation.required')]
      return false
    }
    errors.password = []
    return true
  }
  if (field === 'maxLoginDevices') {
    const num = Number(maxLoginDevices.value)
    if (!Number.isInteger(num) || num < 1 || num > 50) {
      errors.maxLoginDevices = [t('userManagement.validation.maxLoginDevices')]
      return false
    }
    errors.maxLoginDevices = []
    return true
  }
  errors.groupIds = []
  return true
}

function validate(): boolean {
  const fields: Array<keyof typeof errors> = [
    'userName',
    'realName',
    'email',
    'phone',
    'password',
    'maxLoginDevices',
  ]
  let firstInvalidField: keyof typeof errors | null = null
  for (const field of fields) {
    const ok = validateField(field)
    if (!ok && firstInvalidField === null) {
      firstInvalidField = field
    }
  }
  if (firstInvalidField === 'maxLoginDevices') {
    advancedOpen.value = ['advanced']
  }
  if (firstInvalidField) {
    void nextTick(() => {
      const target = formRef.value?.querySelector<HTMLElement>(`[data-field="${firstInvalidField}"] input`)
      target?.focus()
    })
    return false
  }
  return true
}

function handleGeneratePassword(): void {
  password.value = generateStrongPassword(16)
  showPassword.value = true
  errors.password = []
}

async function handleCopyPassword(): Promise<void> {
  if (!password.value) return
  try {
    await navigator.clipboard.writeText(password.value)
    message.showSuccess(null, t('userManagement.extraMessages.passwordCopied'))
  } catch {
    message.showWarning(null, t('common.feedback.operationFailed'))
  }
}

async function loadGroups(): Promise<void> {
  const seq = ++groupsSeq
  groupsLoading.value = true
  try {
    const res = await permissionApi.listGroups('', 1, 100, { status: 'enabled' })
    if (seq !== groupsSeq) return
    availableGroups.value = res.list
    if (groupIds.value.length === 0) {
      const defaultUserGroup = res.list.find((g) => g.key === 'user')
      if (defaultUserGroup) {
        groupIds.value = [defaultUserGroup.id]
      }
    }
  } catch {
    if (seq === groupsSeq) availableGroups.value = []
  } finally {
    if (seq === groupsSeq) groupsLoading.value = false
  }
}

function resetForm(): void {
  userName.value = ''
  realName.value = ''
  email.value = ''
  phone.value = ''
  password.value = ''
  showPassword.value = false
  disable.value = false
  groupIds.value = []
  maxLoginDevices.value = 3
  advancedOpen.value = []
  submitting.value = false
  clearErrors()
}

async function submit(): Promise<void> {
  if (submitting.value) return
  submitError.value = ''
  if (!validate()) return
  submitting.value = true
  try {
    const passwordPayload = await protectPassword(password.value, 'password', 'encrypted_password')
    const payload: Record<string, unknown> = {
      userName: userName.value.trim(),
      realName: realName.value.trim() || null,
      email: email.value.trim() || null,
      ...passwordPayload,
      disable: disable.value,
      maxLoginDevices: Number(maxLoginDevices.value) || 3,
    }
    if (groupIds.value.length > 0) {
      payload.groupIds = [...groupIds.value]
    }
    if (phoneBindingEnabled.value && phone.value.trim()) {
      payload.phone = phone.value.trim()
    }
    const res = await addUserApi(payload as Parameters<typeof addUserApi>[0])
    const status = (res as { status?: number })?.status
    if (status !== 1) {
      const msg = getApiErrorMessage({ response: { data: res } }, t('common.feedback.operationFailed'))
      submitError.value = msg
      message.showApiErrorMsg(null, res as unknown as string, status)
      return
    }
    message.showApiSuccess(null, res as unknown as string, 'api.user.created')
    emit('created')
    emit('close')
  } catch (err) {
    submitError.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    submitting.value = false
  }
}

function close(): void {
  if (submitting.value) return
  emit('close')
}

watch(
  () => props.flag,
  (open) => {
    if (open) {
      clearErrors()
      void messageCenter.refreshMeta(true)
      void loadGroups()
    } else {
      groupsSeq += 1
      resetForm()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  groupsSeq += 1
})

defineExpose({
  userName,
  realName,
  email,
  phone,
  password,
  groupIds,
  maxLoginDevices,
  disable,
  errors,
  validate,
  submit,
})
</script>

<template>
  <v-dialog
    :model-value="flag"
    class="new-user-dialog"
    max-width="600"
    scrollable
    persistent
    @update:model-value="(val) => { if (!val) close() }"
  >
    <v-card>
      <v-card-title class="d-flex align-center justify-space-between">
        <div class="d-flex align-center ga-2">
          <v-icon icon="mdi-account-plus-outline" color="primary" size="20" />
          <span>{{ t('userManagement.dialogs.add') }}</span>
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

      <v-card-text class="new-user-dialog__body">
        <div ref="formRef">
        <v-form id="new-user-form" novalidate @submit.prevent="submit">
          <v-alert v-if="submitError" type="error" variant="tonal" density="compact" class="mb-4" role="alert">
            {{ submitError }}
          </v-alert>

          <div class="sm-form-section">
            <h3 class="sm-form-section__title">{{ t('userManagement.sections.basicIdentity') }}</h3>
            <v-row dense>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="userName"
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
                  @update:model-value="errors.userName = []"
                  @blur="validateField('userName')"
                />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="realName"
                  data-field="realName"
                  :label="t('userManagement.fields.realName')"
                  :error-messages="errors.realName"
                  autocomplete="name"
                  density="comfortable"
                  variant="outlined"
                  hide-details="auto"
                  @update:model-value="errors.realName = []"
                  @blur="validateField('realName')"
                />
              </v-col>
              <v-col cols="12" :sm="phoneBindingEnabled ? 6 : 12">
                <v-text-field
                  v-model="email"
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
                  @update:model-value="errors.email = []"
                  @blur="validateField('email')"
                />
              </v-col>
              <v-col v-if="phoneBindingEnabled" cols="12" sm="6">
                <v-text-field
                  v-model="phone"
                  data-field="phone"
                  type="tel"
                  :label="t('messages.fields.phone')"
                  placeholder="+8613800138000"
                  :error-messages="errors.phone"
                  autocomplete="tel"
                  density="comfortable"
                  variant="outlined"
                  hide-details="auto"
                  @update:model-value="errors.phone = []"
                  @blur="validateField('phone')"
                />
              </v-col>
            </v-row>
          </div>

          <div class="sm-form-section">
            <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-2">
              <h3 class="sm-form-section__title mb-0">{{ t('userManagement.sections.initialCredentials') }}</h3>
              <div class="d-flex align-center ga-1">
                <v-btn
                  type="button"
                  size="x-small"
                  variant="tonal"
                  color="primary"
                  prepend-icon="mdi-key-plus"
                  @click="handleGeneratePassword"
                >
                  {{ t('userManagement.extraActions.generatePassword') }}
                </v-btn>
                <v-btn
                  v-if="password"
                  type="button"
                  size="x-small"
                  variant="text"
                  prepend-icon="mdi-content-copy"
                  @click="handleCopyPassword"
                >
                  {{ t('userManagement.extraActions.copyPassword') }}
                </v-btn>
              </div>
            </div>

            <v-text-field
              v-model="password"
              data-field="password"
              required
              :type="showPassword ? 'text' : 'password'"
              :label="t('userManagement.fields.initialPassword')"
              :error-messages="errors.password"
              autocomplete="new-password"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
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

            <div v-if="password" class="password-strength mt-2">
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
          </div>

          <div class="sm-form-section">
            <h3 class="sm-form-section__title">{{ t('userManagement.sections.roleAssignment') }}</h3>
            <v-autocomplete
              :model-value="groupIds"
              data-field="groupIds"
              :items="availableGroups"
              :loading="groupsLoading"
              :item-title="groupTitle"
              item-value="id"
              :label="t('userManagement.fields.permission')"
              :hint="t('userManagement.hints.roleDefaultFallback')"
              persistent-hint
              :no-data-text="t('common.empty.noData')"
              multiple
              chips
              closable-chips
              clearable
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              @update:model-value="onGroupIdsUpdate"
            >
              <template #chip="{ props: chipProps, item }">
                <v-chip v-bind="chipProps" :color="item.raw?.badgeColor || 'primary'" variant="tonal" size="small">
                  {{ groupTitle(item.raw) }}
                </v-chip>
              </template>
              <template #item="{ props: itemProps, item }">
                <v-list-item
                  v-bind="itemProps"
                  :title="groupTitle(item.raw)"
                  :subtitle="item.raw?.description || item.raw?.key"
                >
                  <template #prepend>
                    <v-icon
                      icon="mdi-circle-medium"
                      :color="item.raw?.badgeColor || 'primary'"
                      size="20"
                      class="mr-1"
                    />
                  </template>
                  <template v-if="item.raw?.builtin" #append>
                    <v-chip size="x-small" variant="tonal">{{ t('permissionManagement.builtin') }}</v-chip>
                  </template>
                </v-list-item>
              </template>
            </v-autocomplete>
          </div>

          <v-expansion-panels v-model="advancedOpen" variant="accordion" class="mt-3">
            <v-expansion-panel value="advanced">
              <v-expansion-panel-title class="text-body-2 font-weight-medium">
                <v-icon icon="mdi-tune-vertical" size="18" class="mr-2" />
                {{ t('userManagement.sections.advancedOptions') }}
              </v-expansion-panel-title>
              <v-expansion-panel-text>
                <v-row dense>
                  <v-col cols="12" sm="6">
                    <v-text-field
                      v-model.number="maxLoginDevices"
                      data-field="maxLoginDevices"
                      type="number"
                      min="1"
                      max="50"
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
                  <v-col cols="12" sm="6" class="d-flex align-center">
                    <v-switch
                      v-model="disable"
                      color="warning"
                      :label="t('userManagement.fields.disabled')"
                      hide-details
                    />
                  </v-col>
                </v-row>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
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
          form="new-user-form"
          color="primary"
          variant="flat"
          :loading="submitting"
          :disabled="submitting"
        >
          {{ t('userManagement.actions.add') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
:global(.new-user-dialog:not(.v-overlay--active) > .v-overlay__scrim),
:global(.new-user-dialog:not(.v-overlay--active) > .v-overlay__content) {
  pointer-events: none;
}

.new-user-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.sm-form-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}

.sm-form-section__title {
  margin: 0 0 2px;
  font-size: 13px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.78);
}
</style>
