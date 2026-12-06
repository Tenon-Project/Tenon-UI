<template>
  <ToolCardShell v-bind="model.shell">
    <div class="agent-docker-protocol-card">
      <div class="agent-docker-protocol-card__row">
        <span class="agent-docker-protocol-card__node">
          <v-icon icon="mdi-server-network" />
          <span>节点</span>
          <strong>{{ model.node }}</strong>
        </span>
        <span class="agent-docker-protocol-card__toggle">
          <span>{{ model.includeStoppedLabel }}</span>
          <strong>{{ model.includeStoppedText }}</strong>
          <i :class="{ 'is-on': model.includeStopped }" />
        </span>
      </div>

      <div class="agent-docker-protocol-card__pending">
        <span class="agent-docker-protocol-card__plug">
          <v-icon icon="mdi-power-plug-outline" />
        </span>
        <div>
          <strong>{{ model.protocolTitle }}</strong>
          <span>{{ model.phaseLabel }}</span>
        </div>
      </div>

    </div>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { buildDockerProtocolPendingCardModel } from './dockerProtocolPendingCard.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const model = computed(() => buildDockerProtocolPendingCardModel(props.tool))
</script>

<style scoped>
.agent-docker-protocol-card {
  display: grid;
  gap: 10px;
  padding: 0 14px 14px;
}

.agent-docker-protocol-card__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-docker-protocol-card__node,
.agent-docker-protocol-card__toggle {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  gap: 8px;
}

.agent-docker-protocol-card__node span,
.agent-docker-protocol-card__toggle span {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
}

.agent-docker-protocol-card__node strong {
  overflow: hidden;
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-docker-protocol-card__node :deep(.v-icon) {
  flex: 0 0 auto;
  color: #f59e0b;
  font-size: 17px;
}

.agent-docker-protocol-card__toggle {
  justify-content: flex-end;
}

.agent-docker-protocol-card__toggle strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 13px;
  font-weight: 600;
}

.agent-docker-protocol-card__toggle i {
  position: relative;
  display: inline-block;
  width: 34px;
  height: 18px;
  border: 1px solid rgba(var(--v-border-color), 0.2);
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.14);
}

.agent-docker-protocol-card__toggle i::after {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.62);
  content: "";
  transition: transform 0.16s ease;
}

.agent-docker-protocol-card__toggle i.is-on::after {
  transform: translateX(16px);
  background: #f8fafc;
}

.agent-docker-protocol-card__pending {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  min-height: 48px;
  padding: 12px;
  border: 1px dashed rgba(245, 158, 11, 0.56);
  border-radius: 8px;
  background: rgba(245, 158, 11, 0.08);
}

.agent-docker-protocol-card__plug {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 50%;
  color: #f59e0b;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.agent-docker-protocol-card__plug :deep(.v-icon) {
  font-size: 20px;
}

.agent-docker-protocol-card__pending div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.agent-docker-protocol-card__pending strong {
  overflow: hidden;
  color: #f59e0b;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-docker-protocol-card__pending span {
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
  font-weight: 500;
}

@container (max-width: 560px) {
  .agent-docker-protocol-card {
    padding: 0 12px 12px;
  }

  .agent-docker-protocol-card__row {
    grid-template-columns: 1fr;
    gap: 8px;
    padding: 10px;
  }

  .agent-docker-protocol-card__toggle {
    justify-content: flex-start;
  }

  .agent-docker-protocol-card__node span,
  .agent-docker-protocol-card__toggle span {
    font-size: 11px;
  }

  .agent-docker-protocol-card__node strong,
  .agent-docker-protocol-card__toggle strong,
  .agent-docker-protocol-card__pending strong {
    font-size: 12px;
  }

  .agent-docker-protocol-card__toggle i {
    width: 30px;
    height: 16px;
  }

  .agent-docker-protocol-card__toggle i::after {
    width: 10px;
    height: 10px;
  }

  .agent-docker-protocol-card__toggle i.is-on::after {
    transform: translateX(14px);
  }

  .agent-docker-protocol-card__pending {
    grid-template-columns: 1fr;
    justify-items: center;
    gap: 10px;
    padding: 12px;
    text-align: center;
  }

  .agent-docker-protocol-card__pending strong {
    white-space: normal;
  }

  .agent-docker-protocol-card__pending span {
    font-size: 11px;
  }

  .agent-docker-protocol-card__plug {
    width: 36px;
    height: 36px;
  }

  .agent-docker-protocol-card__plug :deep(.v-icon) {
    font-size: 18px;
  }
}
</style>
