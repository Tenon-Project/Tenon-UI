<template>
  <article class="agent-help-card">
    <header class="agent-help-card__header">
      <span class="agent-help-card__icon"><v-icon icon="mdi-book-search-outline" /></span>
      <div>
        <strong>{{ i18nText('agent.helpCard.title', '使用文档') }}</strong>
        <span>{{ tool.summary || i18nText('agent.helpCard.completed', '文档检索完成') }}</span>
      </div>
      <v-chip size="small" variant="tonal">{{ results.length }}</v-chip>
    </header>

    <div v-if="results.length" class="agent-help-card__results">
      <section v-for="result in results" :key="resultKey(result)" class="agent-help-card__result">
        <div class="agent-help-card__result-heading">
          <div>
            <small>{{ result.owner_id }}</small>
            <strong>{{ result.title }}</strong>
          </div>
          <v-btn size="small" variant="text" append-icon="mdi-open-in-new" @click="openDocument(result)">
            {{ i18nText('agent.helpCard.openDocument', '打开文档') }}
          </v-btn>
        </div>
        <p>{{ result.excerpt || result.summary }}</p>
        <div v-if="result.actions.length" class="agent-help-card__actions">
          <v-btn
            v-for="action in result.actions"
            :key="action.id"
            size="small"
            variant="tonal"
            :prepend-icon="actionIcon(action.kind)"
            @click="runAction(action)"
          >{{ action.label }}</v-btn>
        </div>
      </section>
    </div>
    <div v-else class="agent-help-card__empty">
      <v-icon icon="mdi-file-search-outline" />
      <span>{{ i18nText('agent.helpCard.empty', '没有找到当前用户可见的匹配文档') }}</span>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

interface HelpAction {
  id: string
  kind: 'navigate' | 'highlight' | 'focus'
  label: string
  route?: string
  target?: string
}

interface HelpResult {
  id: string
  owner_kind: 'system' | 'plugin'
  owner_id: string
  language: string
  title: string
  summary?: string
  excerpt?: string
  actions: HelpAction[]
}

interface ToolData {
  summary?: string
  resultRecord?: Record<string, unknown>
}

const props = defineProps<{ tool: ToolData }>()
const emit = defineEmits<{ action: [payload: Record<string, unknown>] }>()
const { t } = useI18n()

const results = computed<HelpResult[]>(() => {
  const value = props.tool.resultRecord?.results
  if (!Array.isArray(value)) return []
  return value.filter((item): item is HelpResult => Boolean(
    item && typeof item === 'object' && !Array.isArray(item) && typeof (item as HelpResult).id === 'string',
  )).slice(0, 5)
})

function i18nText(key: string, fallback: string): string {
  const translated = t(key)
  return typeof translated === 'string' && translated !== key ? translated : fallback
}

function resultKey(result: HelpResult): string {
  return `${result.owner_kind}:${result.owner_id}:${result.id}:${result.language}`
}

function actionIcon(kind: HelpAction['kind']): string {
  if (kind === 'highlight') return 'mdi-lightbulb-on-outline'
  if (kind === 'focus') return 'mdi-target'
  return 'mdi-arrow-right'
}

function openDocument(result: HelpResult): void {
  emit('action', {
    type: 'help-open-document',
    label: i18nText('agent.helpCard.openDocument', '打开文档'),
    route: {
      path: '/help',
      query: {
        owner_kind: result.owner_kind,
        owner_id: result.owner_id,
        document: result.id,
      },
    },
  })
}

function runAction(action: HelpAction): void {
  emit('action', {
    type: `help-${action.kind}`,
    label: action.label,
    route: action.kind === 'navigate' && action.route ? { path: action.route } : undefined,
    data: { target: action.target || '' },
  })
}
</script>

<style scoped>
.agent-help-card {
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-primary), 0.24);
  border-radius: 12px;
  background: rgba(var(--v-theme-surface), 0.96);
}

.agent-help-card__header,
.agent-help-card__result-heading,
.agent-help-card__actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.agent-help-card__header {
  padding: 12px 14px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.16);
}

.agent-help-card__header > div,
.agent-help-card__result-heading > div {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.agent-help-card__header span,
.agent-help-card__result small,
.agent-help-card__result p {
  color: rgba(var(--v-theme-on-surface), 0.64);
}

.agent-help-card__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.1);
}

.agent-help-card__result {
  padding: 12px 14px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-help-card__result:last-child { border-bottom: 0; }
.agent-help-card__result-heading { justify-content: space-between; }
.agent-help-card__result p { margin: 8px 0 0; font-size: 13px; line-height: 1.55; }
.agent-help-card__actions { flex-wrap: wrap; margin-top: 10px; }
.agent-help-card__empty { display: flex; align-items: center; gap: 8px; padding: 16px; color: rgba(var(--v-theme-on-surface), 0.64); }

@media (max-width: 520px) {
  .agent-help-card__result-heading { align-items: flex-start; flex-direction: column; }
}
</style>
