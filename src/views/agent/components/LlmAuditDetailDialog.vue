<template>
  <v-dialog
    :model-value="modelValue"
    max-width="1180"
    scrollable
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card class="llm-detail-dialog" data-test="llm-audit-detail-dialog">
      <div class="llm-detail-dialog__header">
        <div class="llm-detail-dialog__title-block">
          <div class="llm-detail-dialog__title-row">
            <v-icon size="20" color="primary">mdi-text-box-search-outline</v-icon>
            <h3 class="llm-detail-dialog__title">
              {{ tr('agent.config.audit.detailTitle', '对话审计') }}
            </h3>
            <template v-if="activity">
              <v-chip size="x-small" :color="statusColor(activity.status)" variant="tonal">
                {{ statusLabel(activity.status) }}
              </v-chip>
              <v-chip size="x-small" variant="outlined">
                {{ activity.model_name || '-' }}
              </v-chip>
              <v-chip v-if="activity.purpose" size="x-small" variant="tonal" color="secondary">
                {{ purposeLabel(activity.purpose) }}
              </v-chip>
              <v-chip v-if="activity.streamed" size="x-small" variant="outlined">
                SSE
              </v-chip>
            </template>
          </div>
          <div v-if="activity" class="llm-detail-dialog__subtitle">
            <span>{{ formatDateTime(activity.created_at) }}</span>
            <span v-if="activity.session_title">· {{ activity.session_title }}</span>
            <span v-if="activity.provider_key">· {{ activity.provider_key }}</span>
            <span v-if="activity.client_ip">· IP: {{ activity.client_ip }}</span>
            <button
              v-if="requestIdentifier"
              type="button"
              class="llm-detail-dialog__id-pill"
              :title="tr('agent.config.audit.copy', '复制')"
              @click="copyString('reqId', requestIdentifier)"
            >
              <span>{{ requestIdentifier }}</span>
              <v-icon size="12">{{ copiedKey === 'reqId' ? 'mdi-check' : 'mdi-content-copy' }}</v-icon>
            </button>
          </div>
        </div>
        <v-btn
          icon
          variant="text"
          size="small"
          rounded="lg"
          aria-label="关闭"
          @click="emit('update:modelValue', false)"
        >
          <v-icon size="18">mdi-close</v-icon>
        </v-btn>
      </div>

      <v-card-text class="llm-detail-dialog__body">
        <div v-if="loading" class="llm-detail-dialog__state">
          <v-progress-circular indeterminate color="primary" size="28" />
          <span>{{ tr('agent.config.common.loading', '正在加载') }}</span>
        </div>

        <v-alert
          v-else-if="error"
          type="error"
          variant="tonal"
          class="mb-4"
        >
          {{ error }}
        </v-alert>

        <template v-else-if="modelValue && detail && activity && metrics">
          <div class="llm-detail-metrics-grid">
            <div class="llm-metric-tile">
              <div class="llm-metric-tile__label">{{ tr('agent.config.audit.metricDuration', '总耗时与首字延迟') }}</div>
              <div class="llm-metric-tile__value">{{ formatDurationMs(activity.duration_ms) }}</div>
              <div class="llm-metric-tile__sub">
                {{ tr('agent.config.audit.ttft', '首字延迟') }}:
                {{ activity.first_token_ms != null && activity.first_token_ms > 0 ? formatDurationMs(activity.first_token_ms) : tr('agent.config.audit.unmeasured', '未采集') }}
                <template v-if="metrics.outputSpeedTps !== null">
                  · {{ metrics.outputSpeedTps }} tok/s
                </template>
              </div>
            </div>

            <div class="llm-metric-tile">
              <div class="llm-metric-tile__label">{{ tr('agent.config.audit.metricTokens', 'Token 统计') }}</div>
              <div class="llm-metric-tile__value">
                {{ formatNumber(activity.input_tokens) }} / {{ formatNumber(activity.output_tokens) }}
              </div>
              <div class="llm-metric-tile__sub">
                {{ tr('agent.config.audit.tokens', '输入/输出') }} · 总计 {{ formatNumber(metrics.totalTokens) }}
              </div>
            </div>

            <div class="llm-metric-tile">
              <div class="llm-metric-tile__label">{{ tr('agent.config.audit.metricCache', '缓存与推理') }}</div>
              <div class="llm-metric-tile__value">
                {{ metrics.cacheHitRatePct !== null ? `${metrics.cacheHitRatePct}%` : '-' }}
              </div>
              <div class="llm-metric-tile__sub">
                {{ tr('agent.config.audit.cached', '缓存命中') }}: {{ formatNumber(activity.cached_tokens) }}
                · {{ tr('agent.config.audit.reasoningTokens', '推理 Token') }}: {{ formatNumber(activity.reasoning_tokens) }}
              </div>
            </div>

            <div class="llm-metric-tile">
              <div class="llm-metric-tile__label">{{ tr('agent.config.audit.metricStorage', '费用与存储去重') }}</div>
              <div class="llm-metric-tile__value">
                {{ formatCostUsd(activity.estimated_cost, activity.cost_estimated !== false) }}
              </div>
              <div class="llm-metric-tile__sub">
                {{ tr('agent.config.audit.compressedStored', '实占存储') }}: {{ formatBytes(detail.audit.stored_bytes) }}
                <template v-if="metrics.savedBytes > 0">
                  · {{ tr('agent.config.audit.dedupSaved', '去重节省') }} {{ formatBytes(metrics.savedBytes) }}
                </template>
              </div>
            </div>
          </div>

          <v-tabs
            v-model="activeTab"
            density="compact"
            color="primary"
            class="llm-detail-dialog__tabs"
          >
            <v-tab value="transcript">
              <v-icon start size="16">mdi-forum-outline</v-icon>
              {{ tr('agent.config.audit.tabTranscript', '对话内容') }}
            </v-tab>
            <v-tab value="payload">
              <v-icon start size="16">mdi-code-json</v-icon>
              {{ tr('agent.config.audit.tabPayload', '报文数据') }}
            </v-tab>
            <v-tab value="performance">
              <v-icon start size="16">mdi-chart-timeline-variant</v-icon>
              {{ tr('agent.config.audit.tabPerformance', '性能分析') }}
            </v-tab>
            <v-tab value="events">
              <v-icon start size="16">mdi-wrench-clock</v-icon>
              {{ tr('agent.config.audit.tabEvents', '工具与元信息') }}
              <v-chip v-if="detail.events.length" size="x-small" variant="tonal" class="ml-2">
                {{ detail.events.length }}
              </v-chip>
            </v-tab>
          </v-tabs>

          <div class="llm-detail-dialog__panel">
            <template v-if="activeTab === 'transcript'">
              <v-alert
                v-if="!hasAnyBody"
                type="info"
                variant="tonal"
                class="mb-4"
                data-test="audit-body-placeholder-banner"
              >
                <div class="font-weight-medium">{{ tr('agent.config.audit.noPayloadTitle', '未采集该请求的完整报文正文') }}</div>
                <div class="text-caption mt-1">{{ missingBodyHint }}</div>
              </v-alert>
              <v-alert
                v-else-if="!hasBothSides"
                type="warning"
                variant="tonal"
                density="compact"
                class="mb-3"
              >
                {{ missingSideSummary }}
              </v-alert>
              <LlmAuditTranscript
                v-if="hasAnyBody"
                :key="bodyResourceKey"
                :request-blocks="authorizedRequestBody"
                :response-blocks="authorizedResponseBody"
              />
            </template>

            <template v-else-if="activeTab === 'payload'">
              <div class="llm-payload__toolbar">
                <v-btn-toggle v-model="payloadSideMode" density="compact" variant="outlined" divided mandatory>
                  <v-btn value="split" size="x-small">{{ tr('agent.config.audit.viewSplit', '分栏对比') }}</v-btn>
                  <v-btn value="request" size="x-small">{{ tr('agent.config.audit.viewRequestOnly', '仅请求') }}</v-btn>
                  <v-btn value="response" size="x-small">{{ tr('agent.config.audit.viewResponseOnly', '仅响应') }}</v-btn>
                </v-btn-toggle>

                <v-btn-toggle v-model="prettyPayload" density="compact" variant="outlined" divided mandatory>
                  <v-btn :value="true" size="x-small">{{ tr('agent.config.audit.prettyJson', '格式化 JSON') }}</v-btn>
                  <v-btn :value="false" size="x-small">{{ tr('agent.config.audit.rawJson', '原始 JSON') }}</v-btn>
                </v-btn-toggle>
              </div>

              <div :class="['llm-payload__grid', { 'is-single': payloadSideMode !== 'split' }]">
                <section v-if="payloadSideMode !== 'response'" class="llm-payload__pane">
                  <div class="llm-payload__pane-header">
                    <strong>{{ tr('agent.config.audit.requestPayload', '请求报文') }}</strong>
                    <span class="llm-payload__meta">{{ formatBytes(detail.audit.request_bytes) }}</span>
                    <span class="llm-payload__spacer" />
                    <v-btn
                      v-if="requestPayloadText"
                      size="x-small"
                      variant="text"
                      @click="copyString('reqJson', requestPayloadText)"
                    >
                      <v-icon start size="14">{{ copiedKey === 'reqJson' ? 'mdi-check' : 'mdi-content-copy' }}</v-icon>
                      {{ copiedKey === 'reqJson' ? tr('agent.config.audit.copied', '已复制') : tr('agent.config.audit.copy', '复制') }}
                    </v-btn>
                  </div>
                  <SnapshotLogViewer
                    v-if="requestPayloadText"
                    class="llm-payload__viewer"
                    :resource-key="JSON.stringify([bodyResourceKey, 'request', prettyPayload])"
                    :text="requestPayloadText"
                    :history="requestHistory"
                    :follow-on-open="false"
                    stream="request"
                  />
                  <div v-else class="llm-payload__empty">
                    {{ sideEmptyHint(detail.request_body_status) }}
                  </div>
                </section>

                <section v-if="payloadSideMode !== 'request'" class="llm-payload__pane">
                  <div class="llm-payload__pane-header">
                    <strong>{{ tr('agent.config.audit.responsePayload', '响应报文') }}</strong>
                    <span class="llm-payload__meta">{{ formatBytes(detail.audit.response_bytes) }}</span>
                    <span class="llm-payload__spacer" />
                    <v-btn
                      v-if="responsePayloadText"
                      size="x-small"
                      variant="text"
                      @click="copyString('respJson', responsePayloadText)"
                    >
                      <v-icon start size="14">{{ copiedKey === 'respJson' ? 'mdi-check' : 'mdi-content-copy' }}</v-icon>
                      {{ copiedKey === 'respJson' ? tr('agent.config.audit.copied', '已复制') : tr('agent.config.audit.copy', '复制') }}
                    </v-btn>
                  </div>
                  <SnapshotLogViewer
                    v-if="responsePayloadText"
                    class="llm-payload__viewer"
                    :resource-key="JSON.stringify([bodyResourceKey, 'response', prettyPayload])"
                    :text="responsePayloadText"
                    :history="responseHistory"
                    :follow-on-open="false"
                    stream="response"
                  />
                  <div v-else class="llm-payload__empty">
                    {{ sideEmptyHint(detail.response_body_status) }}
                  </div>
                </section>
              </div>
            </template>

            <template v-else-if="activeTab === 'performance'">
              <div class="llm-perf__grid">
                <section class="llm-perf__section">
                  <div class="llm-perf__section-header">
                    <h4>{{ tr('agent.config.audit.phaseShare', '耗时构成分析') }}</h4>
                    <span>{{ formatDurationMs(metrics.totalMs) }}</span>
                  </div>
                  <div v-if="metrics.totalMs > 0" class="llm-share-bar">
                    <div
                      v-if="metrics.hasTimingBreakdown"
                      class="llm-share-bar__seg is-ttft"
                      :style="{ width: `${metrics.ttftPct}%` }"
                      :title="`${tr('agent.config.audit.ttft', '首字延迟')}: ${formatDurationMs(metrics.ttftMs)} (${metrics.ttftPct}%)`"
                    />
                    <div
                      class="llm-share-bar__seg is-decode"
                      :style="{ width: `${metrics.decodePct}%` }"
                      :title="`${tr('agent.config.audit.decodeDuration', '生成耗时')}: ${formatDurationMs(metrics.decodeMs)} (${metrics.decodePct}%)`"
                    />
                  </div>
                  <div class="llm-share-legend">
                    <div class="llm-share-legend__item">
                      <span class="llm-share-dot is-ttft" />
                      <span>{{ tr('agent.config.audit.ttft', '首字延迟') }}</span>
                      <strong>
                        {{ metrics.hasTimingBreakdown ? `${formatDurationMs(metrics.ttftMs)} (${metrics.ttftPct}%)` : tr('agent.config.audit.unmeasured', '未采集') }}
                      </strong>
                    </div>
                    <div class="llm-share-legend__item">
                      <span class="llm-share-dot is-decode" />
                      <span>{{ tr('agent.config.audit.decodeDuration', '生成耗时') }}</span>
                      <strong>
                        {{ metrics.decodeMs !== null ? `${formatDurationMs(metrics.decodeMs)} (${metrics.decodePct}%)` : '-' }}
                      </strong>
                    </div>
                    <div class="llm-share-legend__item">
                      <span class="llm-share-dot is-speed" />
                      <span>{{ tr('agent.config.audit.outputSpeed', '输出速率') }}</span>
                      <strong>{{ metrics.outputSpeedTps !== null ? `${metrics.outputSpeedTps} tok/s` : '-' }}</strong>
                    </div>
                  </div>
                </section>

                <section class="llm-perf__section">
                  <div class="llm-perf__section-header">
                    <h4>{{ tr('agent.config.audit.tokenComposition', 'Token 构成分布') }}</h4>
                    <span>{{ formatNumber(metrics.totalTokens) }}</span>
                  </div>
                  <div v-if="metrics.totalTokens > 0" class="llm-share-bar">
                    <div
                      class="llm-share-bar__seg is-uncached"
                      :style="{ width: `${metrics.uncachedInputPct}%` }"
                    />
                    <div
                      class="llm-share-bar__seg is-cached"
                      :style="{ width: `${metrics.cachedPct}%` }"
                    />
                    <div
                      class="llm-share-bar__seg is-output"
                      :style="{ width: `${metrics.outputPct}%` }"
                    />
                  </div>
                  <div class="llm-share-legend">
                    <div class="llm-share-legend__item">
                      <span class="llm-share-dot is-uncached" />
                      <span>未缓存输入</span>
                      <strong>{{ formatNumber(metrics.uncachedInputTokens) }} ({{ metrics.uncachedInputPct }}%)</strong>
                    </div>
                    <div class="llm-share-legend__item">
                      <span class="llm-share-dot is-cached" />
                      <span>{{ tr('agent.config.audit.cached', '缓存命中') }}</span>
                      <strong>{{ formatNumber(metrics.cachedTokens) }} ({{ metrics.cachedPct }}%)</strong>
                    </div>
                    <div class="llm-share-legend__item">
                      <span class="llm-share-dot is-output" />
                      <span>输出 (含推理 {{ formatNumber(metrics.reasoningTokens) }})</span>
                      <strong>{{ formatNumber(metrics.outputTokens) }} ({{ metrics.outputPct }}%)</strong>
                    </div>
                  </div>
                </section>

                <section v-if="detail.session_stats" class="llm-perf__section is-wide">
                  <div class="llm-perf__section-header">
                    <h4>{{ tr('agent.config.audit.sessionCumulative', '所属会话累计统计') }}</h4>
                    <span>{{ tr('agent.config.audit.sessionRequestCount', '会话总请求') }}: {{ detail.session_stats.request_count }}</span>
                  </div>
                  <div class="llm-perf__session-stats">
                    <div>
                      <span>{{ tr('agent.config.audit.tokens', '输入/输出') }}</span>
                      <strong>{{ formatNumber(detail.session_stats.input_tokens) }} / {{ formatNumber(detail.session_stats.output_tokens) }}</strong>
                    </div>
                    <div>
                      <span>{{ tr('agent.config.audit.cached', '缓存命中') }}</span>
                      <strong>{{ formatNumber(detail.session_stats.cached_tokens) }}</strong>
                    </div>
                    <div>
                      <span>{{ tr('agent.config.audit.reasoningTokens', '推理 Token') }}</span>
                      <strong>{{ formatNumber(detail.session_stats.reasoning_tokens) }}</strong>
                    </div>
                    <div>
                      <span>{{ tr('agent.config.audit.columnDuration', '耗时 / 速率') }}</span>
                      <strong>{{ formatDurationMs(detail.session_stats.duration_ms) }}</strong>
                    </div>
                    <div>
                      <span>{{ tr('agent.config.audit.columnCost', '费用') }}</span>
                      <strong>{{ formatCostUsd(detail.session_stats.cost, true) }}</strong>
                    </div>
                    <div>
                      <span>{{ tr('agent.config.audit.compressedStored', '实占存储') }}</span>
                      <strong>{{ formatBytes(detail.session_stats.stored_bytes) }}</strong>
                    </div>
                  </div>
                </section>
              </div>
            </template>

            <template v-else>
              <div class="llm-events__layout">
                <section class="llm-events__section">
                  <h4 class="llm-events__heading">{{ tr('agent.config.audit.linkedEvents', '关联工具调用与审批') }}</h4>
                  <div v-if="!detail.events.length" class="llm-events__empty">
                    {{ tr('agent.config.audit.noEvents', '本轮请求无关联工具调用记录') }}
                  </div>
                  <div v-else class="llm-events__list">
                    <article v-for="evt in detail.events" :key="evt.id" class="llm-event-card">
                      <div class="llm-event-card__header">
                        <strong>{{ evt.tool_name }}</strong>
                        <v-chip size="x-small" :color="riskColor(evt.risk_level)" variant="tonal">
                          {{ evt.risk_level || tr('agent.config.audit.noRisk', '无风险') }}
                        </v-chip>
                        <v-chip size="x-small" variant="outlined">
                          {{ evt.status }}
                        </v-chip>
                        <span v-if="evt.source_plugin_id" class="llm-event-card__plugin">
                          {{ evt.source_plugin_id }}
                        </span>
                        <span class="llm-event-card__time">{{ formatDateTime(evt.created_at) }}</span>
                      </div>

                      <div v-if="evt.approval" class="llm-event-card__approval">
                        <v-icon size="14" color="warning">mdi-shield-check-outline</v-icon>
                        <span>
                          {{ tr('agent.config.audit.approvalStatus', '审批状态') }}:
                          <strong>{{ evt.approval.status }}</strong>
                        </span>
                        <v-chip v-if="evt.approval.otp_verified" size="x-small" color="success" variant="tonal">
                          {{ tr('agent.config.audit.otpVerified', '已二次验证') }}
                        </v-chip>
                        <span v-if="evt.approval.reason" class="text-caption">
                          · {{ evt.approval.reason }}
                        </span>
                      </div>

                      <div v-if="evt.error_message" class="llm-event-card__error">
                        {{ evt.error_message }}
                      </div>

                      <pre v-if="evt.args_redacted && Object.keys(evt.args_redacted as Record<string, unknown>).length" class="llm-event-card__args">{{ JSON.stringify(evt.args_redacted, null, 2) }}</pre>
                    </article>
                  </div>
                </section>

                <section class="llm-events__section">
                  <h4 class="llm-events__heading">{{ tr('agent.config.audit.technicalMeta', '请求与存储元数据') }}</h4>
                  <dl class="llm-meta-grid">
                    <div>
                      <dt>Request ID</dt>
                      <dd>{{ detail.audit.request_id || '-' }}</dd>
                    </div>
                    <div>
                      <dt>Activity / Run</dt>
                      <dd>#{{ activity.id }} / run {{ activity.run_id || '-' }}</dd>
                    </div>
                    <div>
                      <dt>Provider / Connector</dt>
                      <dd>{{ activity.provider_key || '-' }} / {{ activity.connector_id || '-' }}</dd>
                    </div>
                    <div>
                      <dt>{{ tr('agent.config.audit.timingWindow', '时间窗口') }}</dt>
                      <dd>{{ formatDateTime(activity.request_started_at) }} → {{ formatDateTime(activity.request_finished_at) }}</dd>
                    </div>
                    <div>
                      <dt>{{ tr('agent.config.audit.retentionExpires', '正文保留至') }}</dt>
                      <dd>{{ detail.audit.retention_expires_at ? formatDateTime(detail.audit.retention_expires_at) : '-' }}</dd>
                    </div>
                    <div>
                      <dt>Raw / Stored / Shared</dt>
                      <dd>
                        {{ formatBytes(detail.audit.request_bytes + detail.audit.response_bytes) }} /
                        {{ formatBytes(detail.audit.stored_bytes) }} /
                        {{ formatBytes(detail.audit.shared_bytes) }}
                      </dd>
                    </div>
                    <div>
                      <dt>Request SHA256</dt>
                      <dd class="is-mono">{{ detail.audit.request_hash || '-' }}</dd>
                    </div>
                    <div>
                      <dt>Response SHA256</dt>
                      <dd class="is-mono">{{ detail.audit.response_hash || '-' }}</dd>
                    </div>
                  </dl>
                </section>
              </div>
            </template>
          </div>
        </template>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SnapshotLogViewer from '@/components/common/logViewer/SnapshotLogViewer.vue'
