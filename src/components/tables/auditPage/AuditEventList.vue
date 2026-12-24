<script setup lang="ts">
/**
 * 统一审计事件列表。
 *
 * 走索引表游标分页（`nextCursor`），支持分类/模块/动作/严重级/结果/时间范围
 * 筛选与关键词搜索；行点击打开详情侧拉面板，并可从详情跳转 trace、
 * 资源时间线与 operation 视图。
 */
import { computed, getCurrentInstance, onMounted, ref, watch } from 'vue'
import {
  listAuditEvents,
  createAuditExport,
  getAuditExportTask,
  getAuditExportDownload,
  getAuditRegistry,
  type AuditEventListItem,
  type AuditEventQuery,
  type AuditExportTask,
} from '@/shared/api/audit/events'
import { unwrapApiResponse } from '@/shared/api/response'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import AuditEventDetailPanel from '@/components/tables/auditPage/AuditEventDetailPanel.vue'

const instance = getCurrentInstance()
/** 与项目其它审计组件一致：经组件实例取 $t，避免依赖全局 i18n 注入。 */
const t = (key: string): string => {
  const translate = instance?.proxy?.$t
  return typeof translate === 'function' ? translate(key) : key
}

interface CategoryOption {
  value: string
  label: string
}

interface RegistryActionOption {
  id: string
  auditModuleId: string
  moduleId: string
  labelKey?: string
  label?: string
}

interface RegistryModuleOption {
  id: string
  moduleId: string
  labelKey?: string
  label?: string
  category: string
}

interface RegistryView {
  categories: { id: string; labelKey?: string }[]
  modules: RegistryModuleOption[]
  actions: RegistryActionOption[]
}

const items = ref<AuditEventListItem[]>([])
const nextCursor = ref<string | null>(null)
const hasMore = ref(false)
const loading = ref(false)
const loadingMore = ref(false)
const errorMessage = ref('')
const registry = ref<RegistryView>({ categories: [], modules: [], actions: [] })

const detailVisible = ref(false)
const selectedEvent = ref<AuditEventListItem | null>(null)

const exportDialog = ref(false)
const exportFieldScope = ref<'authorized' | 'public'>('public')
const exporting = ref(false)
const exportTask = ref<AuditExportTask | null>(null)
const exportError = ref('')

const filters = ref({
  category: [] as string[],
  moduleId: [] as string[],
  actionId: [] as string[],
  severity: [] as string[],
  outcome: [] as string[],
  dateRange: null as { start?: string; end?: string } | null,
  search: '',
})

const SEVERITY_OPTIONS: CategoryOption[] = [
  { value: 'info', label: 'audit.severity.info' },
  { value: 'warning', label: 'audit.severity.warning' },
  { value: 'error', label: 'audit.severity.error' },
  { value: 'critical', label: 'audit.severity.critical' },
]

const OUTCOME_OPTIONS: CategoryOption[] = [
  { value: 'success', label: 'audit.outcome.success' },
  { value: 'failure', label: 'audit.outcome.failure' },
  { value: 'denied', label: 'audit.outcome.denied' },
  { value: 'cancelled', label: 'audit.outcome.cancelled' },
  { value: 'pending', label: 'audit.outcome.pending' },
  { value: 'unknown', label: 'audit.outcome.unknown' },
]

const categoryOptions = computed<CategoryOption[]>(() =>
  registry.value.categories.map((item) => ({
    value: item.id,
    label: item.labelKey ? t(item.labelKey) : item.id,
  })),
)

const moduleOptions = computed<CategoryOption[]>(() => {
  const selectedCategories = filters.value.category
  return registry.value.modules
    .filter((item) => !selectedCategories.length || selectedCategories.includes(item.category))
    .map((item) => ({
      value: item.id,
      label: item.labelKey ? t(item.labelKey) : item.label || item.id,
    }))
})

const actionOptions = computed<CategoryOption[]>(() => {
  const selectedModules = filters.value.moduleId
  return registry.value.actions
    .filter((item) => !selectedModules.length || selectedModules.includes(item.auditModuleId))
    .map((item) => ({
      value: item.id,
      label: item.labelKey ? t(item.labelKey) : item.label || item.id,
    }))
})

/** 搜索必须限定分类或模块（与后端校验一致，避免全表扫描）。 */
const searchBlocked = computed(
  () => !!(filters.value.search || '').trim() && !filters.value.category.length && !filters.value.moduleId.length,
)

