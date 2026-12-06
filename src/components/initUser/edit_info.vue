<script lang="ts">
import { defineComponent } from 'vue'
import message from "@/scripts/utils/message"
import validate from "@/scripts/utils/validate"
import { saveUserInfoApi, sendEmailCodeApi } from "@/shared/api/users"
import { getApiErrorMessage } from "@/scripts/utils/apiError"

interface FieldErrors {
  user_name: string[]
  email: string[]
  password1: string[]
  password2: string[]
  verify_code: string[]
}

export default defineComponent({
  name: "init_user_info",
  props: {
    initialUserName: {
      type: String,
      default: null,
    },
    initialEmail: {
      type: String,
      default: null,
    },
    emailConfiguredOverride: {
      type: [Boolean, String],
      default: null,
    },
    sendEmailCode: {
      type: Function,
      default: null,
    },
    saveUserInfo: {
      type: Function,
      default: null,
    },
  },
  data() {
    return {
      user_name: null as string | null,
      email: null as string | null,
      password1: null as string | null,
      password2: null as string | null,
      verify_code: null as string | null,
      showPassword: false,
      interval: null as number | null,
      timeoutHandle: null as number | null,
      sendingCode: false,
      errors: {
        user_name: [],
        email: [],
        password1: [],
        password2: [],
        verify_code: [],
      } as FieldErrors,
      formErrors: [] as string[],
    }
  },
  computed: {
    email_configured() {
      if (this.emailConfiguredOverride !== null && this.emailConfiguredOverride !== undefined) {
        return !!this.emailConfiguredOverride
      }
      return !!this.$web_config?.serverConfig?.email_configured
    },
    passwordStrength(): { value: number; text: string; color: string } {
      const p = this.password1 || ''
      if (!p) return { value: 0, text: '', color: '' }
      let score = 0
      if (p.length >= 6) score++
      if (p.length >= 8) score++
      if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++
      if (/\d/.test(p)) score++
      if (/[^a-zA-Z0-9]/.test(p)) score++

      if (score <= 2) return { value: 33, text: this.$t('install.admin.strength.weak') as string, color: 'error' }
      if (score <= 3) return { value: 66, text: this.$t('install.admin.strength.medium') as string, color: 'warning' }
      return { value: 100, text: this.$t('install.admin.strength.strong') as string, color: 'success' }
    },
  },
  created() {
    this.user_name = this.initialUserName ?? this.$user?.userName
    this.email = this.initialEmail ?? this.$user?.email
  },
  beforeUnmount() {
    if (this.timeoutHandle) {
      window.clearTimeout(this.timeoutHandle)
    }
  },
  methods: {
    clearError(field: keyof FieldErrors) {
      this.errors[field] = []
    },
    clearErrors() {
      (Object.keys(this.errors) as (keyof FieldErrors)[]).forEach(field => {
        this.errors[field] = []
      })
      this.formErrors = []
    },
    validateForm() {
      this.clearErrors()
      let valid = true
      const trimmedName = (this.user_name || '').trim()
      if (!trimmedName) {
        this.errors.user_name = [this.$t('userInfo.init.validation.usernameRequired') as string]
        valid = false
      } else if (trimmedName.length < 3 || trimmedName.length > 20) {
        this.errors.user_name = [this.$t('userInfo.init.validation.usernameLength') as string]
        valid = false
      }
      if (!validate.validateEmail(this.email ?? '')) {
        this.errors.email = [this.$t('userInfo.init.validation.emailInvalid') as string]
        valid = false
      }
      if (!this.password1) {
        this.errors.password1 = [this.$t('userInfo.init.validation.passwordRequired') as string]
        valid = false
      }
      if (!this.password2) {
        this.errors.password2 = [this.$t('userInfo.init.validation.passwordRequired') as string]
        valid = false
      }
      if (this.password1 && this.password2 && this.password1 !== this.password2) {
        this.errors.password2 = [this.$t('userInfo.password.validation.mismatch') as string]
        valid = false
      }
      if (this.email_configured && !this.verify_code) {
        this.errors.verify_code = [this.$t('userInfo.init.validation.verifyCodeRequired') as string]
        valid = false
      }
      return valid
    },
    applySubmitError(error: unknown) {
      const err = error as { response?: { data?: { code?: string; message?: { key?: string } }; status?: number } }
      const data = err?.response?.data || {}
      const code = data.code || data.message?.key
      const errorMessage = getApiErrorMessage(error, this.$t('common.feedback.operationFailed') as string) as string
      switch (code) {
        case 'api.user.usernameInvalid':
          this.errors.user_name = [errorMessage]
          break
        case 'api.user.emailVerifyMismatch':
          this.errors.email = [errorMessage]
          break
        case 'api.twoFactor.codeIncorrect':
          this.errors.verify_code = [errorMessage]
          break
        case 'api.user.passwordInvalid':
          this.errors.password1 = [errorMessage]
          break
        case 'api.common.paramsIncomplete':
          this.validateForm()
          break
        default:
          this.formErrors = [errorMessage]
      }
    },
    get_verify_code(): Promise<void> | void {
      if (this.sendingCode || this.interval) return
      this.clearError('email')
      if (!validate.validateEmail(this.email ?? '')) {
        this.errors.email = [this.$t('userInfo.init.validation.emailInvalid') as string]
        return
      }
      const sendEmailCode = this.sendEmailCode || sendEmailCodeApi
      this.sendingCode = true
      return sendEmailCode({ email: this.email ?? '' }).then((res: any) => {
        const data = res.data
        if (!data) return
        message.showSuccess(this, this.$t('twoFactor.messages.emailSent') as string)
        this.interval = data.interval
        this.startTimeout()
      }).catch((err: unknown) => {
        message.showApiError(this, err)
      }).finally(() => {
        this.sendingCode = false
      })
    },
    submit(): Promise<unknown> | void {
      if (!this.validateForm()) return
      const saveUserInfo = this.saveUserInfo || saveUserInfoApi
      return saveUserInfo({
        user_name: this.user_name,
        email: this.email,
        password: this.password1,
        verify_code: this.verify_code || '',
      }).catch((error: unknown) => {
        this.applySubmitError(error)
        throw error
      })
    },
    startTimeout(): void {
      this.timeoutHandle = window.setTimeout(() => {
        if (this.interval === null) return
        this.interval = this.interval - 1
        if (this.interval > 1) {
          this.startTimeout()
        } else {
          this.interval = null
        }
      }, 1000)
    },
  },
})
</script>