import type { HistoryStatus } from '@/components/common/logViewer/types'
import type { AgentAuditBodyStatus, AgentAuditConversationDetail } from '../services/agentConfigApi'
import {
  computePhaseShare,
  copyToClipboard,
  formatAuditPayload,
  formatBytes,
  formatCostUsd,
  formatDurationMs,
  formatNumber,
} from '../utils/llmAudit'
import LlmAuditTranscript from './LlmAuditTranscript.vue'

const props = defineProps<{
  modelValue: boolean
  detail: AgentAuditConversationDetail | null
  resourceScope: string
  loading: boolean
  error: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

const { t } = useI18n()

function tr(key: string, fallback: string) {
  const translated = t(key)
  const val = typeof translated === 'string' ? translated : String(translated ?? '')
  return val && val !== key ? val : fallback
}

const activeTab = ref<'transcript' | 'payload' | 'performance' | 'events'>('transcript')
const payloadSideMode = ref<'split' | 'request' | 'response'>('split')
const prettyPayload = ref(true)
const copiedKey = ref('')

const activity = computed(() => props.detail?.activity ?? null)
const metrics = computed(() => (activity.value ? computePhaseShare(activity.value) : null))
const requestIdentifier = computed(() => props.detail?.audit?.request_id || (activity.value ? `#${activity.value.id}` : ''))

const bodyResourceKey = computed(() => JSON.stringify([props.resourceScope, activity.value?.id]))
const authorizedRequestBody = computed(() => props.modelValue && !props.loading && !props.error && props.detail?.request_body_status === 'ok' ? props.detail.request_body : [])
const authorizedResponseBody = computed(() => props.modelValue && !props.loading && !props.error && props.detail?.response_body_status === 'ok' ? props.detail.response_body : [])

const hasAnyBody = computed(() => authorizedRequestBody.value.length > 0 || authorizedResponseBody.value.length > 0)
const hasBothSides = computed(() => authorizedRequestBody.value.length > 0 && authorizedResponseBody.value.length > 0)

const requestHistory = computed<HistoryStatus>(() =>
  props.detail?.audit.complete && authorizedRequestBody.value.length === props.detail.audit.request_blocks.length ? 'full' : 'incomplete',
)
const responseHistory = computed<HistoryStatus>(() =>
  props.detail?.audit.complete && authorizedResponseBody.value.length === props.detail.audit.response_blocks.length ? 'full' : 'incomplete',
)

const missingBodyHint = computed(() => {
  if (!props.detail) return ''
  if (
    props.detail.request_body_status === 'missing_or_expired' ||
    props.detail.response_body_status === 'missing_or_expired'
  ) {
    return tr('agent.config.audit.noPayloadExpiredHint', '报文正文已过期或不可用')
  }
  return tr('agent.config.audit.noPayloadPlaceholderHint', '仅记录用量、耗时与状态元数据')
})

const missingSideSummary = computed(() => {
  if (!props.detail) return ''
  if (!authorizedRequestBody.value.length) {
    return `${tr('agent.config.audit.requestPayload', '请求报文')}: ${sideEmptyHint(props.detail.request_body_status)}`
  }
  return `${tr('agent.config.audit.responsePayload', '响应报文')}: ${sideEmptyHint(props.detail.response_body_status)}`
})

const requestPayloadText = computed(() => formatAuditPayload(authorizedRequestBody.value, prettyPayload.value))
const responsePayloadText = computed(() => formatAuditPayload(authorizedResponseBody.value, prettyPayload.value))

watch(
  bodyResourceKey,
  () => {
    activeTab.value = 'transcript'
  },
)

function sideEmptyHint(status: AgentAuditBodyStatus): string {
  if (status === 'missing_or_expired') {
    return tr('agent.config.audit.noPayloadExpiredHint', '报文正文已过期或不可用')
  }
  return tr('agent.config.audit.noPayloadPlaceholderHint', '仅记录用量、耗时与状态元数据')
}

function formatDateTime(iso?: string): string {
  if (!iso) return '-'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString()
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

async function copyString(key: string, text: string) {
  const ok = await copyToClipboard(text)
  if (ok) {
    copiedKey.value = key
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = ''
    }, 1500)
  }
}
</script>

