<template>
  <section class="llm-audit-viewer" data-test="agent-audit-viewer">
    <header class="llm-audit-viewer__header">
      <div class="llm-audit-viewer__heading">
        <h2 class="llm-audit-viewer__title">
          {{ tr('agent.config.audit.title', 'LLM 对话审计') }}
        </h2>
      </div>

      <div class="llm-audit-viewer__header-actions">
        <v-btn-toggle
          v-model="viewMode"
          density="compact"
          variant="outlined"
          divided
          mandatory
        >
          <v-btn value="requests" size="small" data-test="audit-mode-requests">
            <v-icon start size="16">mdi-message-text-clock-outline</v-icon>
            {{ tr('agent.config.audit.viewModeRequests', '模型请求明细') }}
          </v-btn>
          <v-btn value="sessions" size="small" data-test="audit-mode-sessions">
            <v-icon start size="16">mdi-wrench-outline</v-icon>
            {{ tr('agent.config.audit.viewModeSessions', '会话工具汇总') }}
          </v-btn>
        </v-btn-toggle>
      </div>
    </header>

    <div class="llm-audit-viewer__kpi-grid">
      <div class="llm-kpi-card">
        <div class="llm-kpi-card__label">{{ tr('agent.config.audit.totalRequests7d', '近 7 天请求') }}</div>
        <div class="llm-kpi-card__value">{{ formatNumber(summary.requests) }}</div>
        <div class="llm-kpi-card__sub">
          {{ tr('agent.config.audit.auditCaptured', '已存正文') }}: {{ formatNumber(summary.with_audit) }}
        </div>
      </div>

      <div class="llm-kpi-card">
        <div class="llm-kpi-card__label">{{ tr('agent.config.audit.totalTokens7d', '近 7 天 Tokens') }}</div>
        <div class="llm-kpi-card__value">{{ formatNumber(summary.input_tokens + summary.output_tokens) }}</div>
        <div class="llm-kpi-card__sub">
          {{ tr('agent.config.audit.cacheHitRate', '缓存命中率') }}:
          {{ summaryCacheRate !== null ? `${summaryCacheRate}%` : '-' }}
          <span v-if="summary.reasoning_tokens">
            · {{ tr('agent.config.audit.reasoningTokens', '推理 Token') }} {{ formatNumber(summary.reasoning_tokens) }}
          </span>
        </div>
      </div>

      <div class="llm-kpi-card">
        <div class="llm-kpi-card__label">{{ tr('agent.config.audit.estimatedCost7d', '近 7 天估算费用') }}</div>
        <div class="llm-kpi-card__value">{{ formatCostUsd(summary.cost, true) }}</div>
        <div class="llm-kpi-card__sub">
          {{ tr('agent.config.audit.columnDuration', '耗时 / 速率') }}: {{ formatDurationMs(summary.duration_ms) }}
        </div>
      </div>

      <div class="llm-kpi-card">
        <div class="llm-kpi-card__label">{{ tr('agent.config.audit.auditStorage7d', '审计存储 / 去重') }}</div>
        <div class="llm-kpi-card__value">{{ formatBytes(summary.stored_bytes) }}</div>
        <div class="llm-kpi-card__sub">
          {{ tr('agent.config.audit.dedupSaved', '去重节省') }}: {{ formatBytes(summary.shared_bytes) }}
        </div>
      </div>
    </div>

    <v-alert
      v-if="errorMessage"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-3"
    >
      {{ errorMessage }}
    </v-alert>

    <template v-if="viewMode === 'requests'">
      <div class="llm-audit-viewer__toolbar">
        <v-text-field
          v-model="filters.search"
          :placeholder="tr('agent.config.audit.searchPlaceholder', '搜索模型、供应商、会话、IP 或 ID…')"
          prepend-inner-icon="mdi-magnify"
          variant="outlined"
          density="compact"
          hide-details
          clearable
          class="llm-audit-viewer__search"
          @keydown.enter="reloadRequests(1)"
          @click:clear="reloadRequests(1)"
        />

        <v-select
          v-model="filters.purpose"
          :items="purposeOptions"
          variant="outlined"
          density="compact"
          hide-details
          class="llm-audit-viewer__select"
        />

        <v-select
          v-model="filters.status"
          :items="statusOptions"
          variant="outlined"
          density="compact"
          hide-details
          class="llm-audit-viewer__select"
        />

        <v-switch
          v-model="filters.auditOnly"
          :label="tr('agent.config.audit.auditOnly', '仅含报文正文')"
          color="primary"
          density="compact"
          hide-details
          inset
          class="llm-audit-viewer__switch"
        />

        <v-btn
          icon
          size="small"
          variant="text"
          :loading="requestsLoading"
          :aria-label="tr('agent.config.audit.refresh', '刷新')"
          @click="refreshAll"
        >
          <v-icon>mdi-refresh</v-icon>
        </v-btn>
      </div>

      <div v-if="requestsLoading && !activities.length" class="llm-audit-viewer__state">
        <v-progress-circular indeterminate size="24" color="primary" />
        <span>{{ tr('agent.config.common.loading', '正在加载') }}</span>
      </div>

      <div v-else-if="!activities.length" class="llm-audit-viewer__empty">
        <StateIllustration name="no-audit-events" :width="144" />
        <div>{{ tr('agent.config.audit.noRequests', '暂无 LLM 请求记录') }}</div>
      </div>

      <template v-else>
        <div class="llm-audit-table-wrap">
          <v-table class="sm-list-table llm-audit-table" density="comfortable">
            <thead>
              <tr>
                <th>{{ tr('agent.config.audit.columnTime', '时间') }}</th>
                <th>{{ tr('agent.config.audit.columnSource', '来源与会话') }}</th>
                <th>{{ tr('agent.config.audit.columnModel', '模型 / 供应商') }}</th>
                <th>{{ tr('agent.config.audit.columnStatus', '状态') }}</th>
                <th>{{ tr('agent.config.audit.columnTokens', 'Token 明细') }}</th>
                <th>{{ tr('agent.config.audit.columnDuration', '耗时 / 速率') }}</th>
                <th>{{ tr('agent.config.audit.columnCost', '费用') }}</th>
                <th>{{ tr('agent.config.audit.columnAuditBody', '报文正文') }}</th>
                <th>{{ tr('agent.config.audit.columnActions', '操作') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in activities"
                :key="item.id"
                class="llm-audit-table__row"
                data-test="llm-audit-request-row"
                @click="openActivityDetail(item.id)"
              >
                <td class="text-no-wrap">
                  <div class="llm-audit-cell__primary">{{ formatDateTime(item.created_at) }}</div>
                  <div v-if="item.client_ip" class="llm-audit-cell__sub">IP: {{ item.client_ip }}</div>
                </td>
                <td>
                  <div class="llm-audit-cell__primary llm-audit-cell__truncate">
                    {{ item.session_title || tr('agent.config.audit.unboundSession', '未关联会话') }}
                  </div>
                  <div class="llm-audit-cell__sub">
                    <span>{{ purposeLabel(item.purpose) }}</span>
                    <span v-if="item.session_id"> · #{{ item.session_id }}</span>
                  </div>
                </td>
                <td>
                  <div class="llm-audit-cell__primary">{{ item.model_name || '-' }}</div>
                  <div v-if="item.provider_key" class="llm-audit-cell__sub">{{ item.provider_key }}</div>
                </td>
                <td class="text-no-wrap">
                  <div class="llm-audit-cell__badges">
                    <v-chip size="x-small" :color="statusColor(item.status)" variant="tonal">
                      {{ statusLabel(item.status) }}
                    </v-chip>
                    <v-chip v-if="item.streamed" size="x-small" variant="outlined">
                      SSE
                    </v-chip>
                  </div>
                </td>
                <td class="text-no-wrap">
                  <div class="llm-audit-cell__primary llm-audit-cell__mono">
                    {{ formatNumber(item.input_tokens) }} / {{ formatNumber(item.output_tokens) }}
                  </div>
                  <div v-if="item.cached_tokens || item.reasoning_tokens" class="llm-audit-cell__sub">
                    <span v-if="item.cached_tokens">
                      {{ tr('agent.config.audit.cached', '缓存命中') }} {{ formatNumber(item.cached_tokens) }}
                      <template v-if="cacheRateOf(item) !== null">({{ cacheRateOf(item) }}%)</template>
                    </span>
                    <span v-if="item.cached_tokens && item.reasoning_tokens"> · </span>
                    <span v-if="item.reasoning_tokens">R {{ formatNumber(item.reasoning_tokens) }}</span>
                  </div>
                </td>
                <td class="text-no-wrap">
                  <div class="llm-audit-cell__primary llm-audit-cell__mono">
                    {{ formatDurationMs(item.duration_ms) }}
                  </div>
                  <div class="llm-audit-cell__sub">
                    <template v-if="item.first_token_ms != null && item.first_token_ms > 0">
                      TTFT {{ formatDurationMs(item.first_token_ms) }}
                    </template>
                    <template v-if="speedOf(item) !== null">
                      · {{ speedOf(item) }} tok/s
                    </template>
                  </div>
                </td>
                <td class="text-no-wrap">
                  <div class="llm-audit-cell__primary llm-audit-cell__mono">
                    {{ formatCostUsd(item.estimated_cost, item.cost_estimated !== false) }}
                  </div>
                </td>
                <td class="text-no-wrap">
                  <v-chip
                    size="x-small"
                    :color="bodyChipColor(item)"
                    variant="tonal"
                  >
                    {{ bodyChipLabel(item) }}
                  </v-chip>
                </td>
                <td class="text-no-wrap" @click.stop>
                  <div class="sm-row-actions sm-row-actions--start">
                    <v-btn
                      size="x-small"
                      variant="tonal"
                      color="primary"
                      data-test="open-llm-audit-detail"
                      @click="openActivityDetail(item.id)"
                    >
                      {{ tr('agent.config.audit.openAudit', '查看审计') }}
                    </v-btn>
                  </div>
                </td>
              </tr>
            </tbody>
          </v-table>
        </div>

        <footer class="llm-audit-viewer__footer">
          <span class="llm-audit-viewer__total">
            共 {{ formatNumber(totalCount) }} 条
          </span>
          <v-select
            v-model="pageSize"
            :items="[20, 50, 100]"
            variant="outlined"
            density="compact"
            hide-details
            class="llm-audit-viewer__page-size"
          />
          <v-pagination
            v-model="currentPage"
            :length="maxPage"
            :total-visible="5"
            density="compact"
            @update:model-value="loadRequests($event)"
          />
        </footer>
      </template>
    </template>

    <template v-else>
      <div class="llm-audit-viewer__toolbar">
        <span class="llm-audit-viewer__sessions-caption">
          {{ t('agent.settings.configuredCount', { count: sessions.length }) }}
        </span>
        <v-btn
          icon
          size="small"
          variant="text"
          :loading="sessionsLoading"
          :aria-label="tr('agent.config.actions.refresh', '刷新')"
          @click="fetchSessions"
        >
          <v-icon>mdi-refresh</v-icon>
        </v-btn>
      </div>

      <div v-if="sessionsLoading && !sessions.length" class="llm-audit-viewer__state">
        <v-progress-circular indeterminate size="24" color="primary" />
        <span>{{ tr('agent.config.common.loading', '正在加载') }}</span>
      </div>

      <div v-else-if="!sessions.length" class="llm-audit-viewer__empty">
        <StateIllustration name="no-audit-events" :width="144" />
        <div>{{ tr('agent.config.audit.emptySessions', '暂无会话工具审计') }}</div>
      </div>

      <div v-else class="llm-audit-sessions">
        <article
          v-for="session in sessions"
          :key="session.id || session.session_id"
          class="llm-session-row"
        >
          <div class="llm-session-row__head" @click="toggleSession(session)">
            <v-icon size="18">
              {{ expandedSessionId === session.session_id ? 'mdi-chevron-down' : 'mdi-chevron-right' }}
            </v-icon>
            <div class="llm-session-row__title">
              <strong>{{ session.session_title || tr('agent.config.audit.unboundSession', '未关联会话') }}</strong>
              <span class="llm-session-row__meta">
                <span>{{ formatDateTime(session.last_event_at) }}</span>
                <span>{{ tr('agent.config.audit.events', '事件') }} {{ session.event_count || 0 }}</span>
                <span>{{ tr('agent.config.audit.tools', '工具') }} {{ session.tool_call_count || 0 }}</span>
                <span>{{ tr('agent.config.audit.approvals', '审批') }} {{ session.approval_count || 0 }}</span>
              </span>
            </div>
            <v-chip size="x-small" :color="riskColor(session.highest_risk_level)" variant="tonal">
              {{ session.highest_risk_level || tr('agent.config.audit.noRisk', '无风险') }}
            </v-chip>
            <v-btn
              size="x-small"
              variant="text"
              :loading="sessionLoadingId === session.session_id"
              @click.stop="toggleSession(session)"
            >
              {{ expandedSessionId === session.session_id ? tr('agent.config.audit.hideDetails', '收起') : tr('agent.config.audit.viewDetails', '明细') }}
            </v-btn>
          </div>

          <div v-if="expandedSessionId === session.session_id" class="llm-session-row__body">
            <div v-if="(sessionDetails[session.session_id] || []).length" class="llm-session-row__events">
              <div
                v-for="detail in sessionDetails[session.session_id]"
                :key="detail.id"
                class="llm-session-row__event-item"
              >
                <strong>{{ detail.tool_name || detail.action || '-' }}</strong>
                <v-chip size="x-small" :color="riskColor(detail.risk_level)" variant="tonal">
                  {{ detail.risk_level || tr('agent.config.audit.noRisk', '无风险') }}
                </v-chip>
                <v-chip size="x-small" variant="outlined">{{ detail.status }}</v-chip>
                <span class="llm-session-row__event-time">{{ formatDateTime(detail.created_at) }}</span>
              </div>
            </div>

            <div class="llm-session-row__requests">
              <div class="llm-session-row__requests-head">
                <strong>{{ tr('agent.config.audit.requests', '模型请求') }}</strong>
                <v-btn
                  size="x-small"
                  variant="text"
                  :loading="sessionReqLoadingId === session.session_id"
                  @click="loadSessionReqs(session.session_id)"
                >
                  {{ tr('agent.config.audit.loadRequests', '加载请求') }}
                </v-btn>
              </div>
              <div
                v-for="req in sessionRequests[session.session_id] || []"
                :key="req.id"
                class="llm-session-row__req-item"
              >
                <div>
                  <strong>{{ req.model_name || '-' }}</strong>
                  <span class="llm-session-row__req-meta">
                    {{ formatDateTime(req.created_at) }} ·
                    {{ tr('agent.config.audit.tokens', '输入/输出') }} {{ req.input_tokens }}/{{ req.output_tokens }}
                  </span>
                </div>
                <v-btn
                  size="x-small"
                  variant="tonal"
                  color="primary"
                  @click="openActivityDetail(req.id)"
                >
                  {{ tr('agent.config.audit.openAudit', '查看审计') }}
                </v-btn>
              </div>
            </div>
          </div>
        </article>
      </div>
    </template>

    <LlmAuditDetailDialog
      v-model="detailOpen"
      :detail="detailData"
      :resource-scope="detailScope"
      :loading="detailLoading"
      :error="detailError"
    />
  </section>
</template>

<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { authenticationRevision } from '@/shared/auth/tokenStorage'
import {
  fetchActivityDetail,
  fetchUsageSummary,
  listActivities,
  listAgentAuditDetails,
  listAgentAuditSessions,
  listSessionRequests,
  type AgentAuditConversationDetail,
  type AgentAuditDetail,
  type AgentAuditSession,
  type AgentRequestSummary,
  type AgentUsageSummary,
} from '../services/agentConfigApi'
import {
  computeCacheHitRate,
  computeOutputSpeedTps,
  formatBytes,
  formatCostUsd,
  formatDurationMs,
  formatNumber,
} from '../utils/llmAudit'
import LlmAuditDetailDialog from './LlmAuditDetailDialog.vue'

const props = defineProps<{
  apiBase: string
}>()

const { t } = useI18n()

function tr(key: string, fallback: string) {
  const translated = t(key)
  const val = typeof translated === 'string' ? translated : String(translated ?? '')
  return val && val !== key ? val : fallback
}

const viewMode = ref<'requests' | 'sessions'>('requests')
const errorMessage = ref('')

const summary = ref<AgentUsageSummary>({
  requests: 0,
  input_tokens: 0,
  output_tokens: 0,
  cached_tokens: 0,
  reasoning_tokens: 0,
  duration_ms: 0,
  stored_bytes: 0,
  shared_bytes: 0,
  with_audit: 0,
  cost: 0,
  by_model: [],
})

const filters = reactive({
  search: '',
  purpose: '',
  status: '',
  auditOnly: false,
})

const activities = ref<AgentRequestSummary[]>([])
const requestsLoading = ref(false)
const currentPage = ref(1)
const pageSize = ref(20)
const maxPage = ref(1)
const totalCount = ref(0)

const sessions = ref<AgentAuditSession[]>([])
const sessionsLoading = ref(false)
const expandedSessionId = ref('')
const sessionLoadingId = ref('')
const sessionReqLoadingId = ref('')
const sessionDetails = ref<Record<string, AgentAuditDetail[]>>({})
const sessionRequests = ref<Record<string, AgentRequestSummary[]>>({})

const detailOpen = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const detailData = ref<AgentAuditConversationDetail | null>(null)
let detailRequestVersion = 0
const detailScope = computed(() => JSON.stringify([props.apiBase, authenticationRevision.value]))

function clearActivityDetail() {
  ++detailRequestVersion
  detailData.value = null
  detailError.value = ''
  detailLoading.value = false
}

watch(detailOpen, open => { if (!open) clearActivityDetail() }, { flush: 'sync' })
watch(detailScope, () => {
  detailOpen.value = false
  clearActivityDetail()
}, { flush: 'sync' })

const summaryCacheRate = computed(() =>
  computeCacheHitRate(summary.value.input_tokens, summary.value.cached_tokens),
)

const purposeOptions = computed(() => [
  { title: tr('agent.config.audit.allPurposes', '全部用途'), value: '' },
  { title: tr('agent.config.audit.purposeChat', '对话'), value: 'chat' },
  { title: tr('agent.config.audit.purposeCompact', '上下文压缩'), value: 'compact' },
  { title: tr('agent.config.audit.purposeSubagent', '子任务协作'), value: 'subagent' },
  { title: tr('agent.config.audit.purposeEditorAssist', '编辑器辅助'), value: 'editor_assist' },
  { title: tr('agent.config.audit.purposeTerminalAudit', '终端审计'), value: 'terminal_audit' },
  { title: tr('agent.config.audit.purposeWorkspaceAi', '工作区助手'), value: 'workspace_ai' },
])

const statusOptions = computed(() => [
  { title: tr('agent.config.audit.allStatuses', '全部状态'), value: '' },
  { title: tr('agent.config.audit.statusSuccess', '成功'), value: 'success' },
  { title: tr('agent.config.audit.statusError', '失败'), value: 'error' },
  { title: tr('agent.config.audit.statusRateLimited', '限流'), value: 'rate_limited' },
  { title: tr('agent.config.audit.statusCancelled', '已取消'), value: 'cancelled' },
])

let searchTimer: number | null = null

watch(
  () => filters.search,
  () => {
    if (searchTimer !== null) window.clearTimeout(searchTimer)
    searchTimer = window.setTimeout(() => {
      void reloadRequests(1)
    }, 300)
  },
)

watch(
  () => [filters.purpose, filters.status, filters.auditOnly, pageSize.value],
  () => {
    void reloadRequests(1)
  },
)

watch(viewMode, (mode) => {
  if (mode === 'sessions' && !sessions.value.length) {
    void fetchSessions()
  }
})

async function loadSummary() {
  try {
    summary.value = await fetchUsageSummary(
      props.apiBase,
      7,
      tr('agent.config.audit.loadFailed', '审计加载失败'),
    )
  } catch (err) {
    console.error('Failed to fetch usage summary:', err)
  }
}

async function loadRequests(page = currentPage.value) {
  requestsLoading.value = true
  errorMessage.value = ''
  try {
    const res = await listActivities(
      props.apiBase,
      {
        search: filters.search,
        purpose: filters.purpose,
        status: filters.status,
        audit_only: filters.auditOnly,
        currentPage: page,
        pageSize: pageSize.value,
      },
      tr('agent.config.audit.loadFailed', '审计加载失败'),
    )
    activities.value = res.list
    currentPage.value = res.currentPage
    maxPage.value = Math.max(1, res.maxPage)
    totalCount.value = res.total
  } catch (err) {
    console.error('Failed to fetch LLM activities:', err)
    errorMessage.value = err instanceof Error ? err.message : tr('agent.config.audit.loadFailed', '审计加载失败')
  } finally {
    requestsLoading.value = false
  }
}

function reloadRequests(page = 1) {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer)
    searchTimer = null
  }
  return loadRequests(page)
}