<template>
  <section class="init-user-info" data-test="init-user-info">
    <header class="init-section-heading">
      <h2>{{ $t('userInfo.init.steps.editInfo') }}</h2>
    </header>

    <v-alert
      v-if="formErrors.length"
      type="error"
      variant="tonal"
      density="comfortable"
      data-test="init-user-form-error"
    >
      {{ formErrors[0] }}
    </v-alert>

    <div class="init-user-info__fields">
      <div class="init-user-info__grid">
        <label class="init-user-info__field">
          <span>{{ $t('userInfo.basic.fields.username') }}</span>
          <v-text-field
            v-model="user_name"
            :aria-label="$t('userInfo.basic.fields.username')"
            :placeholder="$t('userInfo.init.placeholders.username')"
            :error-messages="errors.user_name"
            maxlength="20"
            prepend-inner-icon="mdi-account-outline"
            variant="outlined"
            density="comfortable"
            color="primary"
            hide-details="auto"
            required
            data-test="init-user-username"
            @update:model-value="clearError('user_name')"
          />
        </label>

        <label class="init-user-info__field">
          <span>{{ $t('userInfo.basic.fields.email') }}</span>
          <v-text-field
            v-model="email"
            :aria-label="$t('userInfo.basic.fields.email')"
            :placeholder="$t('userInfo.init.placeholders.email')"
            :error-messages="errors.email"
            type="email"
            prepend-inner-icon="mdi-email-outline"
            variant="outlined"
            density="comfortable"
            color="primary"
            hide-details="auto"
            required
            data-test="init-user-email"
            @update:model-value="clearError('email')"
          />
        </label>
      </div>

      <div class="init-user-info__grid">
        <label class="init-user-info__field">
          <span>{{ $t('common.fields.password') }}</span>
          <v-text-field
            v-model="password1"
            :aria-label="$t('common.fields.password')"
            :placeholder="$t('userInfo.init.placeholders.password')"
            :error-messages="errors.password1"
            :type="showPassword ? 'text' : 'password'"
            prepend-inner-icon="mdi-lock-outline"
            :append-inner-icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
            variant="outlined"
            density="comfortable"
            color="primary"
            hide-details="auto"
            required
            data-test="init-user-password"
            @click:append-inner="showPassword = !showPassword"
            @update:model-value="clearError('password1')"
          />
        </label>

        <label class="init-user-info__field">
          <span>{{ $t('userInfo.init.fields.confirmPassword') }}</span>
          <v-text-field
            v-model="password2"
            :aria-label="$t('userInfo.init.fields.confirmPassword')"
            :placeholder="$t('userInfo.init.placeholders.confirmPassword')"
            :error-messages="errors.password2"
            :type="showPassword ? 'text' : 'password'"
            prepend-inner-icon="mdi-lock-check-outline"
            variant="outlined"
            density="comfortable"
            color="primary"
            hide-details="auto"
            required
            data-test="init-user-password-confirm"
            @update:model-value="clearError('password2')"
          />
        </label>
      </div>

      <div v-if="password1" class="init-user-info__strength" data-test="init-user-password-strength">
        <div class="init-user-info__strength-head">
          <span>{{ $t('install.admin.passwordStrength') }}</span>
          <strong :class="`text-${passwordStrength.color}`">{{ passwordStrength.text }}</strong>
        </div>
        <v-progress-linear
          :model-value="passwordStrength.value"
          :color="passwordStrength.color"
          height="5"
          rounded
        />
      </div>

      <div v-if="email_configured" class="init-user-info__field">
        <span>{{ $t('twoFactor.fields.code') }}</span>
        <div class="init-user-info__verify-row">
          <v-text-field
            v-model="verify_code"
            :aria-label="$t('twoFactor.fields.code')"
            :placeholder="$t('userInfo.init.placeholders.verifyCode')"
            :error-messages="errors.verify_code"
            type="text"
            inputmode="numeric"
            prepend-inner-icon="mdi-shield-key-outline"
            variant="outlined"
            density="comfortable"
            color="primary"
            hide-details="auto"
            required
            data-test="init-user-verify-code"
            @update:model-value="clearError('verify_code')"
          />

          <v-btn
            class="init-user-info__send-code"
            color="primary"
            variant="tonal"
            rounded="lg"
            :loading="sendingCode"
            :disabled="!!interval || sendingCode"
            data-test="init-user-send-code"
            @click="get_verify_code"
          >
            {{ interval ? $t('twoFactor.cooldown', { seconds: interval }) : $t('twoFactor.actions.sendCode') }}
          </v-btn>
        </div>
      </div>

      <v-alert
        v-else
        type="info"
        variant="tonal"
        density="compact"
        data-test="init-user-email-not-configured"
      >
        {{ $t('userInfo.init.emailNotConfigured') }}
      </v-alert>
    </div>
  </section>
</template>

<style scoped>
.init-user-info {
  display: grid;
  gap: 20px;
}

.init-section-heading {
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.init-section-heading h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 800;
  color: rgb(var(--v-theme-on-surface));
}

.init-user-info__fields {
  display: grid;
  gap: 16px;
}

.init-user-info__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.init-user-info__field {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.init-user-info__field > span {
  font-size: 13px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
}

.init-user-info :deep(.v-field) {
  border-radius: var(--sm-radius);
}

.init-user-info__strength {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-surface-variant), 0.35);
}

.init-user-info__strength-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--sm-muted);
}

.init-user-info__verify-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: start;
}

.init-user-info__send-code {
  min-width: 136px;
  height: 48px;
}

@media (max-width: 640px) {
  .init-user-info__grid,
  .init-user-info__verify-row {
    grid-template-columns: 1fr;
  }

  .init-user-info__send-code {
    width: 100%;
  }
}
</style>
