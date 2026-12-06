<template>
  <aside class="conversation-sidebar">
    <div class="conversation-sidebar__top">
      <v-btn block class="conversation-sidebar__new" variant="text" prepend-icon="mdi-square-edit-outline" @click="$emit('create')">{{ t('agent.workspace.sidebar.newSession') }}</v-btn>
      <ConversationSearch v-model="query" />
    </div>

    <div class="conversation-sidebar__body">
      <ConversationContentResults
        v-if="contentSearchActive"
        :hits="contentHits"
        :loading="contentSearching"
        @select="handleContentHitSelect"
      />
      <ConversationGroup
        v-if="todaySessions.length"
        :title="t('agent.workspace.sidebar.today')"
        :sessions="todaySessions"
        :run-state-by-session="runStateBySession"
        :active-session-id="activeSessionId"
        @select="$emit('select', $event)"
        @delete="requestDelete"
        @update-title="$emit('update-title', $event)"
      />
      <ConversationGroup
        v-if="earlierSessions.length"
        :title="t('agent.workspace.sidebar.earlier')"
        :sessions="earlierSessions"
        :run-state-by-session="runStateBySession"
        :active-session-id="activeSessionId"
        @select="$emit('select', $event)"
        @delete="requestDelete"
        @update-title="$emit('update-title', $event)"
      />
      <p v-if="!filteredSessions.length" class="conversation-sidebar__empty">{{ t('agent.workspace.sidebar.empty') }}</p>
    </div>

    <v-dialog v-model="confirmDeleteOpen" max-width="480" z-index="3600">
      <v-card class="conversation-delete-dialog" data-test="conversation-delete-dialog">
        <v-card-title class="conversation-delete-dialog__title">{{ t('agent.workspace.sidebar.deleteTitle') }}</v-card-title>
        <v-card-text class="conversation-delete-dialog__body">
          <p>{{ t('agent.workspace.sidebar.deleteText') }}</p>
        </v-card-text>
        <v-card-actions class="conversation-delete-dialog__actions">
          <v-spacer />
          <v-btn class="conversation-delete-dialog__cancel" variant="text" data-test="conversation-delete-cancel" @click="closeDeleteDialog">
            {{ t('agent.workspace.sidebar.cancel') }}
          </v-btn>
          <v-btn class="conversation-delete-dialog__submit" color="error" variant="flat" data-test="conversation-delete-submit" @click="confirmDelete">
            {{ t('agent.workspace.sidebar.confirmDelete') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentSession, AgentSessionRunState } from '../../types/session.ts'
import ConversationSearch from './ConversationSearch.vue'
import ConversationContentResults from './ConversationContentResults.vue'
import ConversationGroup from './ConversationGroup.vue'
import type { AgentSearchHit } from '../../types/api.ts'

const props = withDefaults(defineProps<{
  sessions?: AgentSession[]
  runStateBySession?: Record<string, AgentSessionRunState>
  activeSessionId?: string | null
  /** 跨会话内容搜索函数；由宿主注入 api 客户端包装，缺省时只做本地标题过滤。 */
  searchApi?: ((query: string) => Promise<AgentSearchHit[]>) | null
}>(), {
  sessions: () => [],
  runStateBySession: () => ({}),
  activeSessionId: null,
  searchApi: null,
})

const emit = defineEmits<{
  create: []
  select: [sessionId: string]
  delete: [sessionId: string]
  'update-title': [payload: { sessionId: string; title: string }]
}>()

const { t } = useI18n()
const query = ref('')
const confirmDeleteOpen = ref(false)
const pendingDeleteId = ref('')

const filteredSessions = computed(() => {
  const needle = query.value.trim().toLowerCase()
  if (!needle) return props.sessions
  return props.sessions.filter((session) => `${session.title || ''} ${session.id}`.toLowerCase().includes(needle))
})

// —— 跨会话内容搜索：≥2 字符触发，防抖 400ms，结果有界 ——
const MIN_CONTENT_SEARCH_CHARS = 2
const CONTENT_SEARCH_DEBOUNCE_MS = 400

const contentHits = ref<AgentSearchHit[]>([])
const contentSearching = ref(false)
let contentSearchGeneration = 0
let contentSearchTimer: number | undefined

const contentSearchActive = computed(() => (
  Boolean(props.searchApi) && query.value.trim().length >= MIN_CONTENT_SEARCH_CHARS
))

watch(contentSearchActive, (active) => {
  if (!active) {
    contentHits.value = []
    contentSearching.value = false
    if (contentSearchTimer) window.clearTimeout(contentSearchTimer)
  }
})

watch(query, (value) => {
  if (!contentSearchActive.value) return
  const needle = value.trim()
  if (contentSearchTimer) window.clearTimeout(contentSearchTimer)
  contentSearchTimer = window.setTimeout(() => {
    void runContentSearch(needle)
  }, CONTENT_SEARCH_DEBOUNCE_MS)
})

/** 执行内容搜索；过期响应按代次丢弃。 */
async function runContentSearch(needle: string) {
  if (!props.searchApi || needle.length < MIN_CONTENT_SEARCH_CHARS) return
  const generation = ++contentSearchGeneration
  contentSearching.value = true
  try {
    const hits = await props.searchApi(needle)
    if (generation !== contentSearchGeneration) return
    contentHits.value = Array.isArray(hits) ? hits : []
  } catch (error) {
    if (generation !== contentSearchGeneration) return
    contentHits.value = []
  } finally {
    if (generation === contentSearchGeneration) contentSearching.value = false
  }
}

/** 点击内容命中：切换到该会话并清空搜索态。 */
function handleContentHitSelect(sessionId: string) {
  emit('select', sessionId)
  query.value = ''
  contentHits.value = []
}

const todaySessions = computed(() => filteredSessions.value.filter((session) => isToday(session.updated_at || session.created_at)))
const earlierSessions = computed(() => filteredSessions.value.filter((session) => !isToday(session.updated_at || session.created_at)))

function isToday(raw?: string) {
  if (!raw) return false
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return false
  const now = new Date()
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
}

function requestDelete(sessionId: string) {
  pendingDeleteId.value = sessionId
  confirmDeleteOpen.value = true
}

function closeDeleteDialog() {
  confirmDeleteOpen.value = false
  pendingDeleteId.value = ''
}

function confirmDelete() {
  if (pendingDeleteId.value) emit('delete', pendingDeleteId.value)
  closeDeleteDialog()
}
</script>

<style scoped>
.conversation-sidebar {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100%;
  min-width: 0;
  border-right: 1px solid var(--agent-border);
  background: var(--agent-sidebar-bg);
}

.conversation-sidebar__top {
  display: grid;
  gap: 10px;
  padding: 12px;
  border-bottom: 1px solid var(--agent-border);
}

.conversation-sidebar__new {
  justify-content: flex-start;
  border-radius: 8px;
  color: var(--agent-text);
  font-weight: 600;
}

.conversation-sidebar__body {
  min-height: 0;
  overflow: auto;
  padding: 6px;
}

.conversation-sidebar__empty {
  margin: 24px 8px;
  color: var(--agent-muted);
  font-size: 13px;
  text-align: center;
}

.conversation-delete-dialog {
  overflow: hidden;
  border-radius: var(--agent-radius-lg);
  background: rgb(var(--v-theme-surface));
}

.conversation-delete-dialog__title {
  min-height: 48px;
  padding: 11px 18px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.35;
}

.conversation-delete-dialog__body {
  padding: 16px 18px;
}

.conversation-delete-dialog__body p {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 13.5px;
  line-height: 1.6;
}

.conversation-delete-dialog__actions {
  gap: 8px;
  min-height: 48px;
  padding: 10px 18px;
  background: rgb(var(--v-theme-surface));
}

.conversation-delete-dialog__cancel {
  color: rgba(var(--v-theme-on-surface), 0.68);
  font-size: 13px;
  font-weight: 500;
}

.conversation-delete-dialog__submit {
  min-width: 80px;
  border-radius: var(--agent-radius);
  font-size: 13px;
  font-weight: 600;
}

@media (max-width: 640px) {
  .conversation-delete-dialog__title {
    padding: 16px 18px 10px;
    font-size: 14px;
  }

  .conversation-delete-dialog__body {
    padding: 0 18px 14px;
  }

  .conversation-delete-dialog__actions {
    padding: 10px 14px 14px;
  }
}
</style>