<style scoped>
.llm-detail-dialog__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}

.llm-detail-dialog__title-block {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.llm-detail-dialog__title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.llm-detail-dialog__title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
}

.llm-detail-dialog__subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.65);
}

.llm-detail-dialog__id-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 5px;
  background: rgba(var(--v-theme-surface-variant), 0.2);
  font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: inherit;
  cursor: pointer;
}

.llm-detail-dialog__body {
  padding: 16px 18px 20px;
}

.llm-detail-dialog__state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 48px 0;
  color: rgba(var(--v-theme-on-surface), 0.65);
}

.llm-detail-metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

@media (max-width: 900px) {
  .llm-detail-metrics-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.llm-metric-tile {
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.14);
}

.llm-metric-tile__label {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  margin-bottom: 4px;
}

.llm-metric-tile__value {
  font-size: 18px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}

.llm-metric-tile__sub {
  margin-top: 4px;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-variant-numeric: tabular-nums;
}

.llm-detail-dialog__tabs {
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  margin-bottom: 16px;
}

.llm-payload__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.llm-payload__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.llm-payload__grid.is-single {
  grid-template-columns: minmax(0, 1fr);
}

@media (max-width: 900px) {
  .llm-payload__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.llm-payload__pane {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.llm-payload__pane-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: rgba(var(--v-theme-surface-variant), 0.22);
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  font-size: 12px;
}

.llm-payload__pane-header strong {
  font-size: 13px;
  font-weight: 600;
}

.llm-payload__meta {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-variant-numeric: tabular-nums;
}

.llm-payload__spacer {
  flex: 1;
}

.llm-payload__viewer {
  height: 50dvh;
  min-width: 0;
}

.llm-payload__empty {
  padding: 24px 14px;
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.58);
}