async function refreshAll() {
  await Promise.all([loadSummary(), loadRequests(currentPage.value)])
}

async function fetchSessions() {
  sessionsLoading.value = true
  errorMessage.value = ''
  try {
    sessions.value = await listAgentAuditSessions(
      props.apiBase,
      tr('agent.config.audit.loadFailed', '审计加载失败'),
    )
  } catch (err) {
    console.error('Failed to fetch audit sessions:', err)
    errorMessage.value = err instanceof Error ? err.message : tr('agent.config.audit.loadFailed', '审计加载失败')
  } finally {
    sessionsLoading.value = false
  }
}

async function toggleSession(session: AgentAuditSession) {
  if (!session.session_id) return
  if (expandedSessionId.value === session.session_id) {
    expandedSessionId.value = ''
    return
  }
  expandedSessionId.value = session.session_id
  if (!sessionRequests.value[session.session_id]) {
    void loadSessionReqs(session.session_id)
  }
  if (sessionDetails.value[session.session_id]) return
  sessionLoadingId.value = session.session_id
  try {
    const list = await listAgentAuditDetails(
      props.apiBase,
      session.session_id,
      tr('agent.config.audit.loadFailed', '审计加载失败'),
    )
    sessionDetails.value = { ...sessionDetails.value, [session.session_id]: list }
  } catch (err) {
    console.error('Failed to fetch session tool audits:', err)
    errorMessage.value = err instanceof Error ? err.message : tr('agent.config.audit.loadFailed', '审计加载失败')
  } finally {
    sessionLoadingId.value = ''
  }
}

