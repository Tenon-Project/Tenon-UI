<template>
  <ToolCardShell v-bind="model.shell">
    <template v-if="model.running">
      <div class="agent-cluster-summary agent-cluster-summary--running">
        <div class="agent-cluster-summary__request">
          <div v-for="row in model.requestRows" :key="row.label" class="agent-cluster-summary__request-row">
            <v-icon :icon="row.icon" />
            <span>{{ row.label }}</span>
            <strong>{{ row.value }}</strong>
          </div>
        </div>
        <div class="agent-cluster-summary__progress" aria-label="集群摘要汇总进度">
          <i :style="{ width: `${model.progress}%` }" />
        </div>
        <p class="agent-cluster-summary__running-text">{{ model.runningText }}</p>
      </div>
    </template>

    <template v-else>
      <div class="agent-cluster-summary__divider" />
      <div class="agent-cluster-summary">
        <div
          v-for="metric in model.metrics"
          :key="metric.key"
          class="agent-cluster-summary__metric"
          :class="`is-${metric.tone}`"
        >
          <strong>{{ metric.value }}</strong>
          <span>{{ metric.label }}</span>
          <i v-if="metric.rate !== undefined" :style="{ '--rate': `${metric.rate}%` }" />
        </div>
      </div>
    </template>

    <template v-if="!model.running" #footer>
      <span class="agent-cluster-summary__footer" :class="`is-${model.summaryTone}`">
        <v-icon :icon="model.summaryIcon" />
        {{ model.summary }}
      </span>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
type ToolCardData = Record<string, any>
import { buildClusterSummaryCardModel } from './clusterSummaryCard.ts'

const props = defineProps<{ tool: ToolCardData }>()
const model = computed(() => buildClusterSummaryCardModel(props.tool))
</script>

<style scoped>
.agent-cluster-summary__divider {
  height: 1px;
  margin: 0 14px 12px;
  background: rgba(var(--v-border-color), 0.14);
}

.agent-cluster-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  min-width: 0;
  padding: 0 14px 14px;
}

.agent-cluster-summary--running {
  grid-template-columns: 1fr;
  gap: 0;
  padding-bottom: 14px;
}

.agent-cluster-summary__request {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-cluster-summary__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.34fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 40px;
  padding: 8px 12px;
}

.agent-cluster-summary__request-row + .agent-cluster-summary__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-cluster-summary__request-row :deep(.v-icon) {
  color: var(--agent-accent);
  font-size: 17px;
}

.agent-cluster-summary__request-row span {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-cluster-summary__request-row strong {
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

.agent-cluster-summary__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-cluster-summary__progress i {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-cluster-summary__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-cluster-summary__metric {
  display: grid;
  align-content: center;
  gap: 6px;
  min-width: 0;
  padding: 12px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  text-align: center;
}

.agent-cluster-summary__metric strong {
  color: var(--agent-success, #4ade80);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0;
}

.agent-cluster-summary__metric.is-muted strong {
  color: rgb(var(--v-theme-on-surface));
}

.agent-cluster-summary__metric span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 11px;
  font-weight: 500;
}

.agent-cluster-summary__metric i {
  --rate: 0%;
  display: block;
  width: 100%;
  height: 3px;
  margin-top: 2px;
  overflow: hidden;
  border-radius: 999px;
  background:
    linear-gradient(90deg, var(--agent-success, #4ade80) 0 var(--rate), rgba(var(--v-theme-on-surface), 0.12) var(--rate) 100%);
}

.agent-cluster-summary__footer {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-cluster-summary__footer :deep(.v-icon) {
  flex: 0 0 auto;
  color: var(--agent-success, #4ade80);
  font-size: 16px;
}

.agent-cluster-summary__footer.is-failed :deep(.v-icon) {
  color: var(--agent-error, #ef4444);
}

@container (max-width: 640px) {
  .agent-cluster-summary__divider {
    margin: 0 14px 14px;
  }

  .agent-cluster-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    padding: 0 14px 14px;
  }

  .agent-cluster-summary--running {
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .agent-cluster-summary__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    min-height: 34px;
    padding: 8px 10px;
  }

  .agent-cluster-summary__request-row :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-cluster-summary__request-row span {
    font-size: 11px;
  }

  .agent-cluster-summary__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-cluster-summary__running-text {
    margin-top: 8px;
    font-size: 11px;
  }

  .agent-cluster-summary__metric {
    gap: 4px;
    padding: 10px 8px;
  }

  .agent-cluster-summary__metric strong {
    font-size: 16px;
  }

  .agent-cluster-summary__metric span {
    font-size: 11px;
  }

  .agent-cluster-summary__footer {
    align-items: flex-start;
    font-size: 12px;
  }

  .agent-cluster-summary__footer :deep(.v-icon) {
    font-size: 15px;
  }
}
</style>
