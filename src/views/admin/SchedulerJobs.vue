<template>
  <section class="sm-page scheduler-jobs-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon icon="mdi-calendar-clock-outline" size="26" />
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('scheduler.jobs.title') }}</h1>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn color="primary" prepend-icon="mdi-refresh" :loading="loading" @click="loadOverview">
          {{ $t('common.actions.refresh') }}
        </v-btn>
      </div>
    </header>

    <div class="tenon-crossfade-container">
      <Transition name="tenon-crossfade">
        <AppErrorState
          v-if="errorMessage && !overview"
          key="err-state"
          :description="errorMessage"
          compact
          class="mb-4"
          @retry="loadOverview"
        />
        <v-alert v-else-if="errorMessage" key="err-alert" type="error" variant="tonal" density="compact" class="mb-4">
          {{ errorMessage }}
        </v-alert>
      </Transition>
    </div>

    <div v-if="overview || loading" class="tenon-crossfade-container mb-4">
      <Transition name="tenon-crossfade">
        <div v-if="!overview" key="summary-skeleton" class="scheduler-summary-grid" aria-busy="true">
          <div v-for="index in 4" :key="index" class="scheduler-summary-tile" aria-hidden="true">
            <span class="tenon-skeleton-block scheduler-summary-icon" />
            <div>
              <span class="tenon-skeleton-block scheduler-summary-label" />
              <span class="tenon-skeleton-block scheduler-summary-value" />
            </div>
          </div>
        </div>
        <div v-else key="summary-grid" class="scheduler-summary-grid" aria-live="polite">
          <div class="scheduler-summary-tile" :class="{ 'scheduler-summary-tile--success': overview?.runner_active }">
            <v-icon :icon="overview?.runner_active ? 'mdi-play-circle' : 'mdi-pause-circle'" />
            <div>
              <span>{{ $t('scheduler.jobs.fields.runnerStatus') }}</span>
              <strong>{{ overview?.runner_active ? $t('scheduler.jobs.fields.running') : $t('scheduler.jobs.fields.stopped') }}</strong>
            </div>
          </div>
          <div class="scheduler-summary-tile">
            <v-icon icon="mdi-format-list-bulleted" />
            <div>
              <span>{{ $t('scheduler.jobs.fields.totalJobs') }}</span>
              <strong><AppAnimatedNumber :value="overview?.total ?? 0" /></strong>
            </div>
          </div>
          <div class="scheduler-summary-tile">
            <v-icon icon="mdi-clock-check" />
            <div>
              <span>{{ $t('scheduler.jobs.fields.runningJobs') }}</span>
              <strong><AppAnimatedNumber :value="overview?.running ?? 0" /></strong>
            </div>
          </div>
          <div class="scheduler-summary-tile">
            <v-icon icon="mdi-puzzle" />
            <div>
              <span>{{ $t('scheduler.jobs.fields.pluginJobs') }}</span>
              <strong><AppAnimatedNumber :value="overview?.plugin_count ?? 0" /></strong>
            </div>
          </div>
        </div>
      </Transition>
    </div>

    <v-data-table
      v-if="overview || loading"
      :headers="headers"
      :items="jobs"
      hide-no-data
      item-value="job_id"
      density="comfortable"
      class="scheduler-jobs-table sm-list-table--page"
    >
      <template #thead="{ columns, items: visibleRows }">
        <AppTableState
          :columns="columns"
          :empty="visibleRows.length === 0"
          :loading="!overview"
          :rows="5"
          illustration="no-scheduled-jobs"
        />
      </template>
      <template #item.job_id="{ item }">
        <span :title="item.job_id">{{ taskLabel(item.job_id, locale) }}</span>
      </template>
      <template #item.owner="{ item }">
        <span :title="item.owner">{{ taskLabel(item.owner, locale) }}</span>
      </template>
      <template #item.source="{ item }">
        <span>
          {{ item.source === 'plugin' ? $t('scheduler.jobs.fields.pluginSource') : $t('scheduler.jobs.fields.builtinSource') }}
        </span>
      </template>
      <template #item.kind="{ item }">
        <span>
          {{ item.kind === 'cron' ? $t('scheduler.jobs.fields.cron') : $t('scheduler.jobs.fields.interval') }}
        </span>
      </template>
      <template #item.schedule="{ item }">
        <span :title="item.schedule">{{ intervalLabel(item.schedule, locale) }}</span>
      </template>
      <template #item.running="{ item }">
        <v-chip size="small" :color="item.running ? 'success' : 'default'" variant="tonal">
          {{ item.running ? $t('scheduler.jobs.fields.running') : $t('scheduler.jobs.fields.idle') }}
        </v-chip>
      </template>
      <template #item.description="{ item }">
        <span class="sm-cell-clamp-2 scheduler-jobs-table__text" :title="item.description || ''">
          {{ item.description || '-' }}
        </span>
      </template>
      <template #item.payload="{ item }">
        <code
          v-if="item.payload && Object.keys(item.payload).length"
          class="sm-cell-clamp-2 scheduler-jobs-table__payload"
          :title="stringifyPayload(item.payload)"
        >{{ stringifyPayload(item.payload) }}</code>
        <span v-else>-</span>
      </template>
    </v-data-table>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { getSchedulerOverviewApi, type SchedulerJob, type SchedulerOverviewResponse } from '@/shared/api/scheduler'