async function loadSessionReqs(sessionId: string) {
  if (!sessionId) return
  sessionReqLoadingId.value = sessionId
  try {
    const list = await listSessionRequests(
      props.apiBase,
      sessionId,
      tr('agent.config.audit.loadFailed', '审计加载失败'),
    )
    sessionRequests.value = { ...sessionRequests.value, [sessionId]: list }
  } catch (err) {
    console.error('Failed to load session requests:', err)
  } finally {
    sessionReqLoadingId.value = ''
  }
}

async function openActivityDetail(activityId: string) {
  if (!activityId) return
  const version = ++detailRequestVersion
  const isCurrent = () => version === detailRequestVersion && detailOpen.value
  detailOpen.value = true
  detailLoading.value = true
  detailError.value = ''
  detailData.value = null
  try {
    const detail = await fetchActivityDetail(
      props.apiBase,
      activityId,
      tr('agent.config.audit.loadFailed', '审计加载失败'),
    )
    if (isCurrent()) detailData.value = detail
  } catch (err) {
    if (!isCurrent()) return
    console.error('Failed to fetch LLM audit detail:', err)
    detailError.value = err instanceof Error ? err.message : tr('agent.config.audit.loadFailed', '审计加载失败')
  } finally {
    if (isCurrent()) detailLoading.value = false
  }
}

