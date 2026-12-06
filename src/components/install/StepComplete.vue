<template>
  <section class="install-complete-card" data-test="install-complete-step">
    <div class="install-complete-card__content">
      <!-- 1. Installing -->
      <div
        v-if="!completed && !error && !dbConflict"
        class="install-complete-status"
        data-test="install-complete-loading"
      >
        <v-progress-circular indeterminate color="primary" size="48" width="4" />
        <div class="install-complete-copy">
          <h2>{{ $t('install.complete.initializing') }}</h2>
          <p>{{ $t('install.complete.initializingHint') }}</p>
        </div>

        <div
          v-if="progressSteps.length"
          class="install-complete-progress"
          data-test="install-complete-progress"
        >
          <div
            v-for="item in progressSteps"
            :key="item.step"
            class="install-complete-progress__row"
          >
            <v-icon :color="stepIconColor(item.status)" size="18">{{ stepIcon(item.status) }}</v-icon>
            <span class="install-complete-progress__name">{{ $t('install.progress.steps.' + item.step) }}</span>
            <span class="install-complete-progress__status" :class="'is-' + item.status">
              {{ $t('install.progress.status.' + item.status) }}
            </span>
          </div>
        </div>
      </div>

      <!-- 2. Success -->
      <div
        v-if="completed && !error"
        class="install-complete-success"
        data-test="install-complete-success"
      >
        <v-icon icon="mdi-check-circle-outline" color="success" size="56" />
        <div class="install-complete-copy">
          <h2>{{ $t('install.complete.successTitle') }}</h2>
          <p>{{ $t('install.complete.successText') }}</p>
        </div>

        <div class="install-complete-summary">
          <div v-if="siteName" class="install-complete-summary__row">
            <span>{{ $t('install.complete.siteNameLabel') }}</span>
            <strong>{{ siteName }}</strong>
          </div>
          <div class="install-complete-summary__row">
            <span>{{ $t('install.complete.adminAccount') }}</span>
            <strong>{{ adminUsername }}</strong>
          </div>
          <p class="install-complete-summary__tip">{{ $t('install.complete.loginTip') }}</p>
        </div>

        <v-btn
          color="primary"
          variant="flat"
          rounded="lg"
          size="large"
          append-icon="mdi-arrow-right"
          class="install-complete-btn"
          data-test="install-complete-enter"
          @click="enterSystem"
        >
          {{ $t('install.complete.enterSystem') }}
        </v-btn>
      </div>

      <!-- 3. DB Conflict -->
      <v-alert
        v-if="dbConflict"
        type="warning"
        variant="tonal"
        class="install-complete-alert"
        data-test="install-complete-db-conflict"
      >
        <div class="text-subtitle-2 font-weight-bold mb-1">{{ $t('install.complete.dbConflictTitle') }}</div>
        <div class="text-body-2 mb-2">
          {{ $t('install.complete.dbConflictText', { name: installData.database?.name }) }}
        </div>
        <v-chip-group column>
          <v-chip v-for="t in dbConflictTables" :key="t" size="small" color="warning" variant="outlined">
            {{ t }}
          </v-chip>
        </v-chip-group>
        <div class="text-body-2 mt-2 text-medium-emphasis">
          {{ $t('install.complete.dbConflictTip') }}
        </div>
        <div class="d-flex flex-wrap ga-2 mt-3">
          <v-btn color="warning" variant="flat" rounded="lg" size="small" @click="confirmUseDb">
            {{ $t('install.complete.confirmUseDb') }}
          </v-btn>
          <v-btn variant="outlined" rounded="lg" size="small" @click="$emit('back-to-config', 1)">
            {{ $t('install.complete.backToModify') }}
          </v-btn>
          <v-btn variant="text" rounded="lg" size="small" @click="dbConflict = false">
            {{ $t('common.actions.cancel') }}
          </v-btn>
        </div>
      </v-alert>

      <!-- 4. Error -->
      <div
        v-if="error && !dbConflict"
        class="install-complete-error"
        data-test="install-complete-error"
      >
        <v-icon icon="mdi-alert-circle-outline" color="error" size="52" />
        <div class="install-complete-copy">
          <h2>{{ $t('install.complete.failedTitle') }}</h2>
          <p class="install-complete-error__msg">{{ error }}</p>
        </div>
        <div class="d-flex flex-wrap justify-center ga-3">
          <v-btn
            variant="outlined"
            color="primary"
            rounded="lg"
            prepend-icon="mdi-arrow-left"
            data-test="install-complete-back"
            @click="$emit('back-to-config', 1)"
          >
            {{ $t('install.complete.backToModify') }}
          </v-btn>
          <v-btn
            color="error"
            variant="flat"
            rounded="lg"
            prepend-icon="mdi-refresh"
            @click="retry"
          >
            {{ $t('install.complete.retry') }}
          </v-btn>
        </div>
      </div>
    </div>
  </section>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { completeInstallApi } from "@/shared/api/install"
import { getApiMessage } from "@/scripts/utils/apiMessage"
import {
  createInstallProgressStreamClient,
  type InstallProgressEvent,
  type InstallProgressStreamClient,
} from "@/shared/realtime/installProgressStream"
import type { InstallProgressStep } from "@/types/install"

