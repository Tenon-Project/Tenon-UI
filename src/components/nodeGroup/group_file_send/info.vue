<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import NodeGroupSendFileTaskInfoFileList from '@/components/nodeGroup/group_file_send/info/file_list.vue'
import { i18n } from '@/i18n'
import { getApiErrorMessage } from '@/scripts/utils/apiError'
import clusterFileSend from '@/shared/api/cluster_file_send'
import { displayBrowserDateTime, type DateTimeValue } from '@/shared/time/datetime'

defineOptions({ name: 'node_group_send_file_task_info' })

const props = defineProps<{
  task_uuid: string
  flag: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

interface FileSendGroup {
  id: number | string | null
  name: string | null
}

interface FileSendCreator {
  id: number | string | null
  user_name: string | null
}

interface FileSendFile {
  file_name: string
  hash: string
}

interface LegacyNodeProgress {
  status: string
  success_files: string[]
  failure_files: string[]
}

interface NodeProgress {
  node_uuid: string
  node_name: string
  status: string
  downloaded_files: number
  total_files: number
  error_message: string
  updated_at?: DateTimeValue
}

type DetailTab = 'progress' | 'file_list'

const group = ref<FileSendGroup>({ id: null, name: null })
const fileList = ref<FileSendFile[]>([])
const ctime = ref<DateTimeValue>(null)
const creator = ref<FileSendCreator>({ id: null, user_name: null })
const legacyProgress = ref<Record<string, LegacyNodeProgress>>({})
const nodeProgress = ref<NodeProgress[]>([])
const activeTab = ref<DetailTab>('progress')
const loading = ref(false)
const loadError = ref('')
const streamError = ref(false)
const retrying = ref(false)
const retryError = ref('')

let detailGeneration = 0
let streamGeneration = 0
let progressStreamController: AbortController | null = null

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value)
}

function isAbortError(error: unknown): boolean {
  return isRecord(error) && error.name === 'AbortError'
}

function optionalId(value: unknown): number | string | null {
  return typeof value === 'number' || typeof value === 'string' ? value : null
}

function nonNegativeNumber(value: unknown): number {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? Math.max(0, numeric) : 0
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : []
}

function normalizeFileList(value: unknown): FileSendFile[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return []
    const fileName = text(entry.file_name).trim()
    const hash = text(entry.hash).trim()
    if (!fileName && !hash) return []
    return [{ file_name: fileName || '-', hash: hash || '-' }]
  })
}

function normalizeNodeProgress(value: unknown): NodeProgress[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return []
    const nodeUuid = text(entry.node_uuid).trim()
    if (!nodeUuid) return []
    return [{
      node_uuid: nodeUuid,
      node_name: text(entry.node_name).trim() || nodeUuid,
      status: text(entry.status).trim() || 'pending',
      downloaded_files: nonNegativeNumber(entry.downloaded_files),
      total_files: nonNegativeNumber(entry.total_files),
      error_message: text(entry.error_message),
      updated_at: entry.updated_at as DateTimeValue,
    }]
  })
}

function normalizeLegacyProgress(value: unknown): Record<string, LegacyNodeProgress> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(Object.entries(value).flatMap(([nodeName, entry]) => {
    if (!isRecord(entry)) return []
    return [[nodeName, {
      status: text(entry.status).trim() || 'pending',
      success_files: stringList(entry.success_files),
      failure_files: stringList(entry.failure_files),
    }]]
  }))
}

function resetDetail(): void {
  group.value = { id: null, name: null }
  fileList.value = []
  ctime.value = null
  creator.value = { id: null, user_name: null }
  legacyProgress.value = {}
  nodeProgress.value = []
  activeTab.value = 'progress'
  loadError.value = ''
  streamError.value = false
  retryError.value = ''
}

function applyDetail(value: unknown): void {
  const data = isRecord(value) ? value : {}
  const groupData = isRecord(data.group) ? data.group : {}
  const creatorData = isRecord(data.creator) ? data.creator : {}
  group.value = {
    id: optionalId(groupData.id),
    name: text(groupData.name).trim() || null,
  }
  creator.value = {
    id: optionalId(creatorData.id),
    user_name: text(creatorData.user_name).trim() || null,
  }
  fileList.value = normalizeFileList(data.file_list)
  ctime.value = (data.ctime ?? data.created_at ?? null) as DateTimeValue
  legacyProgress.value = normalizeLegacyProgress(data.progress)
  nodeProgress.value = normalizeNodeProgress(data.node_progress)
}

