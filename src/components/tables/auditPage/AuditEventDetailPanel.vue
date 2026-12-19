<script setup lang="ts">
/**
 * 审计事件详情侧拉面板。
 *
 * 五个信息分区：概览（本地化文案 + 代理链）、变更差异、trace 时间线、
 * 多资源关联、原始载荷（按字段权限遮罩）。legacy 记录额外显示历史原文。
 */
import { computed, getCurrentInstance, ref, watch } from 'vue'
import {
  getAuditEvent,
  getAuditOperation,
  getAuditTrace,
  type AuditEventDetail,
  type AuditEventListItem,
} from '@/shared/api/audit/events'
import { unwrapApiResponse } from '@/shared/api/response'
import { displayBrowserDateTime } from '@/shared/time/datetime'

const props = defineProps<{
  modelValue: boolean
  item: AuditEventListItem | null
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
}>()

const instance = getCurrentInstance()
const t = (key: string, params?: Record<string, unknown>) => {
  const translate = instance?.proxy?.$t
  if (typeof translate !== 'function') return key
  return params ? translate(key, params) : translate(key)
}

const opened = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const detail = ref<AuditEventDetail | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const activeTab = ref('overview')

const traceEvents = ref<AuditEventListItem[]>([])
const traceLoading = ref(false)
const operationEvents = ref<AuditEventListItem[]>([])
const operationLoading = ref(false)

const rawPayload = computed(() => {
  if (!detail.value?.payload || !Object.keys(detail.value.payload).length) return ''
  return JSON.stringify(detail.value.payload, null, 2)
})

const changesText = computed(() => {
  const changes = detail.value?.changes
  if (!changes) return ''
  return JSON.stringify(changes, null, 2)
})

const chainEntries = computed(() => {
  if (!detail.value) return []
  if (detail.value.actorChain?.length) return detail.value.actorChain
  return [detail.value.initiator, detail.value.actor, detail.value.source].filter(
    (entry): entry is NonNullable<typeof entry> => Boolean(entry),
  )
})

async function loadDetail() {
  if (!props.item?.eventId) return
  loading.value = true
  errorMessage.value = ''
  detail.value = null
  try {
    const response = await getAuditEvent(props.item.eventId)
    const data = unwrapApiResponse<AuditEventDetail>(response)
    if (data.eventId !== props.item?.eventId) return
    detail.value = { ...data, actionLabel: props.item.actionLabel || data.actionLabel, moduleLabel: props.item.moduleLabel || data.moduleLabel }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    loading.value = false
  }
}

async function loadTrace() {
  const traceId = detail.value?.trace?.traceId
  if (!traceId) {
    traceEvents.value = []
    return
  }
  traceLoading.value = true
  try {
    const response = await getAuditTrace(traceId)
    const data = unwrapApiResponse<{ traceId: string; events: AuditEventListItem[] }>(response)
    traceEvents.value = data.events || []
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    traceLoading.value = false
  }
}

async function loadOperation() {
  const operationId = detail.value?.trace?.operationId
  if (!operationId) {
    operationEvents.value = []
    return
  }
  operationLoading.value = true
  try {
    const response = await getAuditOperation(operationId)
    const data = unwrapApiResponse<{ operationId: string; events: AuditEventListItem[] }>(response)
    operationEvents.value = data.events || []
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    operationLoading.value = false
  }
}

