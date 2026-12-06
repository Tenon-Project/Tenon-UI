<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import message from "@/scripts/utils/message"
import localConfigUtils from "@/scripts/utils/localConfigUtils"
import dialogs from "@/scripts/utils/dialogs"
import { updatePasswordApi } from "@/shared/api/users"
import { protectPassword } from "@/scripts/utils/passwordTransport"

const { t } = useI18n()

const oldPassword = ref<string>("")
const newPassword = ref<string>("")
const newPassword2 = ref<string>("")
const formRef = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const saving = ref(false)
const saveError = ref('')

interface ChangePasswordRequest {
  oldPassword?: string
  newPassword?: string
  oldEncryptedPassword?: string
  newEncryptedPassword?: string
  code: string
}

const props = defineProps<{
  /** 仅用于独立预览和组件单测，生产入口不传递，避免触发真实后端请求。 */
  previewSecurity?: {
    forceTwoFactorBind?: boolean
    enable2FA?: boolean
  }
  previewVerify?: () => Promise<string> | string
  previewSave?: (payload: ChangePasswordRequest) => Promise<unknown> | unknown
}>()

const PasswordRules = [
  (value: string) => {
    if (value?.length >= 6) return true
    return t('userInfo.password.validation.minLength')
  }
]

const newPasswordRules = [
  (value: string) => {
    if (value?.length >= 6 && value === newPassword.value) return true
    else if (value !== newPassword.value) return t('userInfo.password.validation.mismatch')
    else return t('userInfo.password.validation.minLength')
  }
]

function loadSecurityState() {
  if (props.previewSecurity) {
    return {
      enable2FA: Boolean(props.previewSecurity.enable2FA),
      forceTwoFactorBind: Boolean(props.previewSecurity.forceTwoFactorBind),
    }
  }

  const userInfo = localConfigUtils.load_userinfo()
  const webConfig = localConfigUtils.load_web_config()
  return {
    enable2FA: Boolean(userInfo.enable2FA),
    forceTwoFactorBind: Boolean(webConfig.serverConfig?.forceTwoFactorBind),
  }
}

async function resolveTwoFactorCode() {
  const security = loadSecurityState()
  let twoFactorCode = ""
  if (security.forceTwoFactorBind || security.enable2FA) {
    twoFactorCode = props.previewVerify
      ? await props.previewVerify()
      : await dialogs.showVerifyTwoFactorDialog()
  }
  return twoFactorCode
}

async function changePassword() {
  const validation = await formRef.value?.validate()
  if (validation && !validation.valid) return

  saving.value = true
  saveError.value = ''
  try {
    const twoFactorCode = await resolveTwoFactorCode()
    const payload = props.previewSave
      ? { oldPassword: oldPassword.value, newPassword: newPassword2.value, code: twoFactorCode }
      : {
          ...await protectPassword(oldPassword.value, 'oldPassword', 'oldEncryptedPassword'),
          ...await protectPassword(newPassword2.value, 'newPassword', 'newEncryptedPassword'),
          code: twoFactorCode,
        }
    const res: any = props.previewSave ? await props.previewSave(payload) : await updatePasswordApi(payload)
    const hasExplicitStatus = res && typeof res === 'object' && Object.prototype.hasOwnProperty.call(res, 'status')
    if (res?.status === 1 || (props.previewSave && !hasExplicitStatus)) {
      message.showSuccess(null, t('userInfo.password.messages.changed'))
      oldPassword.value = ""
      newPassword.value = ""
      newPassword2.value = ""
    } else {
      saveError.value = t('userInfo.password.messages.changeFailed')
      message.showApiError(null, res, 'api.user.passwordOriginalWrong')
    }
  } catch (err: any) {
    saveError.value = t('userInfo.password.messages.changeFailed')
    message.showApiErrorMsg(null, err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-card class="password-card" elevation="0">
    <v-card-title class="password-card__title">
      <v-icon icon="mdi-lock-outline" size="20" />
      <span>{{ $t('userInfo.password.title') }}</span>
    </v-card-title>

    <v-divider/>

    <v-card-text class="password-card__body">
      <v-form ref="formRef" class="password-form" data-test="change-password-form">
        <div class="password-field">
          <label class="password-field__label" for="change-password-current">
            {{ $t('userInfo.password.current') }}
          </label>
          <v-text-field
            id="change-password-current"
            v-model="oldPassword"
            :aria-label="$t('userInfo.password.current')"
            type="password"
            :rules="PasswordRules"
            clearable
            variant="outlined"
            density="comfortable"
            required
            hide-details="auto"
            data-test="change-password-current"
          ></v-text-field>
        </div>

        <div class="password-field">
          <label class="password-field__label" for="change-password-new">
            {{ $t('userInfo.password.new') }}
          </label>
          <v-text-field
            id="change-password-new"
            v-model="newPassword"
            :aria-label="$t('userInfo.password.new')"
            type="password"
            :rules="PasswordRules"
            clearable
            variant="outlined"
            density="comfortable"
            required
            hide-details="auto"
            data-test="change-password-new"
          ></v-text-field>
        </div>

        <div class="password-field">
          <label class="password-field__label" for="change-password-repeat">
            {{ $t('userInfo.password.repeatNew') }}
          </label>
          <v-text-field
            id="change-password-repeat"
            v-model="newPassword2"
            :aria-label="$t('userInfo.password.repeatNew')"
            type="password"
            :rules="newPasswordRules"
            clearable
            variant="outlined"
            density="comfortable"
            required
            hide-details="auto"
            data-test="change-password-repeat"
          ></v-text-field>
        </div>

        <v-alert
          v-if="saveError"
          density="comfortable"
          type="error"
          variant="tonal"
          data-test="change-password-error"
        >
          {{ saveError }}
        </v-alert>
      </v-form>
    </v-card-text>

    <v-divider/>

    <v-card-actions class="password-card__actions">
      <v-spacer></v-spacer>
      <v-btn
        color="primary"
        variant="flat"
        class="password-card__save font-weight-medium"
        :loading="saving"
        :disabled="saving"
        data-test="change-password-save"
        @click="changePassword()"
      >
        {{ $t('common.actions.saveChanges') }}
      </v-btn>
    </v-card-actions>
  </v-card>
</template>

<style scoped>
.password-card {
  width: 100%;
  overflow: hidden;
}

.password-card__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 0;
  padding: 14px 20px;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
}

.password-card__body {
  padding: 20px;
}

.password-form {
  display: grid;
  gap: 14px;
}

.password-field {
  display: grid;
  gap: 6px;
}

.password-field__label {
  color: rgba(var(--v-theme-on-surface), 0.78);
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
}

.password-card__actions {
  min-height: 0;
  padding: 12px 20px;
}

.password-card__save {
  min-width: 120px;
}

@media (max-width: 640px) {
  .password-card__title {
    padding: 14px 16px;
  }

  .password-card__body {
    padding: 16px;
  }

  .password-card__actions {
    padding: 12px 16px;
  }

  .password-card__save {
    width: 100%;
  }
}
</style>
