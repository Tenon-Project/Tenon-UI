<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-disk-card" :class="{ 'is-running': model.running }">
      <template v-if="model.running">
        <div class="agent-disk-card__request">
          <div v-for="row in model.requestRows" :key="row.label" class="agent-disk-card__request-row">
            <v-icon :icon="row.icon" />
            <span>{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <div class="agent-disk-card__progress" aria-label="磁盘指标读取进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-disk-card__running-text">{{ model.runningText }}</p>
      </template>

      <template v-else>
        <div class="agent-disk-card__node">
          <v-icon icon="mdi-server-network" />
          <span>节点</span>
          <strong>{{ model.nodeName }}</strong>
        </div>

        <div class="agent-disk-card__table">
          <div class="agent-disk-card__head">
            <span>挂载点</span>
            <span>使用率</span>
            <span>已用 / 总量</span>
          </div>
          <div v-for="disk in model.disks" :key="disk.mount" class="agent-disk-card__row">
            <code>{{ disk.mount }}</code>
            <span class="agent-disk-card__bar">
              <i :class="`is-${disk.tone}`" :style="{ width: `${disk.percent}%` }" />
            </span>
            <strong :class="`is-${disk.tone}`">{{ disk.percent }}%</strong>
            <span>{{ disk.used }} / {{ disk.total }}</span>
          </div>
          <div v-if="model.disks.length === 0" class="agent-tool-empty">没有磁盘数据</div>
        </div>

        <div class="agent-disk-card__suggestion" :class="`is-${model.suggestionTone}`">
          <v-icon :icon="model.suggestionIcon" />
          <span>{{ model.suggestion }}</span>
        </div>
      </template>
    </div>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildDiskUsageCardModel } from './diskUsageCard.ts'
type ToolCardData = Record<string, any>

const props = defineProps<{ tool: ToolCardData }>()
const model = computed(() => buildDiskUsageCardModel(props.tool))
</script>

<style scoped>
.agent-disk-card {
  display: grid;
  gap: 12px;
  padding: 0 14px 14px;
}

.agent-disk-card.is-running {
  gap: 0;
}

.agent-disk-card__request {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-disk-card__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.34fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-disk-card__request-row + .agent-disk-card__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-disk-card__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-disk-card__request-row span {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-disk-card__request-row strong {
  min-width: 0;
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-disk-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-disk-card__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-disk-card__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-disk-card__node {
  display: grid;
  grid-template-columns: 20px 92px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-disk-card__node span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
}

.agent-disk-card__node strong {
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-disk-card__node :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-disk-card__table {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-disk-card__head,
.agent-disk-card__row {
  display: grid;
  grid-template-columns: minmax(80px, 0.8fr) minmax(140px, 1.4fr) 64px minmax(110px, 0.9fr);
  gap: 10px;
  align-items: center;
  min-height: 34px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-disk-card__head {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 11px;
  font-weight: 500;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-disk-card__head span:nth-child(2) {
  grid-column: span 2;
}

.agent-disk-card__row:last-child {
  border-bottom: 0;
}

.agent-disk-card__row code,
.agent-disk-card__row > span:last-child {
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-disk-card__bar {
  height: 5px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.12);
}

.agent-disk-card__bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #10b981;
}

.agent-disk-card__bar i.is-warning {
  background: #f59e0b;
}

.agent-disk-card__row strong {
  color: rgb(var(--v-theme-success));
  font-size: 12px;
  font-weight: 600;
}

.agent-disk-card__row strong.is-warning {
  color: rgb(var(--v-theme-warning));
}

.agent-tool-empty {
  padding: 16px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
  text-align: center;
}

.agent-disk-card__suggestion {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 8px;
  color: rgba(var(--v-theme-on-surface), 0.65);
  font-size: 12px;
  font-weight: 500;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-disk-card__suggestion.is-warning {
  color: rgb(var(--v-theme-warning));
  background: rgba(var(--v-theme-warning), 0.08);
}

.agent-disk-card__suggestion.is-normal {
  color: rgb(var(--v-theme-success));
  background: rgba(var(--v-theme-success), 0.08);
}

.agent-disk-card__suggestion span {
  overflow-wrap: anywhere;
  color: rgba(var(--v-theme-on-surface), 0.65);
}

@container (max-width: 560px) {
  .agent-disk-card {
    overflow-x: hidden;
    padding: 0 14px 14px;
  }

  .agent-disk-card.is-running {
    gap: 14px;
  }

  .agent-disk-card__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-disk-card__request-row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-disk-card__request-row span {
    font-size: 11px;
  }

  .agent-disk-card__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-disk-card__running-text {
    margin-top: 8px;
    font-size: 11px;
  }

  .agent-disk-card__node {
    grid-template-columns: 18px 68px minmax(0, 1fr);
    gap: 8px;
    min-height: 32px;
    padding: 6px 10px;
  }

  .agent-disk-card__node span,
  .agent-disk-card__node strong,
  .agent-disk-card__row code,
  .agent-disk-card__row > span:last-child,
  .agent-disk-card__suggestion {
    font-size: 12px;
  }

  .agent-disk-card__head {
    display: none;
  }

  .agent-disk-card__row {
    grid-template-columns: minmax(0, 1fr) 48px;
    gap: 6px;
    min-height: auto;
    padding: 8px 10px;
  }

  .agent-disk-card__bar,
  .agent-disk-card__row > span:last-child {
    grid-column: 1 / -1;
  }

  .agent-disk-card__row code,
  .agent-disk-card__row > span:last-child {
    white-space: normal;
  }

  .agent-disk-card__suggestion {
    gap: 8px;
    padding: 8px 10px;
  }
}
</style>