.llm-perf__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

@media (max-width: 900px) {
  .llm-perf__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.llm-perf__section {
  padding: 14px 16px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.12);
}

.llm-perf__section.is-wide {
  grid-column: 1 / -1;
}

.llm-perf__section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.llm-perf__section-header h4 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.llm-perf__section-header span {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.65);
  font-variant-numeric: tabular-nums;
}

.llm-share-bar {
  display: flex;
  height: 12px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(var(--v-theme-surface-variant), 0.3);
  margin-bottom: 12px;
}

.llm-share-bar__seg {
  height: 100%;
  transform-origin: left center;
  transition: transform var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.llm-share-bar__seg.is-ttft,
.llm-share-dot.is-ttft {
  background: #3b82f6;
}

.llm-share-bar__seg.is-decode,
.llm-share-dot.is-decode {
  background: #10b981;
}

.llm-share-dot.is-speed {
  background: #8b5cf6;
}

.llm-share-bar__seg.is-uncached,
.llm-share-dot.is-uncached {
  background: #6366f1;
}

.llm-share-bar__seg.is-cached,
.llm-share-dot.is-cached {
  background: #06b6d4;
}

.llm-share-bar__seg.is-output,
.llm-share-dot.is-output {
  background: #10b981;
}

.llm-share-legend {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.llm-share-legend__item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.llm-share-legend__item strong {
  margin-inline-start: auto;
  font-variant-numeric: tabular-nums;
}

.llm-share-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.llm-perf__session-stats {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 900px) {
  .llm-perf__session-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.llm-perf__session-stats > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.llm-perf__session-stats span {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.llm-perf__session-stats strong {
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.llm-events__layout {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 16px;
}

@media (max-width: 900px) {
  .llm-events__layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

.llm-events__heading {
  margin: 0 0 10px;
  font-size: 13px;
  font-weight: 600;
}

.llm-events__empty {
  padding: 20px;
  text-align: center;
  border: 1px dashed rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
}

.llm-events__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.llm-event-card {
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.12);
}

.llm-event-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.llm-event-card__plugin {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.58);
}

.llm-event-card__time {
  margin-inline-start: auto;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.58);
}

.llm-event-card__approval {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 12px;
}

.llm-event-card__error {
  margin-top: 6px;
  font-size: 12px;
  color: rgb(var(--v-theme-error));
}

.llm-event-card__args {
  margin: 8px 0 0;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  font: 11px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow-x: auto;
}

.llm-meta-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  margin: 0;
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.12);
}

.llm-meta-grid > div {
  display: grid;
  grid-template-columns: 130px minmax(0, 1fr);
  gap: 8px;
  font-size: 12px;
}

.llm-meta-grid dt {
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.llm-meta-grid dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.llm-meta-grid dd.is-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
}
</style>