function formatDateTime(iso?: string): string {
  if (!iso) return '-'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
}

function cacheRateOf(item: AgentRequestSummary): number | null {
  return computeCacheHitRate(item.input_tokens, item.cached_tokens)
}

function speedOf(item: AgentRequestSummary): number | null {
  return computeOutputSpeedTps(item.output_tokens, item.duration_ms, item.first_token_ms)
}

function bodyChipColor(item: AgentRequestSummary): string {
  if (item.has_request_body && item.has_response_body) return 'success'
  if (item.has_audit) return 'warning'
  return 'secondary'
}

function bodyChipLabel(item: AgentRequestSummary): string {
  if (item.has_request_body && item.has_response_body) {
    return tr('agent.config.audit.auditCaptured', '已存正文')
  }
  if (item.has_audit) {
    return tr('agent.config.audit.auditPartial', '部分正文')
  }
  return tr('agent.config.audit.auditMetadataOnly', '仅元数据')
}

function statusColor(status?: string): string {
  const s = String(status || '').toLowerCase()
  if (s === 'success') return 'success'
  if (s === 'error') return 'error'
  if (s === 'rate_limited') return 'warning'
  return 'secondary'
}

function statusLabel(status?: string): string {
  const s = String(status || '').toLowerCase()
  if (s === 'success') return tr('agent.config.audit.statusSuccess', '成功')
  if (s === 'error') return tr('agent.config.audit.statusError', '失败')
  if (s === 'rate_limited') return tr('agent.config.audit.statusRateLimited', '限流')
  if (s === 'cancelled') return tr('agent.config.audit.statusCancelled', '已取消')
  return status || '-'
}

