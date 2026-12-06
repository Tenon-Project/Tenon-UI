<template>
  <div class="agent-audit-card dashboard-module-body">
    <div class="agent-audit-card__toolbar">
      <div class="dashboard-module-kpis agent-audit-card__stats" style="--dashboard-kpi-columns: 2">
        <div class="dashboard-module-kpi dashboard-module-kpi--primary">
          <span class="dashboard-module-kpi__label">{{ t('agent.auditCard.recentSessions') }}</span>
          <strong class="dashboard-module-kpi__value">{{ sessions.length }}</strong>
        </div>
        <div
          class="dashboard-module-kpi"
          :class="highRiskCount > 0 ? 'dashboard-module-kpi--error' : 'dashboard-module-kpi--success'"
        >
          <span class="dashboard-module-kpi__label">{{ t('agent.auditCard.highRiskSessions') }}</span>
          <strong class="dashboard-module-kpi__value">{{ highRiskCount }}</strong>
        </div>
      </div>
      <v-btn
        icon
        size="x-small"
        variant="tonal"
        color="primary"
        class="agent-audit-card__refresh"
        :loading="loading"
        :title="t('agent.auditCard.title')"
        @click="fetchSessions"
      >
        <v-icon icon="mdi-refresh" size="16" />
      </v-btn>
    </div>

    <div v-if="sessions.length" class="agent-audit-card__list">
      <div
        v-for="item in sessions.slice(0, 6)"
        :key="item.id || item.session_id"
        class="agent-audit-card__item"
      >
        <div class="agent-audit-card__item-main">
          <strong class="agent-audit-card__item-title" :title="item.session_title || item.session_id">
            {{ item.session_title || item.session_id || t('agent.auditCard.unlinkedSession') }}
          </strong>
          <span class="agent-audit-card__item-sub">
            {{ t('agent.auditCard.eventSummary', {
              count: item.event_count || 0,
              risk: riskLabel(item.highest_risk_level),
              time: formatTime(item.last_event_at),
            }) }}
          </span>
        </div>
        <span
          class="dashboard-module-status"
          :class="`dashboard-module-status--${riskTone(item.highest_risk_level)}`"
        >
          <i class="dashboard-module-status__dot" />
          {{ riskLabel(item.highest_risk_level) }}
        </span>
      </div>
    </div>
    <div v-else class="dashboard-module-empty agent-audit-card__empty">
      <v-icon icon="mdi-shield-check-outline" size="22" />
      <span>{{ loading ? t('agent.auditCard.loading') : t('agent.auditCard.empty') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { agentApiPath } from '@/shared/api/paths'
import { listAgentAuditSessions } from '@/views/agent/services/agentConfigApi.ts'

interface Props {
  /** 接口前缀；默认对齐后端模块清单声明的 `api/agent/`。 */
  apiBase?: string
}

interface AuditSession {
  id: string
  session_id: string
  session_title: string
  event_count: number
  highest_risk_level: string
  last_event_at: string
}

const props = withDefaults(defineProps<Props>(), {
  apiBase: agentApiPath(),
})

const { t } = useI18n()
const sessions = ref<AuditSession[]>([])
const loading = ref(false)

const apiBase = computed(() => String(props.apiBase || '').replace(/\/$/, ''))
const highRiskCount = computed(() => sessions.value.filter(
  (item) => ['critical', 'danger', 'high'].includes(String(item.highest_risk_level || '').toLowerCase()),
).length)

async function fetchSessions() {
  if (!apiBase.value) return
  loading.value = true
  try {
    sessions.value = await listAgentAuditSessions(apiBase.value, t('agent.auditCard.loadFailed'))
  } catch (error) {
    console.error('failed to load agent audit summary', error)
  } finally {
    loading.value = false
  }
}

function formatTime(value?: string) {
  if (!value) return ''
  return new Date(value).toLocaleString()
}

function riskLabel(value?: string) {
  return value || t('agent.auditCard.noRisk')
}

function riskTone(value?: string) {
  const normalized = String(value || '').toLowerCase()
  if (['critical', 'danger', 'high'].includes(normalized)) return 'error'
  if (['warning', 'medium'].includes(normalized)) return 'warning'
  return 'success'
}

onMounted(fetchSessions)
</script>

<style scoped>
.agent-audit-card {
  gap: 10px;
}

.agent-audit-card__toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 8px;
}

.agent-audit-card__refresh {
  margin-top: 2px;
}

.agent-audit-card__list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.agent-audit-card__item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 8px 4px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
}

.agent-audit-card__item:last-child {
  border-bottom: 0;
}

.agent-audit-card__item-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.agent-audit-card__item-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
}

.agent-audit-card__item-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 11px;
}
</style>
