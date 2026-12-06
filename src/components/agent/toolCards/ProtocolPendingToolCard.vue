<template>
  <ToolCardShell v-bind="shellProps">
    <div class="agent-protocol-card">
      <div class="agent-protocol-card__kv">
        <span>
          <v-icon icon="mdi-server-network" />
          节点
        </span>
        <strong>{{ nodeName }}</strong>
      </div>
      <div class="agent-protocol-card__kv">
        <span>
          <v-icon :icon="pathIcon" />
          {{ pathLabel }}
        </span>
        <strong>{{ pathValue }}</strong>
      </div>

      <div class="agent-protocol-card__pending">
        <v-icon icon="mdi-power-plug-outline" />
        <div>
          <strong>{{ protocolName }} 异步结果待回传</strong>
          <span>请通过请求 ID 查询节点回包结果</span>
        </div>
      </div>

    </div>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
type ToolCardData = Record<string, any>
import { pickValue } from './toolCardUtils.ts'

const props = defineProps<{ tool: ToolCardData }>()
const shellProps = computed(() => ({
  title: props.tool.title,
  name: props.tool.name,
  icon: props.tool.icon,
  status: props.tool.status === 'completed' ? 'waiting_approval' as const : props.tool.status,
  statusLabel: '等待节点结果',
  tone: 'read' as const,
  riskLevel: props.tool.riskLevel,
  duration: props.tool.duration,
}))

const isDocker = computed(() => props.tool.key.includes('container') || props.tool.key.includes('image') || props.tool.key.includes('compose'))
const nodeName = computed(() => String(pickValue(props.tool.resultRecord, ['node_name', 'hostname', 'node'], pickValue(props.tool.args, ['node_uuid'], '-'))))
const pathLabel = computed(() => isDocker.value ? '范围' : '路径')
const pathIcon = computed(() => isDocker.value ? 'mdi-cube-outline' : 'mdi-folder-outline')
const pathValue = computed(() => String(pickValue(props.tool.args, ['path', 'remote_path', 'container_id'], isDocker.value ? 'Docker' : '/')))
const protocolName = computed(() => isDocker.value ? 'Node WebSocket Docker' : 'Node WebSocket 文件')
</script>

<style scoped>
.agent-protocol-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-protocol-card__kv {
  display: grid;
  grid-template-columns: minmax(110px, 0.35fr) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 36px;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  font-size: 12px;
}

.agent-protocol-card__kv span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.agent-protocol-card__pending {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 12px;
  border-radius: 8px;
  color: rgb(var(--v-theme-warning));
  background: rgba(var(--v-theme-warning), 0.08);
}

.agent-protocol-card__pending > .v-icon {
  font-size: 20px;
}

.agent-protocol-card__pending div {
  display: grid;
  gap: 3px;
}

.agent-protocol-card__pending strong {
  font-size: 12px;
  font-weight: 600;
}

.agent-protocol-card__pending span {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 12px;
}

@container (max-width: 520px) {
  .agent-protocol-card {
    padding: 0 12px 12px;
  }

  .agent-protocol-card__kv,
  .agent-protocol-card__pending {
    grid-template-columns: 1fr;
  }
}
</style>
