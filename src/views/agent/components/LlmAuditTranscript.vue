<template>
  <div class="llm-transcript" data-test="llm-audit-transcript">
    <div class="llm-transcript__toolbar">
      <div class="llm-transcript__filters" role="tablist" aria-label="角色过滤">
        <v-chip
          v-for="tab in roleTabs"
          :key="tab.key"
          size="small"
          variant="tonal"
          :color="activeRole === tab.key ? 'primary' : undefined"
          :class="['llm-transcript__filter-pill', { 'is-active': activeRole === tab.key }]"
          @click="activeRole = tab.key"
        >
          {{ tab.label }}
          <span class="llm-transcript__filter-count">{{ tab.count }}</span>
        </v-chip>
      </div>

      <div class="llm-transcript__controls">
        <v-btn-toggle
          v-model="viewMode"
          density="compact"
          variant="outlined"
          divided
          mandatory
          class="llm-transcript__mode-toggle"
        >
          <v-btn value="formatted" size="x-small">
            <v-icon start size="14">mdi-text-box-outline</v-icon>
            {{ tr('agent.config.audit.formattedView', '结构化视图') }}
          </v-btn>
          <v-btn value="raw" size="x-small">
            <v-icon start size="14">mdi-code-tags</v-icon>
            {{ tr('agent.config.audit.rawTextView', '原始文本') }}
          </v-btn>
        </v-btn-toggle>

        <v-btn
          size="x-small"
          variant="text"
          @click="setAllCollapsed(false)"
        >
          {{ tr('agent.config.audit.expandAll', '全部展开') }}
        </v-btn>
        <v-btn
          size="x-small"
          variant="text"
          @click="setAllCollapsed(true)"
        >
          {{ tr('agent.config.audit.collapseAll', '全部收起') }}
        </v-btn>
      </div>
    </div>

    <div v-if="!filteredItems.length" class="llm-transcript__empty">
      {{ tr('agent.config.audit.bodyUnavailable', '该请求未保存报文正文') }}
    </div>

    <div v-else class="llm-transcript__list">
      <article
        v-for="item in filteredItems"
        :key="item.id"
        :class="['llm-transcript__card', `is-role-${item.role}`, { 'is-error': item.isError }]"
      >
        <header
          class="llm-transcript__card-header"
          role="button"
          tabindex="0"
          :aria-expanded="!isCollapsed(item)"
          @click="toggleItem(item)"
          @keydown.enter.prevent="toggleItem(item)"
          @keydown.space.prevent="toggleItem(item)"
        >
          <v-icon size="16" class="llm-transcript__chevron">
            {{ isCollapsed(item) ? 'mdi-chevron-right' : 'mdi-chevron-down' }}
          </v-icon>
          <v-icon size="16" :color="roleColor(item)">{{ roleIcon(item.role) }}</v-icon>
          <span class="llm-transcript__role-name">{{ roleDisplayLabel(item) }}</span>
          <v-chip
            v-if="item.toolCallId"
            size="x-small"
            variant="outlined"
            class="llm-transcript__call-id"
          >
            {{ item.toolCallId }}
          </v-chip>
          <span class="llm-transcript__side-badge">
            {{ item.side === 'request' ? tr('agent.config.audit.requestPayload', '请求报文') : tr('agent.config.audit.responsePayload', '响应报文') }}
          </span>
          <span class="llm-transcript__spacer" />
          <span class="llm-transcript__char-count">
            {{ charCountLabel(item.text.length) }}
          </span>
          <v-btn
            size="x-small"
            variant="text"
            class="llm-transcript__copy-btn"
            :aria-label="tr('agent.config.audit.copy', '复制')"
            @click.stop="handleCopy(item)"
          >
            <v-icon size="14">{{ copiedId === item.id ? 'mdi-check' : 'mdi-content-copy' }}</v-icon>
          </v-btn>
        </header>

        <div v-if="!isCollapsed(item)" class="llm-transcript__card-body">
          <template v-if="item.role === 'tool'">
            <div v-if="item.toolArgs" class="llm-transcript__tool-section">
              <div class="llm-transcript__tool-label">
                {{ tr('agent.config.audit.argsLabel', '参数') }}
              </div>
              <pre class="llm-transcript__pre">{{ item.toolArgs }}</pre>
            </div>
            <div v-if="item.toolResult" class="llm-transcript__tool-section">
              <div class="llm-transcript__tool-label">
                {{ tr('agent.config.audit.resultLabel', '结果') }}
              </div>
              <pre :class="['llm-transcript__pre', { 'is-error-text': item.isError }]">{{ item.toolResult }}</pre>
            </div>
            <pre v-if="!item.toolArgs && !item.toolResult" class="llm-transcript__pre">{{ item.text }}</pre>
          </template>

          <template v-else>
            <div
              v-if="viewMode === 'formatted'"
              class="llm-transcript__markdown"
              v-html="renderMarkdown(visibleText(item))"
            />
            <pre v-else class="llm-transcript__pre">{{ visibleText(item) }}</pre>

            <div v-if="item.text.length > LONG_TEXT_LIMIT" class="llm-transcript__long-toggle">
              <v-btn
                size="x-small"
                variant="tonal"
                @click="toggleLongText(item.id)"
              >
                {{
                  expandedLongIds[item.id]
                    ? tr('agent.config.audit.collapseLong', '收起长文')
                    : expandLongLabel(item.text.length)
                }}
              </v-btn>
            </div>
          </template>
        </div>
      </article>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  buildConversationTranscript,
  copyToClipboard,
  type TranscriptItem,
  type TranscriptRole,
} from '../utils/llmAudit'
import { renderMarkdown } from '../utils/markdown'