function formatTime(value?: string): string {
  if (!value) return '-'
  return displayBrowserDateTime(value, value) || value
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

watch(
  () => [props.modelValue, props.item?.eventId],
  ([visible]) => {
    if (visible) {
      activeTab.value = 'overview'
      loadDetail()
    }
  },
  { immediate: true },
)

watch(activeTab, (tab) => {
  if (tab === 'trace' && !traceEvents.value.length) loadTrace()
  if (tab === 'operation' && !operationEvents.value.length) loadOperation()
})
</script>

<template>
  <v-navigation-drawer
    v-model="opened"
    location="right"
    temporary
    width="720"
    class="audit-detail"
  >
    <div class="audit-detail__header">
      <div class="audit-detail__title">
        <v-icon color="primary">mdi-shield-search</v-icon>
        <span>{{ t('audit.detail.title') }}</span>
      </div>
      <v-btn icon variant="text" size="small" @click="opened = false">
        <v-icon>mdi-close</v-icon>
      </v-btn>
    </div>

    <v-progress-linear v-if="loading" indeterminate color="primary" />

    <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact" class="ma-4">
      {{ errorMessage }}
    </v-alert>

    <template v-if="detail && !loading">
      <v-tabs v-model="activeTab" density="compact" color="primary" show-arrows>
        <v-tab value="overview">{{ t('audit.detail.basicInfo') }}</v-tab>
        <v-tab value="changes" :disabled="!changesText">{{ t('audit.detail.changes') }}</v-tab>
        <v-tab value="trace" :disabled="!detail.trace?.traceId">{{ t('audit.detail.trace') }}</v-tab>
        <v-tab value="resources" :disabled="!detail.resources?.length">
          {{ t('audit.detail.resources') }}
        </v-tab>
        <v-tab value="operation" :disabled="!detail.trace?.operationId">
          {{ t('audit.detail.operation') }}
        </v-tab>
        <v-tab value="payload" :disabled="!rawPayload">{{ t('audit.detail.payload') }}</v-tab>
      </v-tabs>

      <v-window v-model="activeTab" class="audit-detail__body">
        <v-window-item value="overview">
          <div class="audit-detail__section">
            <div class="audit-detail__message">{{ detail.message || detail.actionLabel }}</div>
            <v-chip
              v-if="detail.isLegacy"
              size="small"
              color="grey"
              variant="tonal"
              class="ml-2"
            >
              {{ t('audit.detail.legacy') }}
            </v-chip>
          </div>

          <v-list density="compact" class="audit-detail__list">
            <v-list-item>
              <v-list-item-title>{{ t('audit.fields.time') }}</v-list-item-title>
              <v-list-item-subtitle>{{ formatTime(detail.recordedAt) }}</v-list-item-subtitle>
            </v-list-item>
            <v-list-item>
              <v-list-item-title>{{ t('audit.fields.category') }}</v-list-item-title>
              <v-list-item-subtitle>{{ t(`audit.category.${detail.category}`) }}</v-list-item-subtitle>
            </v-list-item>
            <v-list-item>
              <v-list-item-title>{{ t('audit.fields.module') }}</v-list-item-title>
              <v-list-item-subtitle>{{ detail.moduleLabel || detail.moduleId }}</v-list-item-subtitle>
            </v-list-item>
            <v-list-item>
              <v-list-item-title>{{ t('audit.fields.action') }}</v-list-item-title>
              <v-list-item-subtitle>{{ detail.actionLabel || detail.actionId }}</v-list-item-subtitle>
            </v-list-item>
            <v-list-item>
              <v-list-item-title>{{ t('audit.fields.outcome') }}</v-list-item-title>
              <v-list-item-subtitle>
                <v-chip size="small" variant="tonal">{{ t(`audit.outcome.${detail.outcome}`) }}</v-chip>
                <span v-if="detail.phase" class="ml-2">{{ t(`audit.phase.${detail.phase}`) }}</span>
                <span v-if="detail.reasonCode" class="ml-2 text-medium-emphasis">
                  {{ detail.reasonCode }}
                </span>
              </v-list-item-subtitle>
            </v-list-item>
            <v-list-item v-if="detail.target?.id">
              <v-list-item-title>{{ t('audit.fields.target') }}</v-list-item-title>
              <v-list-item-subtitle>
                {{ detail.target.type }} / {{ detail.target.id }}
              </v-list-item-subtitle>
            </v-list-item>
            <v-list-item v-if="detail.legacyText">
              <v-list-item-title>{{ t('audit.detail.legacyText') }}</v-list-item-title>
              <v-list-item-subtitle class="audit-detail__pre">{{ detail.legacyText }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>

          <div class="audit-detail__section">
            <div class="audit-detail__section-title">{{ t('audit.detail.actorChain') }}</div>
            <div class="audit-detail__chain">
              <template v-for="(entry, index) in chainEntries" :key="`${entry.kind}-${entry.id}-${index}`">
                <div class="audit-detail__chain-node">
                  <v-icon size="18">mdi-account-circle-outline</v-icon>
                  <div>
                    <div class="audit-detail__chain-kind">{{ t(`audit.actorKind.${entry.kind}`, { kind: entry.kind }) }}</div>
                    <div class="audit-detail__chain-id">{{ entry.id || '-' }}</div>
                  </div>
                </div>
                <v-icon v-if="index < chainEntries.length - 1" size="16" class="audit-detail__chain-arrow">
                  mdi-arrow-right
                </v-icon>
              </template>
            </div>
          </div>
        </v-window-item>

        <v-window-item value="changes">
          <pre class="audit-detail__pre audit-detail__pre--block">{{ changesText }}</pre>
        </v-window-item>

        <v-window-item value="trace">
          <v-progress-linear v-if="traceLoading" indeterminate color="primary" />
          <v-list v-else density="compact">
            <v-list-item v-for="event in traceEvents" :key="event.eventId">
              <v-list-item-title>
                {{ formatTime(event.recordedAt) }} · {{ event.actionLabel || event.actionId }}
              </v-list-item-title>
              <v-list-item-subtitle>
                {{ event.message || '-' }}
                <span v-if="event.eventId === detail.eventId"> · {{ t('audit.detail.current') }}</span>
              </v-list-item-subtitle>
            </v-list-item>
            <v-list-item v-if="!traceEvents.length">
              <v-list-item-title>{{ t('audit.empty.noEvents') }}</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-window-item>

        <v-window-item value="resources">
          <v-list density="compact">
            <v-list-item v-for="link in detail.resources || []" :key="`${link.resourceType}-${link.resourceId}`">
              <v-list-item-title>{{ link.resourceType }} / {{ link.resourceId }}</v-list-item-title>
              <v-list-item-subtitle>
                {{ t(`audit.relation.${link.relation}`, { relation: link.relation }) }}
                <span v-if="link.snapshot?.name"> · {{ link.snapshot.name }}</span>
              </v-list-item-subtitle>
            </v-list-item>
          </v-list>
        </v-window-item>

        <v-window-item value="operation">
          <v-progress-linear v-if="operationLoading" indeterminate color="primary" />
          <v-timeline v-else density="compact" side="end">
            <v-timeline-item
              v-for="event in operationEvents"
              :key="event.eventId"
              :dot-color="event.outcome === 'success' ? 'success' : event.outcome === 'pending' ? 'info' : 'warning'"
              size="small"
            >
              <div class="audit-detail__timeline-title">
                {{ t(`audit.outcome.${event.outcome}`) }} · {{ event.actionLabel || event.actionId }}
              </div>
              <div class="text-caption text-medium-emphasis">{{ formatTime(event.recordedAt) }}</div>
              <div class="text-body-2">{{ event.message || '-' }}</div>
            </v-timeline-item>
          </v-timeline>
        </v-window-item>

        <v-window-item value="payload">
          <pre class="audit-detail__pre audit-detail__pre--block">{{ rawPayload }}</pre>
          <div v-if="detail.messageParams && Object.keys(detail.messageParams).length" class="mt-3">
            <div class="audit-detail__section-title">{{ t('audit.detail.messageParams') }}</div>
            <v-list density="compact">
              <v-list-item v-for="(value, key) in detail.messageParams" :key="key">
                <v-list-item-title>{{ key }}</v-list-item-title>
                <v-list-item-subtitle>{{ formatValue(value) }}</v-list-item-subtitle>
              </v-list-item>
            </v-list>
          </div>
        </v-window-item>
      </v-window>
    </template>
  </v-navigation-drawer>
</template>

<style scoped>
.audit-detail__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.audit-detail__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}

.audit-detail__body {
  padding: 12px 16px 32px;
}

.audit-detail__section {
  margin-bottom: 16px;
}

.audit-detail__section-title {
  font-size: 0.8125rem;
  font-weight: 600;
  text-transform: uppercase;
  opacity: 0.7;
  margin-bottom: 6px;
}

.audit-detail__message {
  font-size: 0.95rem;
  line-height: 1.6;
  word-break: break-word;
}

.audit-detail__chain {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.audit-detail__chain-node {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.08);
}

.audit-detail__chain-kind {
  font-size: 0.75rem;
  opacity: 0.7;
}

.audit-detail__chain-id {
  font-size: 0.8125rem;
  word-break: break-all;
}

.audit-detail__chain-arrow {
  opacity: 0.5;
}

.audit-detail__pre {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
  white-space: pre-wrap;
  word-break: break-word;
}

.audit-detail__pre--block {
  padding: 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.5);
  max-height: 60vh;
  overflow: auto;
}

.audit-detail__timeline-title {
  font-weight: 600;
}
</style>