function purposeLabel(purpose?: string): string {
  const map: Record<string, [string, string]> = {
    chat: ['agent.config.audit.purposeChat', '对话'],
    compact: ['agent.config.audit.purposeCompact', '上下文压缩'],
    subagent: ['agent.config.audit.purposeSubagent', '子任务协作'],
    editor_assist: ['agent.config.audit.purposeEditorAssist', '编辑器辅助'],
    terminal_audit: ['agent.config.audit.purposeTerminalAudit', '终端审计'],
    workspace_ai: ['agent.config.audit.purposeWorkspaceAi', '工作区助手'],
  }
  const entry = map[String(purpose || '')]
  return entry ? tr(entry[0], entry[1]) : (purpose || '-')
}

function riskColor(risk?: string): string {
  const r = String(risk || '').toLowerCase()
  if (['critical', 'danger', 'high', 'system'].includes(r)) return 'error'
  if (['write', 'medium', 'warning'].includes(r)) return 'warning'
  if (['read', 'low'].includes(r)) return 'info'
  return 'secondary'
}

onMounted(() => {
  void refreshAll()
})

onBeforeUnmount(() => {
  clearActivityDetail()
  if (searchTimer !== null) window.clearTimeout(searchTimer)
})
</script>

<style scoped>
.llm-audit-viewer {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  width: 100%;
}

