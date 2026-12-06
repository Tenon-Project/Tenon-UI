<template>
  <section class="install-step" data-test="install-connection-test">
    <header class="install-section-heading">
      <h2>{{ $t('install.connection.title') }}</h2>
    </header>

    <v-alert
      :type="summaryAlertType"
      variant="tonal"
      density="comfortable"
      class="conn-summary"
      data-test="install-connection-summary"
    >
      <div class="conn-summary__inner">
        <span>{{ summaryText }}</span>
        <v-btn
          v-if="summaryState === 'fail'"
          color="error"
          variant="tonal"
          size="small"
          rounded="lg"
          prepend-icon="mdi-pencil-outline"
          data-test="install-connection-fix-all"
          @click="$emit('edit-config', firstFailedSection)"
        >
          {{ $t('install.connection.fixConfig') }}
        </v-btn>
      </div>
    </v-alert>

    <v-table class="conn-table" density="comfortable">
      <thead>
        <tr>
          <th>{{ $t('install.connection.component') }}</th>
          <th style="width: 120px">{{ $t('common.fields.status') }}</th>
          <th>{{ $t('install.connection.details') }}</th>
          <th style="width: 96px" />
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="item in items"
          :key="item.name"
          class="conn-item"
          :data-status="item.status"
        >
          <td>
            <div class="conn-item__name">{{ item.labelKey ? $t(item.labelKey) : item.name }}</div>
            <div v-if="targetSummary(item.sectionKey)" class="conn-item__target">
              {{ targetSummary(item.sectionKey) }}
            </div>
          </td>
          <td>
            <v-chip
              size="small"
              :color="statusChipColor(item.status)"
              variant="tonal"
            >
              <template #prepend>
                <v-progress-circular
                  v-if="item.status === 'pending'"
                  indeterminate
                  size="12"
                  width="2"
                  class="mr-1"
                  data-test="pending"
                />
                <v-icon
                  v-else
                  :icon="item.status === 'ok' ? 'mdi-check-circle-outline' : 'mdi-alert-circle-outline'"
                  size="14"
                  class="mr-1"
                />
              </template>
              {{ statusLabel(item.status) }}
            </v-chip>
          </td>
          <td :class="{ 'conn-item__detail--error': item.status === 'fail' }">
            {{ item.detail }}
          </td>
          <td class="text-right">
            <v-btn
              v-if="item.status === 'fail'"
              variant="text"
              color="primary"
              size="small"
              :data-test="`install-connection-fix-${item.sectionKey}`"
              @click="$emit('edit-config', item.sectionKey)"
            >
              {{ $t('install.connection.fixConfig') }}
            </v-btn>
          </td>
        </tr>
      </tbody>
    </v-table>

    <div class="conn-toolbar">
      <div class="conn-toolbar__left">
        <v-btn
          variant="outlined"
          color="primary"
          rounded="lg"
          prepend-icon="mdi-refresh"
          :loading="loading"
          :disabled="loading"
          data-test="install-connection-refresh"
          @click="check"
        >
          {{ $t('install.connection.retest') }}
        </v-btn>
        <span v-if="lastCheckedAt" class="conn-toolbar__time">
          {{ $t('install.connection.lastChecked', { time: lastCheckedAt }) }}
        </span>
      </div>

      <label class="conn-toolbar__retry">
        <v-switch
          v-model="autoRetryEnabled"
          color="primary"
          density="compact"
          inset
          hide-details
        />
        <span>{{ $t('install.connection.autoRetry') }}</span>
      </label>
    </div>
  </section>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { checkEnvApi } from "@/shared/api/install"
import { getApiMessage } from "@/scripts/utils/apiMessage"

interface ConnectionItem {
  name: string
  sectionKey: string
  labelKey?: string
  status: string
  detail: string
}

