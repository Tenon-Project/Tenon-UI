<template>
  <section class="install-step">
    <header class="install-section-heading">
      <h2>{{ $t('install.admin.title') }}</h2>
    </header>

    <v-form ref="form" class="install-admin-form" data-test="install-admin-form">
      <div class="install-grid install-grid--two">
        <label class="install-field">
          <span>{{ $t('install.admin.username') }}</span>
          <v-text-field
            v-model="form.username"
            :aria-label="$t('install.admin.username')"
            :placeholder="$t('install.admin.placeholders.username')"
            :rules="[rules.required, rules.username]"
            maxlength="20"
            prepend-inner-icon="mdi-account-outline"
            :suffix="`${form.username.length} / 20`"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            required
            data-test="install-admin-username"
          />
        </label>
        <label class="install-field">
          <span>{{ $t('install.admin.realName') }}</span>
          <v-text-field
            v-model="form.real_name"
            :aria-label="$t('install.admin.realName')"
            :placeholder="$t('install.admin.placeholders.realName')"
            :rules="[rules.required, rules.realName]"
            maxlength="50"
            prepend-inner-icon="mdi-card-account-details-outline"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            required
            data-test="install-admin-real-name"
          />
        </label>
      </div>

      <div class="install-grid">
        <label class="install-field">
          <span>{{ $t('install.admin.email') }}</span>
          <v-text-field
            v-model="form.email"
            :aria-label="$t('install.admin.email')"
            :placeholder="$t('install.admin.placeholders.email')"
            :rules="[rules.required, rules.email]"
            prepend-inner-icon="mdi-email-outline"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            required
            data-test="install-admin-email"
          />
        </label>
      </div>

      <div class="install-grid install-grid--two">
        <label class="install-field">
          <span>{{ $t('install.admin.password') }}</span>
          <v-text-field
            v-model="form.password"
            :aria-label="$t('install.admin.password')"
            :placeholder="$t('install.admin.placeholders.password')"
            :type="showPassword ? 'text' : 'password'"
            :append-inner-icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
            :rules="[rules.required, rules.password]"
            prepend-inner-icon="mdi-lock-outline"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            required
            data-test="install-admin-password"
            @click:append-inner="showPassword = !showPassword"
          />
        </label>

        <label class="install-field">
          <span>{{ $t('install.admin.confirmPassword') }}</span>
          <v-text-field
            v-model="form.confirm_password"
            :aria-label="$t('install.admin.confirmPassword')"
            :placeholder="$t('install.admin.placeholders.confirmPassword')"
            :type="showPassword ? 'text' : 'password'"
            :rules="[rules.required, rules.confirmPassword]"
            prepend-inner-icon="mdi-lock-check-outline"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            required
            data-test="install-admin-confirm-password"
          />
        </label>
      </div>

      <div v-if="form.password" class="install-password-strength" data-test="install-admin-password-strength">
        <div class="install-password-strength__head">
          <span>{{ $t('install.admin.passwordStrength') }}</span>
          <strong :class="passwordStrength.color">{{ passwordStrength.text }}</strong>
        </div>
        <v-progress-linear
          :model-value="passwordStrength.value"
          :color="passwordStrength.color.replace('text-', '')"
          height="5"
          rounded
        />
        <div class="password-checklist">
          <span
            v-for="check in passwordChecklist"
            :key="check.key"
            class="password-checklist__item"
            :class="{ 'is-passed': check.passed }"
          >
            <v-icon :icon="check.passed ? 'mdi-check' : 'mdi-circle-small'" size="16" />
            {{ check.label }}
          </span>
        </div>
      </div>
    </v-form>
  </section>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { validateAdminApi } from "@/shared/api/install"
import { getApiMessage } from "@/scripts/utils/apiMessage"

interface AdminForm {
  username: string
  password: string
  confirm_password: string
  email: string
  real_name: string
}

interface PasswordStrength {
  value: number
  text: string
  color: string
}