.llm-audit-viewer__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.llm-audit-viewer__heading {
  min-width: 0;
}

.llm-audit-viewer__title {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  line-height: 1.3;
}

.llm-audit-viewer__subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.64);
}

.llm-audit-viewer__kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 960px) {
  .llm-audit-viewer__kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .llm-audit-viewer__kpi-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.llm-kpi-card {
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.14);
  min-width: 0;
}

.llm-kpi-card__label {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.64);
  margin-bottom: 4px;
}

.llm-kpi-card__value {
  font-size: 20px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
}

.llm-kpi-card__sub {
  margin-top: 4px;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-variant-numeric: tabular-nums;
}

.llm-audit-viewer__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.llm-audit-viewer__search {
  flex: 1 1 240px;
  min-width: 200px;
}

.llm-audit-viewer__select {
  flex: 0 1 160px;
  min-width: 136px;
}

.llm-audit-viewer__switch {
  flex: 0 0 auto;
  margin-inline: 4px;
}

.llm-audit-viewer__sessions-caption {
  margin-inline-end: auto;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.llm-audit-viewer__state,
.llm-audit-viewer__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 16px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 13px;
}

.llm-audit-table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
}

.llm-audit-table__row {
  cursor: pointer;
}

.llm-audit-table__row:hover {
  background: rgba(var(--v-theme-surface-variant), 0.22);
}