function buildQuery(cursor?: string): AuditEventQuery {
  const query: AuditEventQuery = { pageSize: 20 }
  if (cursor) query.cursor = cursor
  if (filters.value.category.length) query.category = filters.value.category.join(',')
  if (filters.value.moduleId.length) query.moduleId = filters.value.moduleId.join(',')
  if (filters.value.actionId.length) query.actionId = filters.value.actionId.join(',')
  if (filters.value.severity.length) query.severity = filters.value.severity.join(',')
  if (filters.value.outcome.length) query.outcome = filters.value.outcome.join(',')
  if ((filters.value.search || '').trim()) query.search = (filters.value.search || '').trim()
  if (filters.value.dateRange?.start) query.start = filters.value.dateRange.start
  if (filters.value.dateRange?.end) query.end = filters.value.dateRange.end
  return query
}

let revision = 0
async function loadFirstPage() {
  const version = ++revision
  loadingMore.value = false
  loading.value = true
  errorMessage.value = ''
  items.value = []
  nextCursor.value = null
  hasMore.value = false
  try {
    const response = await listAuditEvents(buildQuery())
    const data = unwrapApiResponse<{
      list: AuditEventListItem[]
      nextCursor?: string | null
      hasMore: boolean
    }>(response)
    if (version !== revision) return
    items.value = data.list || []
    nextCursor.value = data.nextCursor || null
    hasMore.value = Boolean(data.hasMore)
  } catch (error) {
    if (version !== revision) return
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    if (version === revision) loading.value = false
  }
}

async function loadMore() {
  if (!nextCursor.value || loadingMore.value) return
  const version = revision
  loadingMore.value = true
  try {
    const response = await listAuditEvents(buildQuery(nextCursor.value))
    const data = unwrapApiResponse<{
      list: AuditEventListItem[]
      nextCursor?: string | null
      hasMore: boolean
    }>(response)
    if (version !== revision) return
    const merged = new Map(items.value.map((item) => [item.eventId, item]))
    ;(data.list || []).forEach((item) => merged.set(item.eventId, item))
    items.value = Array.from(merged.values())
    nextCursor.value = data.nextCursor || null
    hasMore.value = Boolean(data.hasMore)
  } catch (error) {
    if (version !== revision) return
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    if (version === revision) loadingMore.value = false
  }
}

async function loadRegistry() {
  try {
    const response = await getAuditRegistry()
    const data = unwrapApiResponse<RegistryView>(response)
    registry.value = {
      categories: data.categories || [],
      modules: data.modules || [],
      actions: data.actions || [],
    }
  } catch {
    // 注册表不可用时仍允许按 ID 筛选，不阻断列表查询。
    registry.value = { categories: [], modules: [], actions: [] }
  }
}

function labelFor(entries: RegistryModuleOption[] | RegistryActionOption[], id: string, fallback?: string) {
  const entry = entries.find(row => row.id === id)
  if (entry?.label) return entry.label
  if (entry?.labelKey && t(entry.labelKey) !== entry.labelKey) return t(entry.labelKey)
  return fallback || id || '—'
}

function openDetail(item: AuditEventListItem) {
  selectedEvent.value = {
    ...item,
    actionLabel: labelFor(registry.value.actions, item.actionId, item.actionLabel),
    moduleLabel: labelFor(registry.value.modules, item.moduleId, item.moduleLabel || t('audit.category.' + item.category)),
  }
  detailVisible.value = true
}

function formatTime(value?: string): string {
  if (!value) return '-'
  return displayBrowserDateTime(value, value) || value
}

function severityColor(severity: string): string {
  switch (severity) {
    case 'critical':
      return 'error'
    case 'error':
      return 'deep-orange'
    case 'warning':
      return 'amber'
    default:
      return 'blue-grey'
  }
}

function outcomeColor(outcome: string): string {
  switch (outcome) {
    case 'success':
      return 'success'
    case 'denied':
    case 'failure':
      return 'error'
    case 'cancelled':
      return 'grey'
    case 'pending':
      return 'info'
    default:
      return 'warning'
  }
}

function openExportDialog() {
  exportDialog.value = true
  exportTask.value = null
  exportError.value = ''
}

