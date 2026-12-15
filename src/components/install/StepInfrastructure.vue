<template>
  <section class="install-step" data-test="install-infrastructure-step">
    <header class="install-section-heading">
      <h2>{{ $t('install.infrastructure.title') }}</h2>
    </header>

    <v-form ref="form" class="install-infrastructure" data-test="install-infrastructure-form">
      <!-- 1. Database -->
      <section
        id="infra-section-database"
        class="infra-card install-block"
        :class="{ 'is-highlighted': highlightedSection === 'database' }"
      >
        <div class="install-block__head">
          <div class="install-block__title">
            <span>{{ $t('install.infrastructure.database') }}</span>
          </div>
        </div>

        <div class="install-grid install-grid--two">
          <label class="install-field">
            <span>{{ $t('install.infrastructure.databaseType') }}</span>
            <v-select
              v-model="database.type"
              :items="dbTypeItems"
              item-title="label"
              item-value="value"
              :aria-label="$t('install.infrastructure.databaseType')"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-database-type"
            />
          </label>
          <label class="install-field">
            <span>{{ $t('install.infrastructure.tablePrefix') }}</span>
            <v-text-field
              v-model="database.prefix"
              :aria-label="$t('install.infrastructure.tablePrefix')"
              placeholder="sm_"
              :rules="[rules.tablePrefix]"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-database-prefix"
            />
          </label>
        </div>

        <template v-if="database.type !== 'sqlite'">
          <div class="install-grid install-grid--three">
            <label class="install-field install-field--wide">
              <span>{{ $t('install.infrastructure.host') }}</span>
              <v-text-field
                v-model="database.host"
                :aria-label="$t('install.infrastructure.host')"
                placeholder="localhost"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.port') }}</span>
              <v-text-field
                v-model.number="database.port"
                :aria-label="$t('install.infrastructure.port')"
                type="number"
                :rules="[rules.required, rules.port]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </label>
          </div>
          <div class="install-grid install-grid--three">
            <label class="install-field">
              <span>{{ $t('install.infrastructure.databaseName') }}</span>
              <v-text-field
                v-model="database.name"
                :aria-label="$t('install.infrastructure.databaseName')"
                placeholder="tenon"
                :rules="[rules.required, rules.dbName]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.username') }}</span>
              <v-text-field
                v-model="database.user"
                :aria-label="$t('install.infrastructure.username')"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.password') }}</span>
              <v-text-field
                v-model="database.password"
                :aria-label="$t('install.infrastructure.password')"
                :type="passwordVisible.database ? 'text' : 'password'"
                :append-inner-icon="passwordVisible.database ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                @click:append-inner="passwordVisible.database = !passwordVisible.database"
              />
            </label>
          </div>
        </template>
      </section>

      <v-divider />

      <!-- 2. Redis -->
      <section
        id="infra-section-redis"
        class="infra-card install-block"
        :class="{ 'is-highlighted': highlightedSection === 'redis' }"
      >
        <div class="install-block__head">
          <div class="install-block__title">
            <span>Redis</span>
          </div>
        </div>

        <div class="install-grid install-grid--three">
          <label class="install-field">
            <span>{{ $t('install.infrastructure.host') }}</span>
            <v-text-field
              v-model="redis.host"
              :aria-label="$t('install.infrastructure.host')"
              placeholder="localhost"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-redis-host"
            />
          </label>
          <label class="install-field">
            <span>{{ $t('install.infrastructure.port') }}</span>
            <v-text-field
              v-model.number="redis.port"
              :aria-label="$t('install.infrastructure.port')"
              type="number"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-redis-port"
            />
          </label>
          <label class="install-field">
            <span>{{ $t('install.infrastructure.passwordOptional') }}</span>
            <v-text-field
              v-model="redis.password"
              :aria-label="$t('install.infrastructure.passwordOptional')"
              :type="passwordVisible.redis ? 'text' : 'password'"
              :append-inner-icon="passwordVisible.redis ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              data-test="install-redis-password"
              @click:append-inner="passwordVisible.redis = !passwordVisible.redis"
            />
          </label>
        </div>
      </section>

      <v-divider />

      <!-- 3. S3 Storage -->
      <section
        id="infra-section-s3"
        class="infra-card install-block"
        :class="{ 'is-highlighted': highlightedSection === 's3' }"
      >
        <div class="install-block__head">
          <div class="install-block__title">
            <span>{{ $t('install.infrastructure.s3Title') }}</span>
          </div>
          <v-switch
            v-model="s3Enabled"
            :aria-label="$t('install.infrastructure.enableS3')"
            color="primary"
            density="compact"
            inset
            hide-details
            data-test="install-s3-enabled"
          />
        </div>

        <p v-if="!s3Enabled" class="install-block__hint">{{ $t('install.infrastructure.s3LocalHint') }}</p>

        <template v-else>
          <div class="install-grid install-grid--three">
            <label class="install-field">
              <span>{{ $t('install.infrastructure.hostAddress') }}</span>
              <v-text-field
                v-model="s3.host"
                :aria-label="$t('install.infrastructure.hostAddress')"
                placeholder="localhost"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="install-s3-host"
              />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.port') }}</span>
              <v-text-field
                v-model.number="s3.port"
                :aria-label="$t('install.infrastructure.port')"
                type="number"
                :rules="[rules.required, rules.port]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="install-s3-port"
              />
            </label>
            <label class="install-field">
              <span>Bucket</span>
              <v-text-field
                v-model="s3.bucket"
                aria-label="Bucket"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="install-s3-bucket"
              />
            </label>
          </div>
          <div class="install-grid install-grid--two">
            <label class="install-field">
              <span>Access Key</span>
              <v-text-field
                v-model="s3.access_key"
                aria-label="Access Key"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="install-s3-access-key"
              />
            </label>
            <label class="install-field">
              <span>Secret Key</span>
              <v-text-field
                v-model="s3.secret_key"
                aria-label="Secret Key"
                :type="passwordVisible.s3 ? 'text' : 'password'"
                :append-inner-icon="passwordVisible.s3 ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="install-s3-secret-key"
                @click:append-inner="passwordVisible.s3 = !passwordVisible.s3"
              />
            </label>
          </div>
          <div class="install-grid install-grid--three install-grid--switches">
            <label class="install-switch-field">
              <span>{{ $t('install.infrastructure.secureHttps') }}</span>
              <v-switch v-model="s3.secure" :aria-label="$t('install.infrastructure.secureHttps')" color="primary" density="compact" inset hide-details data-test="install-s3-secure" />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.externalEndpoint') }}</span>
              <v-text-field v-model="s3.public_endpoint" :aria-label="$t('install.infrastructure.externalEndpoint')" placeholder="localhost:9000" variant="outlined" density="comfortable" hide-details="auto" data-test="install-s3-public-endpoint" />
            </label>
            <label class="install-switch-field">
              <span>{{ $t('install.infrastructure.externalHttps') }}</span>
              <v-switch v-model="s3.public_secure" :aria-label="$t('install.infrastructure.externalHttps')" color="primary" density="compact" inset hide-details data-test="install-s3-public-secure" />
            </label>
          </div>
        </template>
      </section>

      <v-divider />

      <!-- 4. TDengine -->
      <section
        id="infra-section-tdengine"
        class="infra-card install-block"
        :class="{ 'is-highlighted': highlightedSection === 'tdengine' }"
      >
        <div class="install-block__head">
          <div class="install-block__title">
            <span>{{ $t('install.infrastructure.tdengineTitle') }}</span>
          </div>
          <v-switch
            v-model="tdengineEnabled"
            :aria-label="$t('install.infrastructure.enableTdengine')"
            color="primary"
            density="compact"
            inset
            hide-details
            data-test="install-tdengine-enabled"
          />
        </div>

        <p v-if="!tdengineEnabled" class="install-block__hint">{{ $t('install.infrastructure.tdengineLocalHint') }}</p>

        <template v-else>
          <div class="install-grid">
            <label class="install-field">
              <span>API Endpoint URL</span>
              <v-text-field
                v-model="tdengine.url"
                aria-label="API Endpoint URL"
                placeholder="http://localhost:6041"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="install-tdengine-url"
              />
            </label>
          </div>
          <div class="install-grid install-grid--three">
            <label class="install-field">
              <span>{{ $t('install.infrastructure.username') }}</span>
              <v-text-field
                v-model="tdengine.user"
                :aria-label="$t('install.infrastructure.username')"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="install-tdengine-user"
              />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.password') }}</span>
              <v-text-field
                v-model="tdengine.password"
                :aria-label="$t('install.infrastructure.password')"
                :type="passwordVisible.tdengine ? 'text' : 'password'"
                :append-inner-icon="passwordVisible.tdengine ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="install-tdengine-password"
                @click:append-inner="passwordVisible.tdengine = !passwordVisible.tdengine"
              />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.databaseName') }}</span>
              <v-text-field
                v-model="tdengine.database"
                :aria-label="$t('install.infrastructure.databaseName')"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                data-test="install-tdengine-database"
              />
            </label>
          </div>
        </template>
      </section>

      <v-divider />

      <!-- 5. Email Service -->
      <section
        id="infra-section-email"
        class="infra-card install-block"
        :class="{ 'is-highlighted': highlightedSection === 'email' }"
      >
        <div class="install-block__head">
          <div class="install-block__title">
            <span>{{ $t('install.infrastructure.emailService') }}</span>
          </div>
          <v-switch
            v-model="email.enabled"
            :aria-label="$t('install.infrastructure.enableEmail')"
            color="primary"
            density="compact"
            inset
            hide-details
            data-test="install-email-enabled"
          />
        </div>

        <p v-if="!email.enabled" class="install-block__hint">{{ $t('install.infrastructure.emailDisabledHint') }}</p>

        <template v-else>
          <div class="install-grid install-grid--three">
            <label class="install-field install-field--wide">
              <span>{{ $t('install.infrastructure.smtpHost') }}</span>
              <v-text-field v-model="email.email_host" :aria-label="$t('install.infrastructure.smtpHost')" :rules="[rules.required]" required placeholder="smtp.example.com" variant="outlined" density="comfortable" hide-details="auto" />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.smtpPort') }}</span>
              <v-text-field v-model.number="email.email_port" :aria-label="$t('install.infrastructure.smtpPort')" type="number" :rules="[rules.required, rules.port]" required variant="outlined" density="comfortable" hide-details="auto" />
            </label>
          </div>
          <div class="install-grid install-grid--two">
            <label class="install-field">
              <span>{{ $t('install.infrastructure.smtpUsername') }}</span>
              <v-text-field v-model="email.email_username" :aria-label="$t('install.infrastructure.smtpUsername')" :rules="[rules.required]" required variant="outlined" density="comfortable" hide-details="auto" />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.smtpPassword') }}</span>
              <v-text-field
                v-model="email.email_password"
                :aria-label="$t('install.infrastructure.smtpPassword')"
                :type="passwordVisible.email ? 'text' : 'password'"
                :append-inner-icon="passwordVisible.email ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
                :rules="[rules.required]"
                required
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                @click:append-inner="passwordVisible.email = !passwordVisible.email"
              />
            </label>
          </div>
          <div class="install-grid install-grid--two">
            <label class="install-field">
              <span>{{ $t('install.infrastructure.smtpFromAddress') }}</span>
              <v-text-field v-model="email.email_from_address" :aria-label="$t('install.infrastructure.smtpFromAddress')" :rules="[rules.optionalEmail]" placeholder="notice@example.com" variant="outlined" density="comfortable" hide-details="auto" />
            </label>
            <label class="install-field">
              <span>{{ $t('install.infrastructure.smtpFromName') }}</span>
              <v-text-field v-model="email.email_from_name" :aria-label="$t('install.infrastructure.smtpFromName')" placeholder="Tenon" variant="outlined" density="comfortable" hide-details="auto" />
            </label>
          </div>
          <div class="install-grid install-grid--two install-email-test-row">
            <label class="install-field">
              <span>{{ $t('install.infrastructure.testRecipient') }}</span>
              <v-text-field
                v-model="email.test_recipient"
                :aria-label="$t('install.infrastructure.testRecipient')"
                :rules="[rules.optionalEmail]"
                :error-messages="emailTestRecipientErrors"
                placeholder="admin@example.com"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                @update:model-value="emailTestRecipientErrors = []"
              />
            </label>
            <div class="install-email-actions">
              <label class="install-switch-field">
                <span>{{ $t('install.infrastructure.smtpSsl') }}</span>
                <v-switch v-model="email.email_ssl" :aria-label="$t('install.infrastructure.smtpSsl')" color="primary" density="compact" inset hide-details />
              </label>
              <v-btn
                variant="tonal"
                color="primary"
                rounded="lg"
                prepend-icon="mdi-send-check-outline"
                :loading="testingEmail"
                @click="testEmail"
              >
                {{ $t('install.infrastructure.sendTestEmail') }}
              </v-btn>
            </div>
          </div>
        </template>
      </section>
    </v-form>
  </section>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { getInitialDataApi, testEmailApi } from "@/shared/api/install"
