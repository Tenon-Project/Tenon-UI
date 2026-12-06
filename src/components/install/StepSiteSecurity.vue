<template>
  <section class="install-step" data-test="install-site-security-step">
    <header class="install-section-heading">
      <h2>{{ $t('install.security.title') }}</h2>
    </header>

    <v-form ref="form" class="install-site-security-form" data-test="install-site-security-form">
      <!-- Site Info -->
      <section class="install-block">
        <div class="install-block__title">{{ $t('install.security.siteInfo') }}</div>

        <div class="install-grid install-grid--two">
          <label class="install-field">
            <span>{{ $t('install.security.siteName') }}</span>
            <v-text-field
              v-model="site.website_name"
              required
              :aria-label="$t('install.security.siteName')"
              :rules="[rules.required]"
              maxlength="50"
              :suffix="`${site.website_name.length} / 50`"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-site-name"
            />
          </label>
          <label class="install-field">
            <span>{{ $t('install.security.siteUrl') }}</span>
            <v-text-field
              v-model="site.website_url"
              :aria-label="$t('install.security.siteUrl')"
              placeholder="https://panel.example.com"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-site-url"
            />
            <small class="install-field__help">{{ $t('install.security.siteUrlHint') }}</small>
          </label>
          <label class="install-field">
            <span>{{ $t('install.security.guardPreset') }}</span>
            <v-select
              v-model="site.guard_preset"
              :items="guardPresetItems"
              :aria-label="$t('install.security.guardPreset')"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-guard-preset"
            />
            <small class="install-field__help">{{ $t('install.security.guardPresetHint') }}</small>
          </label>
        </div>
      </section>

      <v-divider />

      <!-- Security Policy -->
      <section class="install-block">
        <div class="install-block__title">{{ $t('install.security.securitySettings') }}</div>

        <div class="install-slider-field">
          <span>{{ $t('install.security.passwordLevel', { level: passwordLevelDesc }) }}</span>
          <v-slider
            v-model="security.password_level"
            :min="1"
            :max="4"
            :step="1"
            show-ticks="always"
            :tick-labels="passwordLevelTicks"
            thumb-label
            density="comfortable"
            hide-details
            color="primary"
            data-test="install-password-level"
          />
        </div>

        <div class="security-toggle-row">
          <div class="security-toggle-row__copy">
            <span>{{ $t('install.security.forceTwoFactor') }}</span>
            <small>{{ $t('install.security.forceTwoFactorHint') }}</small>
          </div>
          <v-switch
            v-model="security.force_two_factor_bind"
            :aria-label="$t('install.security.forceTwoFactor')"
            color="primary"
            density="compact"
            inset
            hide-details
            data-test="install-force-two-factor"
          />
        </div>

        <div class="install-grid install-grid--two">
          <label class="install-field">
            <span>{{ $t('install.security.loginErrorLimit') }}</span>
            <v-text-field
              v-model.number="security.login_error_count"
              :aria-label="$t('install.security.loginErrorLimit')"
              type="number"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-login-error-count"
            />
          </label>
          <label class="install-field">
            <span>{{ $t('install.security.loginExpiry') }}</span>
            <v-text-field
              v-model.number="security.login_expiry"
              :aria-label="$t('install.security.loginExpiry')"
              type="number"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-login-expiry"
            />
          </label>
        </div>
      </section>

      <!-- Pre-Install Summary -->
      <template v-if="hasInstallSummary">
        <section class="install-summary" data-test="install-precheck-summary">
          <div class="install-block__title">{{ $t('install.security.summaryTitle') }}</div>
          <dl class="summary-grid">
            <div v-for="entry in summaryEntries" :key="entry.label" class="summary-grid__item">
              <dt>{{ entry.label }}</dt>
              <dd>{{ entry.value }}</dd>
            </div>
          </dl>
        </section>
      </template>
    </v-form>
  </section>
</template>

<script lang="ts">
import { defineComponent } from 'vue'

interface SiteConfig {
  website_name: string
  website_url: string
  guard_preset: string
}

interface SecurityConfig {
  password_level: number
  force_two_factor_bind: boolean
  login_error_count: number
  login_expiry: number
}

