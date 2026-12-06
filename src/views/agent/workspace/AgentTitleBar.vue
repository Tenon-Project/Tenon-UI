<template>
  <header class="agent-title-bar" :class="{ 'is-dock': dock, 'is-page': !dock }" @pointerdown="handlePointerDown">
    <div v-if="dock" class="agent-title-bar__brand">
      <v-icon icon="mdi-robot-outline" />
      <div>
        <strong>{{ title }}</strong>
        <span v-if="subtitle">{{ subtitle }}</span>
      </div>
    </div>
    <div v-else class="agent-title-bar__spacer" />

    <div v-if="dock" class="agent-title-bar__status">
      <span class="agent-title-bar__dot" :class="`is-${connection}`" />
      <span>{{ connectionLabel }}</span>
    </div>

    <div class="agent-title-bar__actions">
      <v-btn
        icon="mdi-menu"
        variant="text"
        size="small"
        class="agent-icon-btn"
        :aria-label="t('agent.workspace.titleBar.openSidebar')"
        @click.stop="$emit('toggle-sidebar')"
      />
      <v-btn
        icon="mdi-tune-variant"
        variant="text"
        size="small"
        class="agent-icon-btn"
        :aria-label="t('agent.workspace.titleBar.openContext')"
        @click.stop="$emit('toggle-context')"
      />
      <v-btn
        v-if="dock"
        icon="mdi-minus"
        variant="text"
        size="small"
        class="agent-icon-btn"
        :aria-label="t('agent.workspace.titleBar.minimize')"
        @click="$emit('minimize')"
      />
      <v-btn
        v-if="dock"
        icon="mdi-checkbox-blank-outline"
        variant="text"
        size="small"
        class="agent-icon-btn"
        :aria-label="t('agent.workspace.titleBar.maximize')"
        @click="$emit('toggle-fullscreen')"
      />
      <v-btn
        v-if="dock"
        icon="mdi-close"
        variant="text"
        size="small"
        class="agent-icon-btn"
        :aria-label="t('agent.workspace.titleBar.close')"
        @click="$emit('close')"
      />
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentConnectionState, AgentSession } from '../types/session.ts'

const props = withDefaults(defineProps<{
  session?: AgentSession | null
  connection?: AgentConnectionState
  dock?: boolean
}>(), {
  session: null,
  connection: 'idle',
  dock: false,
})

const emit = defineEmits<{
  'drag-start': [event: PointerEvent]
  'toggle-sidebar': []
  'toggle-context': []
  minimize: []
  'toggle-fullscreen': []
  close: []
}>()

const { t } = useI18n()

const title = computed(() => props.session?.title || t('agent.workspace.titleBar.noSession'))
/**
 * 副标题只在有会话时出现。
 *
 * 没有会话时标题已经写着「未选择会话」，副标题再重复一遍是噪音；
 * 有会话时只显示时间，不再叠一句「当前会话」。
 */
const subtitle = computed(() => {
  if (!props.session) return ''
  const raw = props.session.updated_at || props.session.created_at
  if (!raw) return ''
  const date = new Date(raw)
  return Number.isNaN(date.getTime())
    ? ''
    : t('agent.workspace.titleBar.updatedAt', { time: date.toLocaleString() })
})
const connectionLabel = computed(() => {
  const keys: Record<string, string> = {
    idle: 'idle',
    connecting: 'connecting',
    open: 'open',
    reconnecting: 'reconnecting',
    closed: 'closed',
    failed: 'failed',
  }
  const key = keys[props.connection]
  return key ? t(`agent.workspace.connection.${key}`) : t('agent.workspace.connection.idle')
})

function handlePointerDown(event: PointerEvent) {
  const target = event.target
  if (target instanceof HTMLElement && target.closest('button, input, textarea, select, a, [role="button"]')) {
    return
  }
  emit('drag-start', event)
}
</script>

<style scoped>
.agent-title-bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 12px;
  align-items: center;
  min-height: 52px;
  padding: 8px 10px 8px 14px;
  border-bottom: 1px solid var(--agent-border);
  background: var(--agent-bg-raised);
  cursor: grab;
  user-select: none;
}

/* 工作台模式下由宿主提供页面标题，这里只承担窗口/面板控制职责。 */
.agent-title-bar.is-page {
  grid-template-columns: minmax(0, 1fr) auto;
}

.agent-title-bar:active {
  cursor: grabbing;
}

.agent-title-bar__brand {
  display: flex;
  gap: 10px;
  align-items: center;
  min-width: 0;
  color: var(--agent-text);
}

.agent-title-bar__brand > div {
  display: grid;
  min-width: 0;
}

.agent-title-bar__brand strong,
.agent-title-bar__brand span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-title-bar__brand strong {
  font-size: 13px;
  font-weight: 600;
}

.agent-title-bar__brand span,
.agent-title-bar__status {
  color: var(--agent-muted);
  font-size: 12px;
}

.agent-title-bar__status {
  display: inline-flex;
  gap: 7px;
  align-items: center;
}

.agent-title-bar__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--agent-muted);
}

.agent-title-bar__dot.is-open { background: var(--agent-success); }
.agent-title-bar__dot.is-connecting,
.agent-title-bar__dot.is-reconnecting { background: var(--agent-running); }
.agent-title-bar__dot.is-failed { background: var(--agent-error); }

.agent-title-bar__actions {
  display: flex;
  gap: 2px;
  cursor: default;
}

.agent-icon-btn {
  width: 32px;
  height: 32px;
  min-width: 32px;
}

@media (max-width: 720px) {
  .agent-title-bar {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .agent-title-bar__status {
    display: none;
  }
}
</style>