export default defineComponent({
  name: "StepComplete",
  props: {
    installData: {
      type: Object,
      required: true,
    },
    completeInstaller: {
      type: Function,
      default: null,
    },
    loginNavigator: {
      type: Function,
      default: null,
    },
  },
  emits: ['back-to-config'],
  data() {
    return {
      completed: false,
      error: null as string | null,
      dbConflict: false,
      dbConflictTables: [] as string[],
      adminUsername: '',
      confirmedDb: false,
      progressSteps: [] as InstallProgressStep[],
      streamClient: null as InstallProgressStreamClient | null,
      boundProgressHandler: null as ((event: InstallProgressEvent) => void) | null,
    }
  },
  computed: {
    siteName(): string {
      return String(this.installData?.basic?.website_name || '')
    },
  },
  async mounted() {
    await this.doInstall()
  },
  beforeUnmount() {
    this.closeProgressStream()
  },
  methods: {
    openProgressStream(): void {
      this.closeProgressStream()
      this.boundProgressHandler = (event: InstallProgressEvent) => this.handleProgressEvent(event)
      const client = createInstallProgressStreamClient()
      this.streamClient = client
      client.onEvent(this.boundProgressHandler)
      client.connect()
    },
    closeProgressStream(): void {
      if (this.streamClient) {
        if (this.boundProgressHandler) {
          this.streamClient.offEvent(this.boundProgressHandler)
        }
        this.streamClient.close()
        this.streamClient = null
        this.boundProgressHandler = null
      }
    },
    handleProgressEvent(event: InstallProgressEvent): void {
      if (Array.isArray(event.steps) && event.steps.length) {
        this.progressSteps = event.steps.map((item) => ({ ...item }))
        return
      }
      if (event.step) {
        const next = this.progressSteps.map((item) => ({ ...item }))
        const existing = next.find((item) => item.step === event.step)
        if (existing) {
          existing.status = String(event.status || existing.status)
        } else {
          next.push({ step: String(event.step), status: String(event.status || 'pending') })
        }
        this.progressSteps = next
      }
    },
    stepIcon(status: string): string {
      if (status === 'complete') return 'mdi-check-circle'
      if (status === 'failed') return 'mdi-alert-circle'
      return 'mdi-circle-outline'
    },
    stepIconColor(status: string): string {
      if (status === 'complete') return 'success'
      if (status === 'failed') return 'error'
      return 'primary'
    },
    async doInstall(): Promise<void> {
      this.completed = false
      this.error = null
      this.dbConflict = false
      this.progressSteps = []

      if (!this.installData.admin || !this.installData.basic) {
        this.error = this.$t('install.complete.missingConfig') as string
        return
      }

      const payload = {
        ...this.installData,
        confirm_use_existing_db: this.confirmedDb,
      }

      this.openProgressStream()
      try {
        const completeInstall = this.completeInstaller || completeInstallApi
        const res: any = await completeInstall(payload)
        if (res.status === 1) {
          this.completed = true
          this.adminUsername = this.installData.admin.username
        } else {
          this.error = getApiMessage(res, 'install.complete.failedTitle') as string
        }
      } catch (e: any) {
        const errData = e.response?.data
        if (e.response?.status === 409 && errData?.code === 'DB_HAS_CONTENT') {
          this.dbConflict = true
          this.dbConflictTables = errData.data?.tables || []
        } else {
          this.error = getApiMessage(e, 'install.complete.requestFailed') as string
        }
      } finally {
        this.closeProgressStream()
      }
    },
    async confirmUseDb() {
      this.confirmedDb = true
      this.dbConflict = false
      await this.doInstall()
    },
    async retry() {
      this.confirmedDb = false
      await this.doInstall()
    },
    enterSystem() {
      if (this.loginNavigator) {
        this.loginNavigator('/login')
        return
      }
      this.$router.push('/login')
    },
    validate() {
      return { valid: this.completed }
    },
  },
})
</script>

<style scoped>
.install-complete-card__content {
  min-height: 440px;
  display: grid;
  place-items: center;
  padding: 24px 12px;
}

.install-complete-status,
.install-complete-success,
.install-complete-error {
  width: min(100%, 480px);
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 18px;
}

.install-complete-copy h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.install-complete-copy p {
  margin: 6px 0 0;
  font-size: 13.5px;
  color: var(--sm-muted);
}

.install-complete-error__msg {
  color: rgb(var(--v-theme-error)) !important;
  overflow-wrap: anywhere;
}

.install-complete-progress,
.install-complete-summary {
  width: 100%;
  display: grid;
  gap: 8px;
  padding: 14px 16px;
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-surface-variant), 0.35);
  text-align: left;
}

.install-complete-progress__row,
.install-complete-summary__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13.5px;
}

.install-complete-progress__name {
  flex: 1;
  color: rgb(var(--v-theme-on-surface));
}

.install-complete-progress__status {
  font-size: 12px;
  color: var(--sm-muted);
}

.install-complete-progress__status.is-complete {
  color: rgb(var(--v-theme-success));
}

.install-complete-progress__status.is-failed {
  color: rgb(var(--v-theme-error));
}

.install-complete-summary__row span {
  color: var(--sm-muted);
}

.install-complete-summary__tip {
  margin: 4px 0 0;
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  font-size: 12.5px;
  color: var(--sm-muted);
}

.install-complete-btn {
  min-width: 180px;
}

.install-complete-alert {
  width: min(100%, 560px);
}
</style>