.llm-audit-cell__primary {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.35;
}

.llm-audit-cell__truncate {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.llm-audit-cell__sub {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
}

.llm-audit-cell__mono {
  font-variant-numeric: tabular-nums;
}

.llm-audit-cell__badges {
  display: flex;
  align-items: center;
  gap: 6px;
}

.llm-audit-viewer__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.llm-audit-viewer__total {
  margin-inline-end: auto;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.64);
}

.llm-audit-viewer__page-size {
  max-width: 96px;
}

.llm-audit-sessions {
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  overflow: hidden;
}

.llm-session-row + .llm-session-row {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.llm-session-row__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  cursor: pointer;
}

.llm-session-row__head:hover {
  background: rgba(var(--v-theme-surface-variant), 0.18);
}

.llm-session-row__title {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}

.llm-session-row__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.llm-session-row__body {
  padding: 12px 14px 14px 36px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgba(var(--v-theme-surface-variant), 0.08);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.llm-session-row__events {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.llm-session-row__event-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.llm-session-row__event-time {
  margin-inline-start: auto;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.58);
}

.llm-session-row__requests-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  margin-bottom: 6px;
}

.llm-session-row__req-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  border-top: 1px dashed rgba(var(--v-border-color), var(--v-border-opacity));
  font-size: 12px;
}

.llm-session-row__req-meta {
  margin-inline-start: 8px;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
</style>
