<template>
  <ToolCardShell v-bind="model.shell">
    <section v-if="model.running" class="agent-node-status agent-node-status--running">
      <div class="agent-node-status__request">
        <div
          v-for="row in model.requestRows"
          :key="row.key"
          class="agent-node-status__request-row"
        >
          <span class="agent-node-status__request-icon">
            <v-icon :icon="row.icon" />
          </span>
          <span class="agent-node-status__request-label">{{ row.label }}</span>
          <strong :class="{ 'is-monospace': row.monospace }">{{ row.value }}</strong>
        </div>
      </div>

      <div class="agent-node-status__progress" aria-hidden="true">
        <span :style="{ width: `${model.progress}%` }" />
      </div>

      <p class="agent-node-status__running-text">{{ model.runningText }}</p>
    </section>

    <section v-else class="agent-node-status">
      <header class="agent-node-status__node">
        <span class="agent-node-status__node-icon">
          <v-icon icon="mdi-server-network" />
        </span>
        <span class="agent-node-status__dot" :class="`is-${model.connectionTone}`" />
        <strong>{{ model.nodeName }}</strong>
        <code>{{ model.ip }}</code>
        <v-icon class="agent-node-status__copy" icon="mdi-content-copy" />
      </header>

      <div class="agent-node-status__metrics">
        <div
          v-for="metric in model.metrics"
          :key="metric.key"
          class="agent-node-status__metric"
        >
          <span class="agent-node-status__ring" :style="{ '--rate': `${metric.rate}%` }">
            <span>
              <v-icon :icon="metric.icon" />
            </span>
          </span>
          <div>
            <b>{{ metric.label }}</b>
            <strong>{{ metric.value }}</strong>
          </div>
        </div>
      </div>
    </section>

    <template v-if="!model.running" #footer>
      <div class="agent-node-status__footer">
        <span class="agent-node-status__connection" :class="`is-${model.connectionTone}`">
          <span />
          {{ model.connectionLabel }}
        </span>
        <template v-if="model.footerItems.length">
          <span v-for="item in model.footerItems" :key="item">{{ item }}</span>
        </template>
        <span v-if="model.summary" class="agent-node-status__summary" :class="`is-${model.summaryTone}`">
          {{ model.summary }}
        </span>
      </div>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildNodeStatusCardModel } from './nodeStatusCard.ts'

type ToolCardData = Record<string, any>

const props = defineProps<{ tool: ToolCardData }>()
const model = computed(() => buildNodeStatusCardModel(props.tool))
</script>

<style scoped>
.agent-node-status {
  margin: 0 14px 12px;
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-node-status--running {
  display: grid;
  gap: 0;
  border: 0;
  background: transparent;
}

.agent-node-status__request {
  overflow: hidden;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-node-status__request-row {
  display: grid;
  grid-template-columns: 24px minmax(92px, 0.34fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  padding: 8px 12px;
}

.agent-node-status__request-row + .agent-node-status__request-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-node-status__request-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--agent-accent);
}

.agent-node-status__request-icon :deep(.v-icon) {
  font-size: 17px;
}

.agent-node-status__request-label {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-node-status__request-row strong {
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

.agent-node-status__request-row strong.is-monospace {
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-weight: 500;
}

.agent-node-status__progress {
  height: 3px;
  margin-top: 12px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}

.agent-node-status__progress span {
  display: block;
  width: 0;
  height: 100%;
  border-radius: inherit;
  background: #3b82f6;
}

.agent-node-status__running-text {
  margin: 10px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

.agent-node-status__node {
  display: grid;
  grid-template-columns: 20px auto minmax(0, 1fr) auto auto;
  gap: 10px;
  align-items: center;
  min-width: 0;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-node-status__node-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--agent-success, #4ade80);
}

.agent-node-status__node-icon :deep(.v-icon) {
  font-size: 17px;
}

.agent-node-status__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--agent-success, #4ade80);
}

.agent-node-status__dot.is-offline {
  background: var(--agent-error, #ef4444);
}

.agent-node-status__node strong {
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-node-status__node code {
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font: 11px/1.3 ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-node-status__copy {
  color: rgba(var(--v-theme-on-surface), 0.5);
  font-size: 15px;
}

.agent-node-status__metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  min-width: 0;
}

.agent-node-status__metric {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-width: 0;
  padding: 12px 10px;
}

.agent-node-status__metric + .agent-node-status__metric {
  border-left: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-node-status__ring {
  --rate: 0%;
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: conic-gradient(var(--agent-success, #4ade80) 0 var(--rate), rgba(var(--v-theme-on-surface), 0.12) var(--rate) 100%);
}

.agent-node-status__ring > span {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: rgb(var(--v-theme-surface));
  color: #3b82f6;
}

.agent-node-status__ring :deep(.v-icon) {
  font-size: 15px;
}

.agent-node-status__metric b {
  display: block;
  overflow: hidden;
  margin-bottom: 2px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-node-status__metric strong {
  display: block;
  color: var(--agent-success, #4ade80);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0;
}

.agent-node-status__footer {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
  font-weight: 500;
}

.agent-node-status__footer > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-node-status__footer > span + span::before {
  content: "•";
  margin-right: 8px;
  color: rgba(var(--v-theme-on-surface), 0.35);
}

.agent-node-status__connection {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--agent-success, #4ade80);
}

.agent-node-status__connection span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.agent-node-status__connection.is-offline,
.agent-node-status__summary.is-failed {
  color: var(--agent-error, #ef4444);
}

@container (max-width: 760px) {
  .agent-node-status__metrics {
    grid-template-columns: 1fr;
  }

  .agent-node-status__metric {
    grid-template-columns: 40px minmax(0, 1fr);
    padding: 10px;
  }

  .agent-node-status__metric + .agent-node-status__metric {
    border-top: 1px solid rgba(var(--v-border-color), 0.14);
    border-left: 0;
  }
}

@container (max-width: 560px) {
  .agent-node-status {
    margin: 0 12px 12px;
  }

  .agent-node-status--running {
    gap: 10px;
  }

  .agent-node-status__request-row {
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 8px;
    padding: 8px 10px;
  }

  .agent-node-status__request-icon :deep(.v-icon) {
    font-size: 15px;
  }

  .agent-node-status__request-label {
    font-size: 11px;
  }

  .agent-node-status__request-row strong {
    grid-column: 2;
    font-size: 12px;
  }

  .agent-node-status__running-text {
    margin-top: 8px;
    font-size: 11px;
  }

  .agent-node-status__node {
    grid-template-columns: 18px auto minmax(0, 1fr);
    gap: 8px;
    padding: 10px;
  }

  .agent-node-status__node strong {
    font-size: 12px;
  }

  .agent-node-status__node code {
    grid-column: 3 / -1;
    font-size: 11px;
  }

  .agent-node-status__copy {
    display: none;
  }

  .agent-node-status__footer {
    flex-wrap: wrap;
    gap: 6px;
    font-size: 11px;
  }

  .agent-node-status__footer > span {
    white-space: normal;
  }

  .agent-node-status__footer > span + span::before {
    content: "";
    margin-right: 0;
  }
}
</style>