import AppTableState from '@/components/common/AppTableState.vue'
import AppErrorState from '@/components/common/AppErrorState.vue'
import AppAnimatedNumber from '@/components/common/AppAnimatedNumber.vue'

import { taskLabel, intervalLabel } from './taskLabels'

const { t, locale } = useI18n()
const loading = ref(true)
const errorMessage = ref('')
const overview = ref<SchedulerOverviewResponse | null>(null)

const headers = computed(() => [
  { title: t('scheduler.jobs.fields.jobId'), key: 'job_id', minWidth: 260 },
  { title: t('scheduler.jobs.fields.owner'), key: 'owner', width: 140 },
  { title: t('scheduler.jobs.fields.source'), key: 'source', width: 100 },
  { title: t('scheduler.jobs.fields.kind'), key: 'kind', width: 100 },
  { title: t('scheduler.jobs.fields.schedule'), key: 'schedule', minWidth: 160 },
  { title: t('scheduler.jobs.fields.description'), key: 'description', minWidth: 220 },
  { title: t('scheduler.jobs.fields.payload'), key: 'payload', minWidth: 200 },
  { title: t('scheduler.jobs.fields.status'), key: 'running', width: 110 },
])

const jobs = computed<SchedulerJob[]>(() => overview.value?.jobs || [])

function stringifyPayload(payload: unknown) {
  try {
    return JSON.stringify(payload)
  } catch {
    return String(payload)
  }
}

async function loadOverview() {
  loading.value = true
  errorMessage.value = ''
  try {
    const res = await getSchedulerOverviewApi()
    overview.value = res.data || null
  } catch (e: any) {
    errorMessage.value = e?.response?.data?.message || e?.message || t('common.errors.loadFailed')
    message.showError(null, errorMessage.value)
  } finally {
    loading.value = false
  }
}

onMounted(loadOverview)
</script>

<style scoped>
.scheduler-summary-grid {
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
}

.scheduler-summary-icon {
  width: 24px;
  height: 24px;
}

.scheduler-summary-label {
  width: 86px;
  height: 12px;
  margin-block: 3px;
}

.scheduler-summary-value {
  width: 48px;
  height: 20px;
  margin-block: 5px;
}

.scheduler-summary-tile {
  align-items: center;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 8px);
  box-shadow: var(--sm-shadow);
  display: flex;
  gap: 12px;
  padding: 16px;
}

.scheduler-summary-tile--success {
  border-color: rgba(var(--v-theme-success), 0.32);
  background: rgba(var(--v-theme-success), 0.08);
}

.scheduler-summary-tile > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.scheduler-summary-tile > div > span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
}

.scheduler-summary-tile strong {
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.35;
  font-size: 20px;
  font-weight: 700;
}

.scheduler-jobs-table {
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 8px);
  box-shadow: var(--sm-shadow);
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
}

.scheduler-jobs-table code {
  font-size: 12px;
  word-break: break-all;
}

.scheduler-jobs-table__text {
  max-width: 320px;
}

.scheduler-jobs-table__payload {
  max-width: 300px;
}
</style>
