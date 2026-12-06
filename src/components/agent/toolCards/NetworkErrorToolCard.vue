<template>
  <ToolCardShell v-bind="shellProps">
    <div class="agent-error-card">
      <div class="agent-error-card__banner">
        <v-icon icon="mdi-alert-outline" />
        <strong>{{ title }}</strong>
      </div>
      <div class="agent-error-card__rows">
        <div>
          <span>原因</span>
          <strong>{{ reason }}</strong>
        </div>
        <div>
          <span>错误码</span>
          <strong>{{ code }}</strong>
        </div>
      </div>
      <div class="agent-error-card__actions">
        <button type="button" @click="emitAction('retry', '重试')">
          <v-icon icon="mdi-refresh" />
          重试
        </button>
        <button type="button" @click="emitAction('open-node-status', '查看节点状态', { nodeUuid: nodeUuid })">
          <v-icon icon="mdi-server-network" />
          查看节点状态
        </button>
      </div>
    </div>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
type ToolCardData = Record<string, any>
import { pickValue } from './toolCardUtils.ts'
import { toolCardAction } from './toolCardActions.ts'

const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{
  action: [payload: Record<string, any>]
}>()
const shellProps = computed(() => ({
  title: props.tool.title,
  name: props.tool.name,
  icon: props.tool.icon,
  status: 'failed' as const,
  statusLabel: props.tool.statusLabel,
  tone: 'failed' as const,
  riskLevel: props.tool.riskLevel,
  duration: props.tool.duration,
}))

const title = computed(() => props.tool.error || String(pickValue(props.tool.resultRecord, ['message'], '无法读取节点指标')))
const reason = computed(() => String(pickValue(props.tool.resultRecord, ['reason', 'detail'], props.tool.error || '节点暂时离线')))
const code = computed(() => String(pickValue(props.tool.resultRecord, ['code', 'error_code', 'error'], 'NODE_OFFLINE')))
const nodeUuid = computed(() => String(pickValue(props.tool.args || {}, ['node_uuid', 'nodeUuid', 'uuid'], pickValue(props.tool.resultRecord || {}, ['node_uuid', 'nodeUuid', 'uuid'], ''))))

function emitAction(type: string, label?: string, data: Record<string, unknown> = {}) {
  emit('action', toolCardAction(props.tool, type, label, data))
}
</script>

<style scoped>
.agent-error-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-error-card__banner {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-error), 0.3);
  border-radius: 8px;
  color: rgb(var(--v-theme-error));
  background: rgba(var(--v-theme-error), 0.08);
}

.agent-error-card__banner .v-icon {
  font-size: 17px;
}

.agent-error-card__banner strong {
  font-size: 13px;
  font-weight: 600;
}

.agent-error-card__rows {
  display: grid;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.agent-error-card__rows div {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  gap: 10px;
  min-height: 40px;
  align-items: center;
  padding: 0 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.agent-error-card__rows div:last-child {
  border-bottom: 0;
}

.agent-error-card__rows span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
}

.agent-error-card__rows strong {
  font-size: 12px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.agent-error-card__actions {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

.agent-error-card__actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid currentColor;
  border-radius: 8px;
  color: var(--agent-accent);
  background: transparent;
  font-size: 12px;
  font-weight: 500;
}

.agent-error-card__actions button:first-child {
  color: rgb(var(--v-theme-error));
}

@container (max-width: 520px) {
  .agent-error-card {
    padding: 0 12px 12px;
  }

  .agent-error-card__rows div {
    grid-template-columns: 1fr;
    gap: 4px;
    padding-block: 10px;
  }

  .agent-error-card__actions {
    flex-direction: column;
  }
}
</style>