async function loadTaskDetail(taskUuid: string, generation: number): Promise<void> {
  try {
    const response = await clusterFileSend.get_file_send_task_info(taskUuid)
    if (generation !== detailGeneration || taskUuid !== props.task_uuid) return
    applyDetail(response?.data)
  } catch (error) {
    if (generation !== detailGeneration) return
    loadError.value = getApiErrorMessage(
      error,
      String(i18n.global.t('common.feedback.operationFailed')),
    )
  } finally {
    if (generation === detailGeneration) loading.value = false
  }
}

function stopProgressStream(): void {
  streamGeneration += 1
  progressStreamController?.abort()
  progressStreamController = null
}

function handleProgressEvent(raw: string, generation = streamGeneration): void {
  if (generation !== streamGeneration) return
  const lines = raw.split(/\r?\n/)
  const event = lines
    .find((line) => line.startsWith('event:'))
    ?.replace(/^event:\s*/, '')
    .trim()
  const data = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.replace(/^data:\s?/, ''))
    .join('\n')

  if (event === 'progress' && data) {
    try {
      const nextProgress = normalizeNodeProgress(JSON.parse(data) as unknown)
      if (nextProgress.length > 0 || data.trim() === '[]') nodeProgress.value = nextProgress
    } catch {
      // Ignore one malformed event; a later valid snapshot can still recover the stream.
    }
  }

  if (event === 'done') {
    stopProgressStream()
    const generation = ++detailGeneration
    loading.value = true
    void loadTaskDetail(props.task_uuid, generation)
  }
}

async function startProgressStream(taskUuid: string): Promise<void> {
  stopProgressStream()
  const generation = streamGeneration
  const controller = new AbortController()
  progressStreamController = controller
  streamError.value = false

  try {
    const response = await clusterFileSend.open_file_send_progress_stream(taskUuid, controller.signal)
    if (generation !== streamGeneration) return
    if (!response.ok || !response.body) {
      streamError.value = true
      return
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    while (generation === streamGeneration) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split(/\r?\n\r?\n/)
      buffer = parts.pop() ?? ''
      for (const part of parts) handleProgressEvent(part, generation)
    }
    buffer += decoder.decode()
    if (buffer.trim() && generation === streamGeneration) handleProgressEvent(buffer, generation)
  } catch (error) {
    if (generation !== streamGeneration) return
    if (!isAbortError(error)) streamError.value = true
  } finally {
    if (generation === streamGeneration) progressStreamController = null
  }
}

async function synchronizeTask(): Promise<void> {
  const generation = ++detailGeneration
  stopProgressStream()
  resetDetail()
  if (!props.flag || !props.task_uuid.trim()) {
    loading.value = false
    return
  }

  const taskUuid = props.task_uuid.trim()
  loading.value = true
  void startProgressStream(taskUuid)
  await loadTaskDetail(taskUuid, generation)
}

function normalizeNodeStatus(status: unknown): string {
  switch (text(status).trim()) {
    case 'Activity': return 'activity'
    case 'Success': return 'success'
    case 'Failure': return 'failure'
    case 'Offline': return 'offline'
    default: return text(status).trim().toLowerCase() || 'pending'
  }
}

function nodeStatusColor(status: unknown): string {
  switch (normalizeNodeStatus(status)) {
    case 'success': return 'success'
    case 'failure':
    case 'offline':
    case 'rolled_back': return 'error'
    case 'activity':
    case 'downloading':
    case 'deploying': return 'primary'
    default: return 'grey'
  }
}

function nodeStatusText(status: unknown): string {
  const normalized = normalizeNodeStatus(status)
  const key = `cluster.fileSend.nodeStatus.${normalized}`
  return i18n.global.te(key) ? String(i18n.global.t(key)) : normalized
}

function nodeProgressPercent(row: NodeProgress): number {
  if (!row.total_files) return 0
  return Math.min(100, Math.max(0, Math.round((row.downloaded_files / row.total_files) * 100)))
}

const hasFailedNodes = computed(() => nodeProgress.value.some((row) => (
  ['failure', 'offline', 'rolled_back'].includes(normalizeNodeStatus(row.status))
)))

const legacyProgressEntries = computed(() => Object.entries(legacyProgress.value))