const LONG_TEXT_LIMIT = 2400

const props = defineProps<{
  requestBlocks: unknown[]
  responseBlocks: unknown[]
}>()

const { t } = useI18n()

function tr(key: string, fallback: string) {
  const translated = t(key)
  const val = typeof translated === 'string' ? translated : String(translated ?? '')
  return val && val !== key ? val : fallback
}

const activeRole = ref<TranscriptRole | 'all'>('all')
const viewMode = ref<'formatted' | 'raw'>('formatted')
const collapsedOverrides = reactive<Record<string, boolean>>({})
const expandedLongIds = reactive<Record<string, boolean>>({})
const copiedId = ref('')

const parsed = computed(() => buildConversationTranscript(props.requestBlocks, props.responseBlocks))

watch(
  () => [props.requestBlocks, props.responseBlocks],
  () => {
    activeRole.value = 'all'
    for (const key of Object.keys(collapsedOverrides)) delete collapsedOverrides[key]
    for (const key of Object.keys(expandedLongIds)) delete expandedLongIds[key]
  },
)

const roleTabs = computed(() => {
  const counts = parsed.value.counts
  const allTabs: Array<{ key: TranscriptRole | 'all'; label: string; count: number }> = [
    { key: 'all', label: tr('agent.config.audit.roleAll', '全部'), count: counts.all },
    { key: 'system', label: tr('agent.config.audit.roleSystem', '系统'), count: counts.system },
    { key: 'user', label: tr('agent.config.audit.roleUser', '用户'), count: counts.user },
    { key: 'assistant', label: tr('agent.config.audit.roleAssistant', '助手'), count: counts.assistant },
    { key: 'thinking', label: tr('agent.config.audit.roleThinking', '思考过程'), count: counts.thinking },
    { key: 'tool', label: tr('agent.config.audit.roleTool', '工具调用'), count: counts.tool },
  ]
  return allTabs.filter((tab) => tab.key === 'all' || tab.count > 0)
})

const filteredItems = computed(() => {
  if (activeRole.value === 'all') return parsed.value.items
  return parsed.value.items.filter((item) => item.role === activeRole.value)
})

function isCollapsed(item: TranscriptItem): boolean {
  if (item.id in collapsedOverrides) {
    return Boolean(collapsedOverrides[item.id])
  }
  return Boolean(item.defaultCollapsed)
}

function toggleItem(item: TranscriptItem) {
  collapsedOverrides[item.id] = !isCollapsed(item)
}

function setAllCollapsed(collapsed: boolean) {
  for (const item of parsed.value.items) {
    collapsedOverrides[item.id] = collapsed
  }
}

function toggleLongText(id: string) {
  expandedLongIds[id] = !expandedLongIds[id]
}

function visibleText(item: TranscriptItem): string {
  if (item.text.length <= LONG_TEXT_LIMIT || expandedLongIds[item.id]) {
    return item.text
  }
  return `${item.text.slice(0, LONG_TEXT_LIMIT)}\n…`
}

function roleIcon(role: TranscriptRole): string {
  switch (role) {
    case 'system':
      return 'mdi-cog-outline'
    case 'user':
      return 'mdi-account-outline'
    case 'assistant':
      return 'mdi-robot-outline'
    case 'thinking':
      return 'mdi-head-lightbulb-outline'
    case 'tool':
      return 'mdi-wrench-outline'
  }
}

function roleColor(item: TranscriptItem): string {
  if (item.isError) return 'error'
  switch (item.role) {
    case 'system':
      return 'secondary'
    case 'user':
      return 'primary'
    case 'assistant':
      return 'success'
    case 'thinking':
      return 'info'
    case 'tool':
      return 'warning'
  }
}