async function submitExport() {
  exporting.value = true
  exportError.value = ''
  exportTask.value = null
  try {
    const response = await createAuditExport({
      category: buildQuery().category,
      moduleId: buildQuery().moduleId,
      actionId: buildQuery().actionId,
      severity: buildQuery().severity,
      outcome: buildQuery().outcome,
      start: buildQuery().start,
      end: buildQuery().end,
      fieldScope: exportFieldScope.value,
    })
    const data = unwrapApiResponse<{ taskId: string; state: string }>(response)
    exportTask.value = { taskId: data.taskId, state: data.state as AuditExportTask['state'] }
    await pollExport(data.taskId)
  } catch (error) {
    exportError.value = error instanceof Error ? error.message : String(error)
  } finally {
    exporting.value = false
  }
}

async function pollExport(taskId: string) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const response = await getAuditExportTask(taskId)
    const data = unwrapApiResponse<AuditExportTask>(response)
    exportTask.value = data
    if (data.state === 'completed' || data.state === 'failed') return
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
}

async function downloadExport() {
  if (!exportTask.value) return
  const response = await getAuditExportDownload(exportTask.value.taskId)
  const data = unwrapApiResponse<{ url: string; expiresIn: number }>(response)
  window.open(data.url, '_blank', 'noopener')
}

watch(filters, () => {
  if (searchBlocked.value) {
    revision++
    loading.value = false
    loadingMore.value = false
    nextCursor.value = null
    hasMore.value = false
    items.value = []
    return
  }
  loadFirstPage()
}, { deep: true })

onMounted(async () => {
  await Promise.all([loadRegistry(), loadFirstPage()])
})
</script>