async function retryFailedNodes(): Promise<void> {
  const taskUuid = props.task_uuid.trim()
  if (!taskUuid || retrying.value) return
  retrying.value = true
  retryError.value = ''
  try {
    await clusterFileSend.retry_failed(taskUuid)
    await synchronizeTask()
  } catch (error) {
    retryError.value = getApiErrorMessage(
      error,
      String(i18n.global.t('common.feedback.operationFailed')),
    )
  } finally {
    retrying.value = false
  }
}

function close(): void {
  detailGeneration += 1
  stopProgressStream()
  emit('close')
}

function handleDialogModelValue(value: boolean): void {
  if (!value) close()
}

function formattedCreatedAt(): string {
  return displayBrowserDateTime(ctime.value, '-')
}

watch(
  () => [props.flag, props.task_uuid] as const,
  () => { void synchronizeTask() },
  { immediate: true },
)

onBeforeUnmount(() => {
  detailGeneration += 1
  stopProgressStream()
})

defineExpose({
  hasFailedNodes,
  nodeProgress,
  normalizeNodeStatus,
  nodeProgressPercent,
  handleProgressEvent,
  retryFailedNodes,
})
</script>

<template>
  <v-dialog
    :model-value="props.flag"
    width="calc(100vw - 1.5rem)"
    max-width="60rem"
    scrollable
    @update:model-value="handleDialogModelValue"
  >
    <v-card class="file-send-detail-card">
      <v-card-title class="detail-header">
        <div class="detail-header__title">
          <v-icon icon="mdi-file-arrow-up-down-outline" size="22" color="primary" />
          <span>{{ $t('cluster.fileSend.detailTitle') }}</span>
        </div>
        <v-btn
          icon="mdi-close"
          variant="text"
          size="small"
          :title="$t('common.actions.close')"
          :aria-label="$t('common.actions.close')"
          @click="close"
        />
      </v-card-title>

      <v-card-text class="detail-body">
        <v-alert
          v-if="loadError"
          class="detail-error"
          type="error"
          variant="tonal"
          density="comfortable"
          role="alert"
        >
          <div class="detail-error__content">
            <span>{{ loadError || $t('common.feedback.operationFailed') }}</span>
            <v-btn size="small" variant="text" color="error" @click="synchronizeTask">
              {{ $t('common.actions.retry') }}
            </v-btn>
          </div>
        </v-alert>

        <div
          v-else-if="loading"
          class="detail-loading"
          :aria-label="$t('common.feedback.loading')"
          aria-busy="true"
        >
          <v-skeleton-loader type="list-item-two-line, table-heading, table-row@4" />
        </div>

        <template v-else>
          <dl class="task-metadata">
            <div class="task-metadata__item task-metadata__item--wide">
              <dt>{{ $t('cluster.fileSend.fields.taskUuid') }}</dt>
              <dd><code :title="props.task_uuid">{{ props.task_uuid }}</code></dd>
            </div>
            <div class="task-metadata__item">
              <dt>{{ $t('cluster.task.fields.cluster') }}</dt>
              <dd :title="String(group.id ?? '')">{{ group.name || '-' }}</dd>
            </div>
            <div class="task-metadata__item">
              <dt>{{ $t('cluster.fileSend.fields.creator') }}</dt>
              <dd>{{ creator.user_name || '-' }}</dd>
            </div>
            <div class="task-metadata__item">
              <dt>{{ $t('cluster.fileSend.fields.createdAt') }}</dt>
              <dd class="tabular-numbers">{{ formattedCreatedAt() }}</dd>
            </div>
          </dl>

          <v-alert
            v-if="streamError"
            class="stream-warning"
            type="warning"
            variant="tonal"
            density="compact"
          >
            {{ $t('common.feedback.networkFailed') }}
          </v-alert>

          <v-tabs v-model="activeTab" class="detail-tabs" grow>
            <v-tab value="progress">{{ $t('cluster.fileSend.status.progress') }}</v-tab>
            <v-tab value="file_list">
              {{ $t('cluster.fileSend.fields.fileList') }}
              <v-chip class="ml-2" size="x-small" variant="tonal">{{ fileList.length }}</v-chip>
            </v-tab>
          </v-tabs>

          <v-window v-model="activeTab" class="detail-window">
            <v-window-item value="progress">
              <v-alert
                v-if="retryError"
                class="retry-error"
                type="error"
                variant="tonal"
                density="compact"
                role="alert"
              >
                {{ retryError || $t('common.feedback.operationFailed') }}
              </v-alert>

              <div v-if="nodeProgress.length > 0" class="progress-actions">
                <v-btn
                  v-if="hasFailedNodes"
                  color="primary"
                  variant="tonal"
                  size="small"
                  prepend-icon="mdi-refresh"
                  :loading="retrying"
                  :disabled="retrying"
                  @click="retryFailedNodes"
                >
                  {{ $t('cluster.fileSend.actions.retryFailed') }}
                </v-btn>
              </div>

              <v-table v-if="nodeProgress.length > 0" density="compact" class="node-progress-table" fixed-header hover>
                <thead>
                  <tr>
                    <th class="text-left">{{ $t('cluster.execution.fields.node') }}</th>
                    <th class="text-left">{{ $t('common.fields.status') }}</th>
                    <th class="text-left">{{ $t('cluster.fileSend.status.progress') }}</th>
                    <th class="text-left">{{ $t('common.fields.description') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in nodeProgress" :key="row.node_uuid" class="node-progress-row">
                    <td :data-label="$t('cluster.execution.fields.node')">
                      <div class="node-name">{{ row.node_name }}</div>
                      <code :title="row.node_uuid">{{ row.node_uuid }}</code>
                    </td>
                    <td :data-label="$t('common.fields.status')">
                      <v-chip size="small" :color="nodeStatusColor(row.status)" variant="tonal">
                        {{ nodeStatusText(row.status) }}
                      </v-chip>
                    </td>
                    <td class="node-progress" :data-label="$t('cluster.fileSend.status.progress')">
                      <div class="node-progress__text">
                        {{ row.downloaded_files }} / {{ row.total_files }}
                      </div>
                      <v-progress-linear
                        :model-value="nodeProgressPercent(row)"
                        height="6"
                        rounded
                        color="primary"
                      />
                    </td>
                    <td class="node-error" :data-label="$t('common.fields.description')">
                      <div class="node-error__content" :title="row.error_message || undefined">
                        {{ row.error_message || $t('common.fields.none') }}
                      </div>
                    </td>
                  </tr>
                </tbody>
              </v-table>

              <v-expansion-panels
                v-else-if="legacyProgressEntries.length > 0"
                variant="accordion"
                class="legacy-progress"
              >
                <v-expansion-panel v-for="[nodeName, value] in legacyProgressEntries" :key="nodeName">
                  <v-expansion-panel-title>
                    <span class="legacy-progress__node">{{ nodeName }}</span>
                    <v-chip class="ml-auto mr-2" size="x-small" :color="nodeStatusColor(value.status)" variant="tonal">
                      {{ nodeStatusText(value.status) }}
                    </v-chip>
                  </v-expansion-panel-title>
                  <v-expansion-panel-text>
                    <div class="legacy-progress__section">
                      <strong>{{ $t('cluster.fileSend.status.successFiles') }}</strong>
                      <div v-if="value.success_files.length > 0" class="legacy-progress__chips">
                        <v-chip v-for="fileName in value.success_files" :key="fileName" size="small" :title="fileName">{{ fileName }}</v-chip>
                      </div>
                      <span v-else>{{ $t('common.fields.none') }}</span>
                    </div>
                    <div v-if="value.failure_files.length > 0" class="legacy-progress__section">
                      <strong>{{ $t('cluster.fileSend.status.failureFiles') }}</strong>
                      <div class="legacy-progress__chips">
                        <v-chip v-for="fileName in value.failure_files" :key="fileName" size="small" color="error" variant="tonal" :title="fileName">
                          {{ fileName }}
                        </v-chip>
                      </div>
                    </div>
                  </v-expansion-panel-text>
                </v-expansion-panel>
              </v-expansion-panels>

              <v-empty-state
                v-else
                icon="mdi-progress-question"
                :title="$t('common.feedback.noData')"
                :text="$t('common.feedback.noRelatedData')"
              />
            </v-window-item>

            <v-window-item value="file_list">
              <NodeGroupSendFileTaskInfoFileList :file-list="fileList" />
            </v-window-item>
          </v-window>
        </template>
      </v-card-text>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.file-send-detail-card {
  max-height: calc(100dvh - 2rem);
  overflow: hidden;
}

.detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 48px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}

.detail-header__title {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 8px;
  font-size: 15.5px;
  font-weight: 650;
}

.detail-header__title span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-body {
  overflow-y: auto;
}

.detail-error,
.retry-error,
.node-error {
  overflow-wrap: anywhere;
}

.detail-error__content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.detail-error__content span {
  max-height: 8rem;
  overflow-y: auto;
  overflow-wrap: anywhere;
}

.detail-loading {
  min-height: 20rem;
}

.task-metadata {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0 0 1rem;
}

.task-metadata__item {
  min-width: 0;
  padding: 0.75rem;
  border-radius: 0.5rem;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.task-metadata__item--wide {
  grid-column: span 3;
}

.task-metadata dt {
  margin-bottom: 0.25rem;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 0.75rem;
  font-weight: 600;
}

.task-metadata dd {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 0.875rem;
  font-weight: 600;
}

.task-metadata code,
.node-progress-table code {
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 0.6875rem;
  white-space: normal;
}

.tabular-numbers,
.node-progress__text {
  font-variant-numeric: tabular-nums;
}

.stream-warning,
.retry-error {
  margin-bottom: 0.75rem;
}

.detail-tabs {
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.detail-window {
  padding-top: 0.75rem;
}

.progress-actions {
  display: flex;
  justify-content: flex-end;
  min-height: 2.5rem;
  margin-bottom: 0.5rem;
}

.node-progress-table,
.node-progress-table :deep(.v-table__wrapper) {
  max-height: min(52dvh, 30rem);
}

.node-name {
  max-width: 14rem;
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-progress {
  min-width: 10rem;
}

.node-progress__text {
  margin-bottom: 0.375rem;
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 0.75rem;
  font-weight: 700;
}

.node-error {
  max-width: 22rem;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 0.75rem;
  white-space: normal;
}

.node-error__content {
  max-height: 7.5rem;
  overflow-y: auto;
  overflow-wrap: anywhere;
}

.legacy-progress {
  max-height: min(52dvh, 30rem);
  overflow-y: auto;
}

.legacy-progress__node {
  min-width: 0;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.legacy-progress__section + .legacy-progress__section {
  margin-top: 0.75rem;
}

.legacy-progress__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  margin-top: 0.375rem;
}

.legacy-progress__chips :deep(.v-chip) {
  max-width: 100%;
}

@media (max-width: 600px) {
  .file-send-detail-card {
    max-height: calc(100dvh - 1rem);
  }

  .detail-header {
    min-height: 3rem;
    padding: 0.5rem 0.75rem;
  }

  .detail-header__title {
    font-size: 1rem;
  }

  .detail-body {
    padding: 0.75rem;
  }

  .detail-error__content {
    align-items: stretch;
    flex-direction: column;
  }

  .task-metadata {
    grid-template-columns: 1fr;
    gap: 0.5rem;
  }

  .task-metadata__item--wide {
    grid-column: auto;
  }

  .detail-tabs :deep(.v-tab) {
    min-width: 0;
    padding-inline: 0.5rem;
    font-size: 0.75rem;
  }

  .node-progress-table,
  .node-progress-table :deep(.v-table__wrapper) {
    max-height: min(55dvh, 32rem);
    overflow-y: auto;
  }

  .node-progress-table :deep(table),
  .node-progress-table :deep(tbody) {
    display: block;
    width: 100%;
  }

  .node-progress-table :deep(thead) {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    border: 0;
    white-space: nowrap;
  }

  .node-progress-table :deep(tbody) {
    display: grid;
    gap: 0.75rem;
    padding: 0.25rem;
  }

  .node-progress-table :deep(.node-progress-row) {
    display: grid;
    gap: 0;
    padding: 0.75rem;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 0.5rem;
  }

  .node-progress-table :deep(.node-progress-row > td) {
    display: grid;
    grid-template-columns: minmax(5.75rem, 34%) minmax(0, 1fr);
    align-items: start;
    min-width: 0;
    max-width: none;
    padding: 0.5rem 0;
    border: 0;
    overflow-wrap: anywhere;
  }

  .node-progress-table :deep(.node-progress-row > td::before) {
    padding-right: 0.5rem;
    color: rgba(var(--v-theme-on-surface), 0.62);
    content: attr(data-label);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .node-progress-table :deep(.node-name) {
    max-width: none;
  }

  .progress-actions :deep(.v-btn) {
    width: 100%;
    min-height: 2.75rem;
  }
}
</style>
