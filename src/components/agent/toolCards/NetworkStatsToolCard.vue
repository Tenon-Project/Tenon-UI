<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-network-card" :class="{ 'is-running': model.running, 'is-failed': model.failed }">
      <template v-if="model.running">
        <div class="agent-network-card__request">
          <div v-for="row in model.requestRows" :key="row.label" class="agent-network-card__request-row">
            <v-icon :icon="row.icon" />
            <span>{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <div class="agent-network-card__progress" aria-label="网络接口流量读取进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-network-card__running-text">{{ model.runningText }}</p>
      </template>

      <template v-if="model.failed">
        <div class="agent-network-card__error-banner">
          <v-icon icon="mdi-alert-outline" />
          <strong>{{ model.errorTitle }}</strong>
        </div>

        <div class="agent-network-card__error-rows">
          <div>
            <span>原因</span>
            <strong>{{ model.reason }}</strong>
          </div>
          <div>
            <span>错误码</span>
            <strong>{{ model.code }}</strong>
          </div>
        </div>

        <div class="agent-network-card__actions">
          <button type="button" class="agent-network-card__retry" @click="emitAction('retry', model.primaryAction)">
            <v-icon icon="mdi-refresh" />
            {{ model.primaryAction }}
          </button>
          <button type="button" class="agent-network-card__status-action" @click="emitAction('open-node-status', model.secondaryAction, { nodeUuid: model.nodeUuid })">
            <v-icon icon="mdi-server-network" />
            {{ model.secondaryAction }}
          </button>
        </div>
      </template>

      <template v-if="!model.running && !model.failed">
        <div class="agent-network-card__node">
          <v-icon icon="mdi-server-network" />
          <span>节点</span>
          <strong>{{ model.nodeName }}</strong>
        </div>

        <div class="agent-network-card__table">
          <div class="agent-network-card__head">
            <span>网卡</span>
            <span>入站</span>
            <span>出站</span>
            <span>丢包率</span>
            <span>趋势</span>
          </div>
          <div v-for="item in model.interfaces" :key="item.name" class="agent-network-card__row">
            <strong>{{ item.name }}</strong>
            <span>{{ item.rx }}</span>
            <span>{{ item.tx }}</span>
            <span class="is-success">{{ item.loss }}</span>
            <EChart
              v-if="item.trend.length > 1"
              :option="sparklineOption(item.trend)"
              height="32px"
              class="agent-network-card__sparkline"
            />
            <span v-else class="agent-network-card__sparkline-empty">—</span>
          </div>
          <div v-if="model.interfaces.length === 0" class="agent-tool-empty">没有网络统计数据</div>
        </div>
      </template>
    </div>

    <template v-if="model.footerText" #footer>
      <span>{{ model.footerText }}</span>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import EChart from '@/shared/charts/EChart.vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildNetworkStatsCardModel } from './networkStatsCard.ts'
import { toolCardAction } from './toolCardActions.ts'
type ToolCardData = Record<string, any>

const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const model = computed(() => buildNetworkStatsCardModel(props.tool))

/**
 * 构造网卡丢包率迷你趋势 option。
 *
 * 无坐标轴、无图例，只保留曲线形状；仅在存在真实历史序列时使用。
 *
 * @param values 丢包率数值序列。
 * @returns ECharts option。
 */
function sparklineOption(values: number[]): Record<string, unknown> {
  return {
    animation: false,
    aria: { enabled: false },
    grid: { top: 2, right: 1, bottom: 2, left: 1, containLabel: false },
    tooltip: { show: false },
    xAxis: { type: 'category', show: false, boundaryGap: false, data: values.map((_, index) => String(index)) },
    yAxis: { type: 'value', show: false },
    series: [{
      type: 'line',
      smooth: true,
      showSymbol: false,
      lineStyle: { width: 1.5, color: '#3b82f6' },
      itemStyle: { color: '#3b82f6' },
      areaStyle: { color: 'rgba(59, 130, 246, 0.22)' },
      data: values,
    }],
  }
}

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-network-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-network-card.is-running {
  gap: 0;
  padding: 0 14px 14px;
}

.agent-network-card.is-failed {
  gap: 0;
  padding-bottom: 14px;
}

.agent-network-card__request {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-network-card__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.34fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-network-card__request-row + .agent-network-card__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-network-card__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-network-card__request-row span {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-network-card__request-row strong {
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

.agent-network-card__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-network-card__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-network-card__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-network-card__node {
  display: grid;
  grid-template-columns: 20px 80px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  min-height: 32px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
  font-size: 12px;
}

.agent-network-card__node span {
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.agent-network-card__table {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-network-card__head,
.agent-network-card__row {
  display: grid;
  grid-template-columns: minmax(72px, 0.8fr) minmax(84px, 0.9fr) minmax(84px, 0.9fr) minmax(68px, 0.7fr) minmax(96px, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 32px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
  font-size: 12px;
}

.agent-network-card__head {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-weight: 500;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-network-card__row:last-child {
  border-bottom: 0;
}

.agent-network-card__sparkline {
  width: 100%;
  height: 20px;
}

.agent-network-card__sparkline-empty {
  color: rgba(var(--v-theme-on-surface), 0.4);
  font-size: 11px;
  text-align: center;
}

.is-success {
  color: rgb(var(--v-theme-success));
  font-weight: 500;
}

.agent-tool-empty {
  padding: 16px;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 12px;
  text-align: center;
}

.agent-network-card__error-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border-radius: 8px 8px 0 0;
  color: var(--agent-error, #ef4444);
  background: rgba(239, 68, 68, 0.08);
}

.agent-network-card__error-banner :deep(.v-icon) {
  flex: 0 0 auto;
  font-size: 20px;
}

.agent-network-card__error-banner strong {
  overflow-wrap: anywhere;
  font-size: 13px;
  font-weight: 600;
}

.agent-network-card__error-rows {
  overflow: hidden;
  border-radius: 0 0 8px 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-network-card__error-rows div {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 34px;
  padding: 6px 12px;
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-network-card__error-rows span {
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 11px;
  font-weight: 500;
}

.agent-network-card__error-rows strong {
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0;
}

.agent-network-card__actions {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
}

.agent-network-card__actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 12px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

.agent-network-card__retry {
  color: var(--agent-error, #ef4444);
}

.agent-network-card__status-action {
  color: #3b82f6;
}

@container (max-width: 600px) {
  .agent-network-card {
    overflow-x: hidden;
    padding: 0 14px 14px;
  }

  .agent-network-card.is-running {
    gap: 14px;
  }

  .agent-network-card__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-network-card__request-row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-network-card__request-row span {
    font-size: 11px;
  }

  .agent-network-card__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-network-card__running-text {
    margin-top: 8px;
    font-size: 11px;
  }

  .agent-network-card__table {
    min-width: 0;
  }

  .agent-network-card__head {
    display: none;
  }

  .agent-network-card__row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    min-height: auto;
    padding: 8px 10px;
  }

  .agent-network-card__row strong,
  .agent-network-card__row svg {
    grid-column: 1 / -1;
  }

  .agent-network-card__row span {
    overflow-wrap: anywhere;
  }

  .agent-network-card.is-failed {
    overflow-x: hidden;
  }

  .agent-network-card__error-banner {
    gap: 8px;
    padding: 10px;
  }

  .agent-network-card__error-banner :deep(.v-icon) {
    font-size: 17px;
  }

  .agent-network-card__error-banner strong {
    font-size: 12px;
  }

  .agent-network-card__error-rows div {
    grid-template-columns: 1fr;
    gap: 4px;
    padding: 8px 10px;
  }

  .agent-network-card__error-rows span,
  .agent-network-card__error-rows strong,
  .agent-network-card__actions button {
    font-size: 11px;
  }

  .agent-network-card__actions {
    display: grid;
    grid-template-columns: 1fr;
    gap: 8px;
  }
}
</style>