import message from "@/scripts/utils/message"
import { showRequestError } from "@/scripts/utils/apiError"

interface DbConfig {
  type: string; host: string; port: number; user: string; password: string; name: string; prefix: string
}
interface RedisConfig { host: string; port: number; password: string }
interface S3Config {
  host: string; port: number; public_endpoint: string; access_key: string; secret_key: string;
  bucket: string; secure: boolean; public_secure: boolean
}
interface TdengineConfig { url: string; user: string; password: string; database: string }
interface EmailConfig {
  enabled: boolean; email_host: string; email_port: number; email_username: string;
  email_password: string; email_ssl: boolean; email_from_address: string;
  email_from_name: string; test_recipient: string
}

export default defineComponent({
  name: "StepInfrastructure",
  props: {
    initialDataLoader: {
      type: Function,
      default: null,
    },
    emailTester: {
      type: Function,
      default: null,
    },
    focusSection: {
      type: String,
      default: '',
    },
  },
  data() {
    return {
      dbTypes: [
        { labelKey: 'install.infrastructure.sqliteRecommended', value: 'sqlite' },
        { label: 'MySQL', value: 'mysql' },
        { label: 'OceanBase', value: 'oceanbase' },
        { labelKey: 'install.infrastructure.postgresqlRecommended', value: 'postgresql' },
      ] as Array<{ labelKey?: string; label?: string; value: string }>,
      database: { type: 'sqlite', host: 'localhost', port: 3306, user: '', password: '', name: 'tenon', prefix: '' } as DbConfig,
      redis: { host: 'localhost', port: 6379, password: '' } as RedisConfig,
      s3Enabled: false,
      s3: { host: 'localhost', port: 9000, public_endpoint: '', access_key: '', secret_key: '', bucket: 'file-distribution', secure: false, public_secure: false } as S3Config,
      tdengineEnabled: false,
      tdengine: { url: '', user: 'root', password: '', database: 'tenon' } as TdengineConfig,
      email: {
        enabled: false,
        email_host: '',
        email_port: 465,
        email_username: '',
        email_password: '',
        email_ssl: true,
        email_from_address: '',
        email_from_name: 'Tenon',
        test_recipient: '',
      } as EmailConfig,
      passwordVisible: {
        database: false,
        redis: false,
        s3: false,
        tdengine: false,
        email: false,
      },
      highlightedSection: '',
      highlightTimer: null as ReturnType<typeof setTimeout> | null,
      testingEmail: false,
      emailTestRecipientErrors: [] as string[],
      rules: {
        required: (v: unknown) => !!v || this.$t('common.validation.required') as string,
        port: (v: number) => (v >= 1 && v <= 65535) || this.$t('install.infrastructure.validation.port') as string,
        dbName: (v: string) => /^[a-zA-Z0-9_]+$/.test(v) || this.$t('install.infrastructure.validation.dbName') as string,
        tablePrefix: (v: string) => !v || /^[A-Za-z_][A-Za-z0-9_]{0,19}$/.test(v) || this.$t('install.infrastructure.validation.tablePrefix') as string,
        optionalEmail: (v: string) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) || this.$t('install.infrastructure.validation.email') as string,
      },
    }
  },
  computed: {
    dbTypeItems() {
      return this.dbTypes.map((item) => ({
        ...item,
        label: item.labelKey ? this.$t(item.labelKey) : item.label,
      }))
    },
  },
  watch: {
    'database.type'(val: string) {
      if (val === 'mysql') this.database.port = 3306
      else if (val === 'oceanbase') this.database.port = 2881
      else if (val === 'postgresql') this.database.port = 5432
    },
    focusSection(val: string) {
      if (val) {
        this.scrollToSection(val)
      }
    },
  },
  async mounted() {
    await this.loadInitialData()
  },
  beforeUnmount() {
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer)
      this.highlightTimer = null
    }
  },
  methods: {
    scrollToSection(sectionKey: string) {
      const target = document.getElementById(`infra-section-${sectionKey}`)
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
      this.highlightedSection = sectionKey
      if (this.highlightTimer) clearTimeout(this.highlightTimer)
      this.highlightTimer = setTimeout(() => {
        this.highlightedSection = ''
      }, 2200)
    },
    async loadInitialData(): Promise<void> {
      try {
        const loadInitialData = this.initialDataLoader || getInitialDataApi
        const res: any = await loadInitialData()
        if (res.data) {
          const { database, redis, s3, tdengine, external } = res.data
          if (database) Object.assign(this.database, database)
          if (redis) Object.assign(this.redis, redis)
          if (s3) {
            const rawEndpoint = String(s3.endpoint || '').trim()
            const [host, port] = rawEndpoint.split(':')
            Object.assign(this.s3, s3, {
              host: host || this.s3.host,
              port: Number(port) || this.s3.port,
            })
            this.s3Enabled = Boolean(rawEndpoint)
          }
          if (tdengine) {
            Object.assign(this.tdengine, tdengine)
            this.tdengineEnabled = Boolean(String(tdengine.url || '').trim())
          }
          const emailConfig = external?.email || res.data.email
          if (emailConfig && emailConfig.email_host) {
            Object.assign(this.email, emailConfig, { enabled: true })
          }
        }
      } catch (_e) { /* ignore initial load failures */ }
    },
    async validateForm(): Promise<boolean> {
      const form = this.$refs.form as { validate: () => Promise<{ valid: boolean }> } | undefined
      const { valid } = (await form?.validate()) ?? { valid: false }
      if (!valid) return false
      if (this.s3Enabled && (!this.s3.host || !this.s3.access_key || !this.s3.secret_key || !this.s3.bucket)) return false
      if (this.tdengineEnabled && (!this.tdengine.url || !this.tdengine.user || !this.tdengine.password || !this.tdengine.database)) return false
      if (this.email.enabled && (!this.email.email_host || !this.email.email_port || !this.email.email_username || !this.email.email_password)) return false
      return true
    },
    buildEmailData(includeRecipient = false): Record<string, unknown> | null {
      if (!this.email.enabled) return null
      const data: Record<string, unknown> = {
        email_host: this.email.email_host,
        email_port: this.email.email_port,
        email_username: this.email.email_username,
        email_password: this.email.email_password,
        email_ssl: this.email.email_ssl,
        email_from_address: this.email.email_from_address,
        email_from_name: this.email.email_from_name,
      }
      if (includeRecipient) data.test_recipient = this.email.test_recipient
      return data
    },
    async testEmail(): Promise<void> {
      const form = this.$refs.form as { validate: () => Promise<{ valid: boolean }> } | undefined
      const { valid } = (await form?.validate()) ?? { valid: false }
      this.emailTestRecipientErrors = []
      if (!valid || !this.email.test_recipient) {
        this.emailTestRecipientErrors = [this.$t('install.infrastructure.validation.emailTestRequired') as string]
        return
      }
      this.testingEmail = true
      try {
        const testEmailRequest = this.emailTester || testEmailApi
        const res = await testEmailRequest(this.buildEmailData(true))
        message.showApiSuccess(null, res, 'api.install.emailTestPassed')
      } catch (error: unknown) {
        showRequestError(message, null, error, this.$t('api.install.emailTestFailed', { detail: '' }) as string)
      } finally {
        this.testingEmail = false
      }
    },
    async validate(): Promise<{ valid: boolean; error?: string; data?: Record<string, unknown> }> {
      if (!(await this.validateForm())) {
        return { valid: false, error: this.$t('common.validation.checkInput') as string }
      }
      const hasS3Credentials = Boolean(this.s3.host && this.s3.access_key && this.s3.secret_key && this.s3.bucket)
      const s3Active = this.s3Enabled || hasS3Credentials
      const s3Data = s3Active && this.s3.host ? {
        endpoint: `${this.s3.host}:${this.s3.port}`,
        public_endpoint: this.s3.public_endpoint || `${this.s3.host}:${this.s3.port}`,
        access_key: this.s3.access_key,
        secret_key: this.s3.secret_key,
        bucket: this.s3.bucket,
        secure: this.s3.secure,
        public_secure: this.s3.public_secure,
      } : null
      const tdengineActive = this.tdengineEnabled || Boolean(this.tdengine.url)
      const tdengineData = tdengineActive && this.tdengine.url ? { ...this.tdengine } : null
      const emailData = this.buildEmailData(false)
      return {
        valid: true,
        data: {
          database: this.database.type === 'sqlite' ? { type: 'sqlite', prefix: this.database.prefix || '' } : { ...this.database },
          redis: this.redis.host ? { ...this.redis } : null,
          s3: s3Data,
          tdengine: tdengineData,
          email: emailData,
        },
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

.install-infrastructure {
  display: grid;
  gap: 20px;
  min-width: 0;
}

.install-block {
  display: grid;
  gap: 16px;
  border-radius: var(--sm-radius);
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.install-block.is-highlighted {
  padding: 12px;
  margin: -12px;
  background: rgba(var(--v-theme-primary), 0.06);
}

.install-block__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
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

.install-block__hint {
  margin: 0;
  font-size: 13px;
  color: var(--sm-muted);
}

.install-grid {
  display: grid;
  gap: 16px;
}

.install-grid--two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.install-grid--three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.install-field,
.install-switch-field {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.install-field > span,
.install-switch-field > span {
  font-size: 13px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
}

.install-field--wide {
  grid-column: span 2;
}

.install-grid--switches {
  align-items: end;
}

.install-email-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.install-email-actions :deep(.v-btn) {
  height: 48px;
}

.install-infrastructure :deep(.v-divider) {
  margin: 0;
  border-color: rgba(var(--v-border-color), var(--sm-card-border-opacity));
  opacity: 1;
}

.install-infrastructure :deep(.v-field) {
  border-radius: var(--sm-radius);
}

@media screen and (max-width: 720px) {
  .install-grid,
  .install-grid--two,
  .install-grid--three {
    grid-template-columns: 1fr;
  }

  .install-field--wide {
    grid-column: auto;
  }

  .install-email-actions {
    display: grid;
  }

  .install-email-actions :deep(.v-btn) {
    width: 100%;
  }
}
</style>