<template>
  <div class="audit-events">
    <div class="audit-events__filters">
      <v-select
        v-model="filters.category"
        :items="categoryOptions"
        item-title="label"
        :label="t('audit.filters.category')"
        multiple
        chips
        clearable
        density="compact"
        hide-details
        class="audit-events__filter"
      />
      <v-select
        v-model="filters.moduleId"
        :items="moduleOptions"
        item-title="label"
        :label="t('audit.filters.module')"
        multiple
        chips
        clearable
        density="compact"
        hide-details
        class="audit-events__filter"
      />
      <v-select
        v-model="filters.actionId"
        :items="actionOptions"
        item-title="label"
        :label="t('audit.fields.action')"
        multiple
        chips
        clearable
        density="compact"
        hide-details
        class="audit-events__filter"
      />
      <v-select
        v-model="filters.severity"
        :items="SEVERITY_OPTIONS.map((item) => ({ value: item.value, title: t(item.label) }))"
        :label="t('audit.filters.severity')"
        multiple
        chips
        clearable
        density="compact"
        hide-details
        class="audit-events__filter"
      />
      <v-select
        v-model="filters.outcome"
        :items="OUTCOME_OPTIONS.map((item) => ({ value: item.value, title: t(item.label) }))"
        :label="t('audit.filters.outcome')"
        multiple
        chips
        clearable
        density="compact"
        hide-details
        class="audit-events__filter"
      />
      <v-text-field
        v-model="filters.search"
        :label="t('audit.filters.search')"
        :hint="searchBlocked ? t('audit.filters.searchRequiresScope') : ''"
        :error="searchBlocked"
        :hide-details="!searchBlocked"
        persistent-hint
        density="compact"
        clearable
        class="audit-events__filter audit-events__filter--search"
      />
      <v-btn
        variant="tonal"
        :disabled="searchBlocked || loading"
        @click="openExportDialog"
      >
        <v-icon start>mdi-export-variant</v-icon>
        {{ t('audit.actions.export') }}
      </v-btn>
    </div>

    <v-alert v-if="errorMessage" type="error" variant="tonal" class="mb-3">
      {{ errorMessage }}
      <template #append>
        <v-btn size="small" variant="text" @click="loadFirstPage">
          {{ t('common.actions.retry') }}
        </v-btn>
      </template>
    </v-alert>

    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-3" />

    <div class="sm-list-table--page-frame">
    <v-table v-if="!loading && items.length" class="audit-events__table sm-page-table__body">
      <thead>
        <tr>
          <th>{{ t('audit.fields.time') }}</th>
          <th>{{ t('audit.fields.category') }}</th>
          <th>{{ t('audit.fields.module') }}</th>
          <th>{{ t('audit.fields.action') }}</th>
          <th>{{ t('audit.fields.content') }}</th>
          <th>{{ t('audit.fields.severity') }}</th>
          <th>{{ t('audit.fields.outcome') }}</th>
          <th>{{ t('audit.fields.actor') }}</th>
          <th>{{ t('audit.fields.target') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="item in items"
          :key="item.eventId"
          class="audit-events__row"
          @click="openDetail(item)"
        >
          <td class="audit-events__time">{{ formatTime(item.recordedAt) }}</td>
          <td>
            <v-chip size="small" variant="tonal">{{ t(`audit.category.${item.category}`) }}</v-chip>
          </td>
          <td>{{ labelFor(registry.modules, item.moduleId, item.moduleLabel || t('audit.category.' + item.category)) }}</td>
          <td>{{ labelFor(registry.actions, item.actionId, item.actionLabel) }}</td>
          <td class="audit-events__message">{{ item.message || '-' }}</td>
          <td>
            <v-chip size="small" :color="severityColor(item.severity)" variant="flat">
              {{ t(`audit.severity.${item.severity}`) }}
            </v-chip>
          </td>
          <td>
            <v-chip size="small" :color="outcomeColor(item.outcome)" variant="tonal">
              {{ t(`audit.outcome.${item.outcome}`) }}
            </v-chip>
          </td>
          <td class="audit-events__actor">{{ item.actorId || t('audit.actorKind.system') }}</td>
          <td class="audit-events__target">
            <span v-if="item.targetId">{{ item.targetType }} / {{ item.targetId }}</span>
            <span v-else>-</span>
          </td>
        </tr>
      </tbody>
    </v-table>

    <div v-if="!loading && !items.length && !errorMessage" class="audit-events__empty sm-page-table__body">
      <v-icon size="48" color="grey">mdi-shield-search-outline</v-icon>
      <p>{{ t('audit.empty.noEvents') }}</p>
    </div>

    <div v-if="hasMore" class="audit-events__more">
      <v-btn :loading="loadingMore" variant="text" @click="loadMore">
        {{ t('audit.actions.loadMore') }}
      </v-btn>
    </div>

    </div>

    <AuditEventDetailPanel v-model="detailVisible" :item="selectedEvent" />

    <v-dialog v-model="exportDialog" max-width="560">
      <v-card>
        <v-card-title>{{ t('audit.export.title') }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-3">{{ t('audit.export.scopeHint') }}</p>
          <v-radio-group v-model="exportFieldScope" density="compact">
            <v-radio value="public" :label="t('audit.export.scopePublic')" />
            <v-radio value="authorized" :label="t('audit.export.scopeAuthorized')" />
          </v-radio-group>
          <v-alert v-if="exportError" type="error" variant="tonal" density="compact">
            {{ exportError }}
          </v-alert>
          <v-alert v-if="exportTask" type="info" variant="tonal" density="compact">
            <div>{{ t('audit.export.taskState') }}: {{ t(`audit.export.state.${exportTask.state}`) }}</div>
            <div v-if="exportTask.rowCount !== null && exportTask.rowCount !== undefined">
              {{ t('audit.export.rowCount') }}: {{ exportTask.rowCount }}
            </div>
            <div v-if="exportTask.failureReason">{{ exportTask.failureReason }}</div>
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="exportDialog = false">{{ t('common.actions.close') }}</v-btn>
          <v-btn
            v-if="exportTask?.state === 'completed'"
            color="primary"
            variant="flat"
            @click="downloadExport"
          >
            {{ t('audit.actions.download') }}
          </v-btn>
          <v-btn
            v-else
            color="primary"
            variant="flat"
            :loading="exporting"
            @click="submitExport"
          >
            {{ t('audit.export.submit') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.audit-events__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin-bottom: 16px;
}

.audit-events__filter {
  flex: 1 1 180px;
  min-width: 160px;
  max-width: 260px;
}

.audit-events__filter--search {
  flex: 2 1 260px;
  max-width: none;
}

.audit-events__row {
  cursor: pointer;
}

.audit-events__row:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.audit-events__table :deep(th),
.audit-events__row > td {
  white-space: nowrap;
}
.audit-events__row > td:not(.audit-events__message) {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.audit-events__time,
.audit-events__actor,
.audit-events__target {
  white-space: nowrap;
}

.audit-events__message {
  max-width: clamp(180px, 18vw, 320px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.audit-events__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 0;
  color: rgb(var(--v-theme-on-surface));
  opacity: 0.7;
}

.audit-events__more {
  display: flex;
  justify-content: center;
  padding: 12px 0;
}
</style>