export default defineComponent({
  name: "StepAdmin",
  props: {
    adminValidator: {
      type: Function,
      default: null,
    },
  },
  data() {
    const self = this as unknown as { form: AdminForm }
    return {
      showPassword: false,
      form: {
        username: '',
        password: '',
        confirm_password: '',
        email: '',
        real_name: '',
      } as AdminForm,
      rules: {
        required: (v: unknown) => !!v || this.$t('common.validation.required') as string,
        username: (v: string) => /^[a-zA-Z0-9_]{3,20}$/.test(v) || this.$t('install.admin.validation.username') as string,
        password: (v: string) => {
          if (v.length < 6) return this.$t('install.admin.validation.passwordLength') as string
          if (!/[a-zA-Z]/.test(v)) return this.$t('install.admin.validation.passwordLetter') as string
          if (!/\d/.test(v)) return this.$t('install.admin.validation.passwordNumber') as string
          return true
        },
        confirmPassword: (v: string) => v === self.form.password || this.$t('install.admin.validation.passwordMismatch') as string,
        email: (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) || this.$t('install.admin.validation.email') as string,
        realName: (v: string) => {
          if (v.length > 50) return this.$t('install.admin.validation.realNameLength') as string
          if (/[<>"'&]/.test(v)) return this.$t('install.admin.validation.realNameIllegal') as string
          return true
        },
      },
    }
  },
  computed: {
    passwordStrength(): PasswordStrength {
      const p = this.form.password
      if (!p) return { value: 0, text: '', color: '' }
      let score = 0
      if (p.length >= 6) score++
      if (p.length >= 8) score++
      if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++
      if (/\d/.test(p)) score++
      if (/[^a-zA-Z0-9]/.test(p)) score++

      if (score <= 2) return { value: 33, text: this.$t('install.admin.strength.weak') as string, color: 'text-red' }
      if (score <= 3) return { value: 66, text: this.$t('install.admin.strength.medium') as string, color: 'text-orange' }
      return { value: 100, text: this.$t('install.admin.strength.strong') as string, color: 'text-green' }
    },
    passwordChecklist() {
      const p = this.form.password
      return [
        { key: 'length', passed: p.length >= 6, label: this.$t('install.admin.passwordChecklist.length') as string },
        { key: 'letter', passed: /[a-zA-Z]/.test(p), label: this.$t('install.admin.passwordChecklist.letter') as string },
        { key: 'number', passed: /\d/.test(p), label: this.$t('install.admin.passwordChecklist.number') as string },
        { key: 'match', passed: Boolean(p) && p === this.form.confirm_password, label: this.$t('install.admin.passwordChecklist.match') as string },
      ]
    },
  },
  methods: {
    async validateForm(): Promise<boolean> {
      const form = this.$refs.form as { validate: () => Promise<{ valid: boolean }> } | undefined
      const { valid } = (await form?.validate()) ?? { valid: false }
      return valid
    },
    async validate(): Promise<{ valid: boolean; error?: string; data?: AdminForm }> {
      if (!(await this.validateForm())) {
        return { valid: false, error: this.$t('common.validation.checkInput') as string }
      }

      try {
        const validateAdmin = this.adminValidator || validateAdminApi
        const res: any = await validateAdmin(this.form)
        if (res.status === 1) {
          return { valid: true, data: { ...this.form } }
        }
        return { valid: false, error: getApiMessage(res, 'install.admin.validation.validateFailed') as string }
      } catch (e) {
        const msg = getApiMessage(e, 'install.admin.validation.requestFailed') as string
        return { valid: false, error: msg }
      }
    },
  },
})
</script>

<style scoped>
.install-step {
  display: grid;
  gap: 20px;
}

.install-section-heading {
  padding-bottom: 14px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

.install-section-heading h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  line-height: 1.3;
  color: rgb(var(--v-theme-on-surface));
}

.install-section-heading p {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--sm-muted);
}

.install-admin-form {
  display: grid;
  gap: 18px;
}

.install-grid {
  display: grid;
  gap: 16px;
}

.install-grid--two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.install-field {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.install-field > span {
  font-size: 13px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
}

.install-admin-form :deep(.v-field) {
  border-radius: var(--sm-radius);
}

.install-password-strength {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-surface-variant), 0.35);
}

.install-password-strength__head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--sm-muted);
}

.password-checklist {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
}

.password-checklist__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: var(--sm-muted);
}

.password-checklist__item.is-passed {
  color: rgb(var(--v-theme-success));
}

@media screen and (max-width: 720px) {
  .install-grid,
  .install-grid--two {
    grid-template-columns: 1fr;
  }
}
</style>
