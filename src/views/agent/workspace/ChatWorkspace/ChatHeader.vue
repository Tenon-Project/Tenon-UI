<template>
  <header class="chat-workspace-header">
    <div v-if="!hideTitle" class="chat-workspace-header__titles">
      <strong>{{ session?.title || t('agent.workspace.header.noSession') }}</strong>
      <span v-if="metaLabel">{{ metaLabel }}</span>
    </div>
    <div v-else-if="metaLabel" class="chat-workspace-header__titles">
      <span>{{ metaLabel }}</span>
    </div>
    <div class="chat-workspace-header__actions">
      <v-btn
        v-if="compact"
        icon="mdi-menu"
        variant="text"
        size="small"
        class="chat-workspace-header__btn"
        :class="{ 'is-active': sidebarVisible }"
        :aria-label="t('agent.workspace.header.sidebar')"
        @click="$emit('toggle-sidebar')"
      />
      <v-btn
        icon="mdi-refresh"
        variant="text"
        size="small"
        class="chat-workspace-header__btn"
        :aria-label="t('agent.workspace.header.refresh')"
        @click="$emit('refresh')"
      />
      <v-btn
        v-if="compact"
        icon="mdi-tune-variant"
        variant="text"
        size="small"
        class="chat-workspace-header__btn"
        :class="{ 'is-active': contextVisible }"
        :aria-label="t('agent.workspace.header.context')"
        @click="$emit('toggle-context')"
      />
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentConnectionState, AgentSession, AgentSessionMode } from '../../types/session.ts'

const props = withDefaults(defineProps<{
  session?: AgentSession | null
  mode?: AgentSessionMode
  connection?: AgentConnectionState
  compact?: boolean
  sidebarVisible?: boolean
  contextVisible?: boolean
  /** 窗口标题栏已展示会话名时，头部只保留模式/时间。 */
  hideTitle?: boolean
}>(), {
  session: null,
  mode: 'build',
  connection: 'idle',
  compact: false,
  sidebarVisible: true,
  contextVisible: true,
  hideTitle: false,
})

defineEmits<{
  refresh: []
  'toggle-sidebar': []
  'toggle-context': []
}>()

const { t } = useI18n()

/**
 * 标题下的副文本。
 *
 * 只在没有会话时给一句引导；有会话时不显示任何副文本——
 * 模式在输入区的选择器里已经可见，更新时间对决策没有价值，
 * 重复一遍只是噪音（布局本身已经说明了结构）。
 */
const metaLabel = computed(() => (
  props.session ? '' : t('agent.workspace.header.sessionHint')
))
</script>

<style scoped>
.chat-workspace-header {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  min-height: 48px;
  padding: 6px 8px 6px 16px;
  border-bottom: 1px solid var(--agent-border);
  background: var(--agent-bg-raised);
}

.chat-workspace-header__titles {
  display: grid;
  gap: 1px;
  min-width: 0;
}

.chat-workspace-header strong,
.chat-workspace-header span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-workspace-header strong {
  font-size: 13px;
  font-weight: 600;
}

.chat-workspace-header span {
  color: var(--agent-muted);
  font-size: 11px;
}

.chat-workspace-header__actions {
  display: flex;
  gap: 2px;
  align-items: center;
  flex-shrink: 0;
}

.chat-workspace-header__btn {
  width: 30px;
  height: 30px;
  min-width: 30px;
  color: var(--agent-muted);
}

.chat-workspace-header__btn.is-active {
  color: var(--agent-accent);
}

@media (max-width: 560px) {
  .chat-workspace-header {
    padding-left: 12px;
  }
}
</style>