function roleDisplayLabel(item: TranscriptItem): string {
  if (item.role === 'tool' && item.toolName) {
    return `${tr('agent.config.audit.roleTool', '工具调用')} · ${item.toolName}`
  }
  const map: Record<TranscriptRole, string> = {
    system: tr('agent.config.audit.roleSystem', '系统'),
    user: tr('agent.config.audit.roleUser', '用户'),
    assistant: tr('agent.config.audit.roleAssistant', '助手'),
    thinking: tr('agent.config.audit.roleThinking', '思考过程'),
    tool: tr('agent.config.audit.roleTool', '工具调用'),
  }
  return item.label && item.role === 'system' ? `${map.system} · ${item.label}` : map[item.role]
}

function charCountLabel(count: number): string {
  const translated = t('agent.config.audit.charCount', { count })
  return typeof translated === 'string' && translated !== 'agent.config.audit.charCount'
    ? translated
    : `${count} 字符`
}

function expandLongLabel(count: number): string {
  const translated = t('agent.config.audit.expandLong', { count })
  return typeof translated === 'string' && translated !== 'agent.config.audit.expandLong'
    ? translated
    : `展开全文 (${count} 字符)`
}

async function handleCopy(item: TranscriptItem) {
  const ok = await copyToClipboard(item.text)
  if (ok) {
    copiedId.value = item.id
    window.setTimeout(() => {
      if (copiedId.value === item.id) copiedId.value = ''
    }, 1500)
  }
}
</script>

<style scoped>
.llm-transcript {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.llm-transcript__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.llm-transcript__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.llm-transcript__filter-pill {
  cursor: pointer;
}

.llm-transcript__filter-count {
  margin-inline-start: 6px;
  font-size: 11px;
  opacity: 0.78;
  font-variant-numeric: tabular-nums;
}

.llm-transcript__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.llm-transcript__empty {
  padding: 28px 16px;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), 0.62);
  border: 1px dashed rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
  font-size: 13px;
}

.llm-transcript__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.llm-transcript__card {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-inline-start: 3px solid rgba(var(--v-border-color), 0.55);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.14);
  overflow: hidden;
}

.llm-transcript__card.is-role-user {
  border-inline-start-color: rgb(var(--v-theme-primary));
}

.llm-transcript__card.is-role-assistant {
  border-inline-start-color: rgb(var(--v-theme-success));
}

.llm-transcript__card.is-role-thinking {
  border-inline-start-color: rgb(var(--v-theme-info));
}

.llm-transcript__card.is-role-tool {
  border-inline-start-color: rgb(var(--v-theme-warning));
}

.llm-transcript__card.is-error {
  border-inline-start-color: rgb(var(--v-theme-error));
}

.llm-transcript__card-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  cursor: pointer;
  user-select: none;
  background: rgba(var(--v-theme-surface-variant), 0.22);
  font-size: 12px;
}

.llm-transcript__card-header:hover {
  background: rgba(var(--v-theme-surface-variant), 0.34);
}

.llm-transcript__role-name {
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.llm-transcript__side-badge {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.58);
}

.llm-transcript__call-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
}

.llm-transcript__spacer {
  flex: 1;
}

.llm-transcript__char-count {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-variant-numeric: tabular-nums;
}

.llm-transcript__card-body {
  padding: 12px 14px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  font-size: 13px;
  line-height: 1.65;
  overflow-x: auto;
}

.llm-transcript__pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: 12px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: rgb(var(--v-theme-on-surface));
}

.llm-transcript__pre.is-error-text {
  color: rgb(var(--v-theme-error));
}

.llm-transcript__tool-section + .llm-transcript__tool-section {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed rgba(var(--v-border-color), var(--v-border-opacity));
}

.llm-transcript__tool-label {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: rgba(var(--v-theme-on-surface), 0.6);
  margin-bottom: 4px;
}

.llm-transcript__long-toggle {
  margin-top: 8px;
}

.llm-transcript__markdown :deep(p) {
  margin: 0 0 8px;
}

.llm-transcript__markdown :deep(p:last-child) {
  margin-bottom: 0;
}

.llm-transcript__markdown :deep(pre) {
  margin: 8px 0;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgba(var(--v-theme-surface), 0.72);
  overflow-x: auto;
  font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.llm-transcript__markdown :deep(code) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.9em;
}

.llm-transcript__markdown :deep(ul),
.llm-transcript__markdown :deep(ol) {
  padding-inline-start: 20px;
  margin: 6px 0;
}

.llm-transcript__markdown :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 8px 0;
  font-size: 12px;
}

.llm-transcript__markdown :deep(th),
.llm-transcript__markdown :deep(td) {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  padding: 5px 8px;
  text-align: left;
}
</style>