export default defineComponent({
  name: "StepSiteSecurity",
  props: {
    installData: {
      type: Object,
      default: null,
    },
  },
  data() {
    return {
      site: { website_name: 'Tenon', website_url: '', guard_preset: 'personal' } as SiteConfig,
      security: {
        password_level: 2,
        force_two_factor_bind: false,
        login_error_count: 5,
        login_expiry: 1,
      } as SecurityConfig,
      rules: { required: (v: unknown) => !!v || this.$t('common.validation.required') as string },
    }
  },
  computed: {
    guardPresetItems() {
      return [
        { title: this.$t('install.security.guardPresets.personal'), value: 'personal' },
        { title: this.$t('install.security.guardPresets.small_team'), value: 'small_team' },
        { title: this.$t('install.security.guardPresets.standard'), value: 'standard' },
        { title: this.$t('install.security.guardPresets.strict'), value: 'strict' },
      ]
    },
    passwordLevelTicks() {
      return [
        this.$t('install.security.passwordLevelTicks.none'),
        this.$t('install.security.passwordLevelTicks.weak'),
        this.$t('install.security.passwordLevelTicks.medium'),
        this.$t('install.security.passwordLevelTicks.strong'),
      ]
    },
    passwordLevelDesc() {
      return this.$t(`install.security.passwordLevelDesc.${this.security.password_level}`)
    },
    hasInstallSummary(): boolean {
      return Boolean(this.installData && (this.installData.database || this.installData.admin))
    },
    summaryEntries() {
      const data = this.installData || {}
      const db = data.database
      const dbLabel = !db || db.type === 'sqlite'
        ? 'SQLite'
        : `${String(db.type).toUpperCase()} (${db.host}:${db.port}/${db.name || ''})`
      const redis = data.redis
      const redisLabel = redis?.host
        ? `${redis.host}:${redis.port || 6379}`
        : this.$t('install.security.summaryNotEnabled') as string
      const s3 = data.s3
      const s3Label = s3?.endpoint
        ? `${s3.endpoint} / ${s3.bucket || ''}`
        : this.$t('install.security.summaryLocalMode') as string
      const td = data.tdengine
      const tdLabel = td?.url
        ? td.url
        : this.$t('install.security.summaryLocalMode') as string
      const admin = data.admin
      const adminLabel = admin?.username ? `${admin.username} (${admin.email || ''})` : '-'
      const email = data.external?.email
      const emailLabel = email?.email_host
        ? `${email.email_host}:${email.email_port}`
        : this.$t('install.security.summaryNotEnabled') as string

      return [
        { label: this.$t('install.security.summaryDatabase') as string, value: dbLabel },
        { label: this.$t('install.security.summaryRedis') as string, value: redisLabel },
        { label: this.$t('install.security.summaryS3') as string, value: s3Label },
        { label: this.$t('install.security.summaryTdengine') as string, value: tdLabel },
        { label: this.$t('install.security.summaryAdmin') as string, value: adminLabel },
        { label: this.$t('install.security.summaryEmail') as string, value: emailLabel },
      ]
    },
  },
  methods: {
    async validateForm(): Promise<boolean> {
      const form = this.$refs.form as { validate: () => Promise<{ valid: boolean }> } | undefined
      const { valid } = (await form?.validate()) ?? { valid: false }
      return valid
    },
    async validate(): Promise<{ valid: boolean; error?: string; data?: { site: SiteConfig; security: SecurityConfig } }> {
      if (!(await this.validateForm())) return { valid: false, error: this.$t('common.validation.checkInput') as string }
      return { valid: true, data: { site: { ...this.site }, security: { ...this.security } } }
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

.install-site-security-form {
  display: grid;
  gap: 20px;
}

.install-block {
  display: grid;
  gap: 16px;
}

.install-block__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.install-block__title::before {
  content: '';
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: rgb(var(--v-theme-primary));
  flex: 0 0 auto;
}

.install-site-security-form :deep(.v-divider) {
  margin: 0;
  border-color: rgba(var(--v-border-color), var(--sm-card-border-opacity));
  opacity: 1;
}

.install-site-security-form :deep(.v-field) {
  border-radius: var(--sm-radius);
}

.install-grid {
  display: grid;
  gap: 16px;
}

.install-grid--two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.install-field,
.install-slider-field {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.install-field > span,
.install-slider-field > span {
  font-size: 13px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
}

.install-field__help {
  font-size: 12px;
  color: var(--sm-muted);
}

.install-slider-field :deep(.v-slider) {
  margin-inline: 4px;
}

.security-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.security-toggle-row__copy {
  display: grid;
  gap: 2px;
}

.security-toggle-row__copy span {
  font-size: 14px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
}

.security-toggle-row__copy small {
  font-size: 12px;
  color: var(--sm-muted);
}

.install-summary {
  display: grid;
  gap: 12px;
  padding: 16px;
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-surface-variant), 0.3);
}

.summary-grid {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 20px;
}

.summary-grid__item {
  display: grid;
  gap: 2px;
}

.summary-grid__item dt {
  font-size: 12px;
  color: var(--sm-muted);
}

.summary-grid__item dd {
  margin: 0;
  font-size: 13px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
  overflow-wrap: anywhere;
}

@media screen and (max-width: 720px) {
  .install-grid,
  .install-grid--two,
  .summary-grid {
    grid-template-columns: 1fr;
  }
}
</style>