export default defineComponent({
  name: "StepConnectionTest",
  props: {
    installData: {
      type: Object,
      required: true,
    },
    active: {
      type: Boolean,
      default: false,
    },
    checkEnv: {
      type: Function,
      default: null,
    },
  },
  emits: ['status-change', 'edit-config'],
  data() {
    return {
      items: [
        {
          name: '数据库',
          sectionKey: 'database',
          labelKey: 'install.connection.components.database',
          status: 'pending',
          detail: this.$t('install.connection.waiting') as string,
        },
        {
          name: 'Redis',
          sectionKey: 'redis',
          labelKey: 'install.connection.components.redis',
          status: 'pending',
          detail: this.$t('install.connection.waiting') as string,
        },
        {
          name: 'S3存储',
          sectionKey: 's3',
          labelKey: 'install.connection.components.s3',
          status: 'pending',
          detail: this.$t('install.connection.waiting') as string,
        },
        {
          name: 'TDengine',
          sectionKey: 'tdengine',
          labelKey: 'install.connection.components.tdengine',
          status: 'pending',
          detail: this.$t('install.connection.waiting') as string,
        },
      ] as ConnectionItem[],
      loading: false,
      autoRetryEnabled: false,
      lastCheckedAt: '',
      timer: null as ReturnType<typeof setInterval> | null,
      checkPromise: null as Promise<boolean> | null,
    }
  },
  computed: {
    allOk(): boolean {
      return this.items.every(i => i.status === 'ok')
    },
    failedItems(): ConnectionItem[] {
      return this.items.filter(i => i.status === 'fail')
    },
    firstFailedSection(): string {
      return this.failedItems[0]?.sectionKey || 'database'
    },
    summaryState(): 'checking' | 'ok' | 'fail' {
      if (this.loading || this.items.some(i => i.status === 'pending')) return 'checking'
      if (this.failedItems.length > 0) return 'fail'
      return 'ok'
    },
    summaryAlertType(): 'info' | 'success' | 'error' {
      if (this.summaryState === 'ok') return 'success'
      if (this.summaryState === 'fail') return 'error'
      return 'info'
    },
    summaryText(): string {
      if (this.summaryState === 'checking') {
        return this.$t('install.connection.checking') as string
      }
      if (this.summaryState === 'ok') {
        return this.$t('install.connection.allPassed', { count: this.items.length }) as string
      }
      return this.$t('install.connection.someFailed', { failed: this.failedItems.length }) as string
    },
  },
  watch: {
    active(val: boolean) {
      if (val) {
        this.resetAndCheck()
      } else {
        this.stopAutoRetry()
      }
    },
    autoRetryEnabled(val: boolean) {
      if (val && this.active && !this.allOk) {
        this.startAutoRetry()
      } else {
        this.stopAutoRetry()
      }
    },
    allOk(val: boolean) {
      if (val) this.stopAutoRetry()
      this.emitStatus()
    },
    loading() {
      this.emitStatus()
    },
  },
  mounted() {
    if (this.active) {
      this.resetAndCheck()
    }
    this.emitStatus()
  },
  activated() {
    if (this.active) {
      this.resetAndCheck()
    }
  },
  deactivated() {
    this.stopAutoRetry()
  },
  beforeUnmount() {
    this.stopAutoRetry()
  },
  methods: {
    emitStatus() {
      this.$emit('status-change', {
        allOk: this.allOk,
        checking: this.loading || this.items.some(i => i.status === 'pending'),
      })
    },
    statusChipColor(status: string): string {
      if (status === 'ok') return 'success'
      if (status === 'fail') return 'error'
      return 'primary'
    },
    statusLabel(status: string): string {
      if (status === 'ok') return this.$t('install.connection.statusOk') as string
      if (status === 'fail') return this.$t('install.connection.statusFail') as string
      return this.$t('install.connection.statusPending') as string
    },
    targetSummary(sectionKey: string): string {
      const data = this.installData || {}
      if (sectionKey === 'database') {
        const db = data.database
        if (!db || db.type === 'sqlite') return 'SQLite'
        return `${String(db.type).toUpperCase()} · ${db.host}:${db.port}/${db.name || ''}`
      }
      if (sectionKey === 'redis') {
        const r = data.redis
        if (!r || !r.host) return this.$t('install.connection.localFallback') as string
        return `${r.host}:${r.port || 6379}`
      }
      if (sectionKey === 's3') {
        const s = data.s3
        if (!s || !s.endpoint) return this.$t('install.connection.localFallback') as string
        return `${s.secure ? 'https' : 'http'}://${s.endpoint}/${s.bucket || ''}`
      }
      if (sectionKey === 'tdengine') {
        const td = data.tdengine
        if (!td || !td.url) return this.$t('install.connection.localFallback') as string
        return `${td.url} (${td.database || 'tenon'})`
      }
      return ''
    },
    resetAndCheck() {
      for (const item of this.items) {
        item.status = 'pending'
        item.detail = this.$t('install.connection.waiting') as string
      }
      this.emitStatus()
      this.check()
      if (this.autoRetryEnabled) {
        this.startAutoRetry()
      }
    },
    startAutoRetry() {
      if (!this.timer) {
        this.timer = setInterval(() => {
          if (!this.allOk && !this.loading) {
            this.check()
          }
        }, 5000)
      }
    },
    stopAutoRetry() {
      if (this.timer) {
        clearInterval(this.timer)
        this.timer = null
      }
    },
    async check(): Promise<boolean> {
      if (this.checkPromise) return this.checkPromise

      this.checkPromise = (async () => {
        this.loading = true
        this.emitStatus()
        try {
          const checkEnvRequest = this.checkEnv || checkEnvApi
          const res: any = await checkEnvRequest({
            database: this.installData.database,
            redis: this.installData.redis,
            s3: this.installData.s3,
            tdengine: this.installData.tdengine,
          })
          if (res.data) {
            for (const item of res.data) {
              const existing = this.items.find(i => i.name === item.name)
              if (existing) {
                existing.status = item.status
                existing.detail = item.detail
              }
            }
          }
          this.lastCheckedAt = new Date().toTimeString().slice(0, 8)
          return true
        } catch (e) {
          const detail = getApiMessage(e, 'install.connection.requestFailed')
          this.items = this.items.map(item => ({
            ...item,
            status: 'fail',
            detail,
          }))
          return false
        } finally {
          this.loading = false
          this.checkPromise = null
          this.emitStatus()
        }
      })()

      return this.checkPromise
    },
    async validate(): Promise<{ valid: boolean; error?: string }> {
      await this.check()
      const pending = this.items.filter(i => i.status === 'pending')
      if (pending.length) {
        return { valid: false, error: this.$t('install.connection.pending') as string }
      }
      const failed = this.items.filter(i => i.status === 'fail')
      if (failed.length) {
        return { valid: false, error: failed.map(i => `${i.name}：${i.detail}`).join('；') }
      }
      return { valid: true }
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

.conn-summary__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.conn-table {
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
  overflow: hidden;
}

.conn-item__name {
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.conn-item__target {
  margin-top: 2px;
  font-size: 12px;
  color: var(--sm-muted);
  word-break: break-all;
}

.conn-item__detail--error {
  color: rgb(var(--v-theme-error));
}

.conn-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.conn-toolbar__left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.conn-toolbar__time {
  font-size: 12.5px;
  color: var(--sm-muted);
}

.conn-toolbar__retry {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--sm-muted);
  cursor: pointer;
}
</style>
