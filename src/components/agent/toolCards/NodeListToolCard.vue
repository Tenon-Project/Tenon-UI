<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-node-list-card">
      <template v-if="model.running">
        <div class="agent-node-list-card__filters">
          <div v-for="filter in model.filters" :key="filter.label">
            <v-icon :icon="filter.icon" />
            <span>{{ filter.label }}</span>
            <strong>{{ filter.value }}</strong>
          </div>
        </div>
        <div class="agent-node-list-card__progress" aria-label="节点列表查询进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <div class="agent-node-list-card__running-text">{{ model.runningText }}</div>
      </template>

      <div v-else class="agent-tool-table agent-tool-table--nodes">
        <div class="agent-tool-table__head">
          <span>节点</span>
          <span>集群</span>
          <span>系统</span>
          <span>状态</span>
        </div>
        <div v-for="node in model.nodes" :key="node.id" class="agent-tool-table__row">
          <strong>{{ node.name }}</strong>
          <span>{{ node.cluster }}</span>
          <span>{{ node.system }}</span>
          <span class="agent-tool-state" :class="node.online ? 'is-online' : 'is-offline'">
            <i />
            {{ node.statusLabel }}
          </span>
        </div>
        <div v-if="model.nodes.length === 0" class="agent-tool-empty">没有节点数据</div>
      </div>
    </div>

    <template v-if="!model.running" #footer>
      <span class="agent-node-list-card__summary">
        <span>{{ model.footerText }}</span>
        <span>· <strong class="is-success">{{ model.online }}</strong> 在线</span>
        <span>· <strong class="is-error">{{ model.offline }}</strong> 离线</span>
      </span>
      <button type="button" class="agent-node-list-card__action" @click="emitAction('open-node-list', model.actionLabel)">
        {{ model.actionLabel }}
        <v-icon icon="mdi-chevron-right" size="18" />
      </button>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ToolCardShell from './ToolCardShell.vue'
import { buildNodeListCardModel, defaultNodeListCardText } from './nodeListCard.ts'
import { toolCardAction } from './toolCardActions.ts'
type ToolCardData = Record<string, any>

const { t, locale } = useI18n()
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()

// key 未注册时回落中文缺省值（而非裸 key 渲染）。
function translate(key: string, params?: Record<string, unknown>): string {
  const translated = t(key, params ?? {})
  return typeof translated === 'string' && translated !== key
    ? translated
    : defaultNodeListCardText(key, params)
}

const model = computed(() => buildNodeListCardModel(props.tool, translate))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-node-list-card {
  padding: 0 14px 14px;
}

.agent-node-list-card__filters {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-node-list-card__filters div {
  display: grid;
  grid-template-columns: 24px minmax(110px, 0.32fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 38px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-node-list-card__filters div:last-child {
  border-bottom: 0;
}

.agent-node-list-card__filters :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-node-list-card__filters span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
}

.agent-node-list-card__filters strong {
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
}

.agent-node-list-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-node-list-card__progress i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-node-list-card__running-text {
  margin-top: 10px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
}

.agent-tool-table {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-tool-table__head,
.agent-tool-table__row {
  display: grid;
  grid-template-columns: minmax(120px, 1.1fr) minmax(100px, 0.9fr) minmax(110px, 0.9fr) 84px;
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 34px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-tool-table__head {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 11px;
  font-weight: 500;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-tool-table__row {
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
}

.agent-tool-table__row:last-child {
  border-bottom: 0;
}

.agent-tool-table__row > * {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-tool-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.agent-tool-state i {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
}

.agent-tool-state.is-online,
.is-success {
  color: rgb(var(--v-theme-success));
}

.agent-tool-state.is-offline,
.is-error {
  color: rgb(var(--v-theme-error));
}

.agent-tool-empty {
  padding: 16px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
  text-align: center;
}

.agent-node-list-card__summary,
.agent-node-list-card__action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
}

.agent-node-list-card__summary {
  flex-wrap: wrap;
  row-gap: 3px;
  overflow-wrap: normal;
}

.agent-node-list-card__summary > span {
  white-space: nowrap;
}

.agent-node-list-card__action {
  border: 0;
  color: var(--agent-accent);
  background: transparent;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

@container (max-width: 520px) {
  .agent-node-list-card {
    overflow-x: hidden;
    padding: 0 12px 12px;
  }

  .agent-node-list-card__filters div {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 6px 8px;
    min-height: auto;
    padding: 8px 10px;
  }

  .agent-node-list-card__filters strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-node-list-card__filters span,
  .agent-node-list-card__running-text {
    font-size: 11px;
  }

  .agent-node-list-card__running-text {
    margin-top: 8px;
  }

  .agent-tool-table__head {
    display: none;
  }

  .agent-tool-table__row {
    grid-template-columns: 1fr;
    gap: 4px;
    min-height: auto;
    padding: 8px 10px;
    font-size: 12px;
  }

  .agent-tool-table__row > * {
    white-space: normal;
  }

  .agent-tool-state {
    gap: 6px;
  }

  :deep(.agent-call-card__footer) {
    flex-wrap: wrap;
    align-items: flex-start;
    height: auto;
    padding-block: 8px;
  }

  .agent-node-list-card__summary {
    width: 100%;
  }

  .agent-node-list-card__action {
    margin-left: auto;
  }
}
</style>
