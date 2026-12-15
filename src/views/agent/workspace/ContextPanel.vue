<template>
  <aside class="agent-context-panel">
    <button
      v-if="closable"
      type="button"
      class="agent-context-panel__close"
      :aria-label="t('agent.workspace.contextPanel.close')"
      @click="$emit('close')"
    >
      <v-icon icon="mdi-close" size="16" />
    </button>

    <section>
      <h3>{{ t('agent.workspace.contextPanel.runStatus') }}</h3>
      <dl>
        <div>
          <dt>{{ t('agent.workspace.contextPanel.mode') }}</dt>
          <dd>{{ modeLabel }}</dd>
        </div>
        <div>
          <dt>{{ t('agent.workspace.contextPanel.connection') }}</dt>
          <dd>{{ connectionLabel }}</dd>
        </div>
        <div>
          <dt>{{ t('agent.workspace.contextPanel.pendingApprovals') }}</dt>
          <dd>{{ pendingApprovals.length }}</dd>
        </div>
      </dl>
    </section>

    <section class="agent-context-panel__workspace">
      <div class="agent-context-panel__workspace-head">
        <h3>{{ t('agent.workspace.contextPanel.workspace') }}</h3>
        <button
          v-if="workspaceFiles.length"
          type="button"
          class="agent-context-panel__text-btn"
          :disabled="workspaceBusy"
          @click="$emit('clear-workspace')"
        >
          {{ t('agent.workspace.contextPanel.clearWorkspace') }}
        </button>
      </div>

      <p v-if="workspaceLoading" class="agent-context-panel__hint">
        {{ t('agent.workspace.contextPanel.workspaceLoading') }}
      </p>
      <p v-else-if="!workspaceFiles.length" class="agent-context-panel__hint">
        {{ t('agent.workspace.contextPanel.workspaceEmpty') }}
      </p>
      <ul v-else class="agent-context-panel__files">
        <li v-for="file in workspaceFiles" :key="file.artifact_id">
          <span class="agent-context-panel__file-name" :title="file.name">{{ file.name }}</span>
          <span class="agent-context-panel__file-meta">{{ formatSize(file.size_bytes) }}</span>
          <button
            type="button"
            class="agent-context-panel__text-btn"
            :disabled="workspaceBusy"
            :aria-label="t('agent.workspace.contextPanel.removeFile', { name: file.name })"
            @click="$emit('remove-workspace-file', file.artifact_id)"
          >
            <v-icon icon="mdi-close" size="13" />
          </button>
        </li>
      </ul>
    </section>

    <section v-if="inspectedTask?.task_id">
      <h3>{{ t('agent.workspace.contextPanel.taskDetail') }}</h3>
      <dl>
        <div>
          <dt>{{ t('agent.workspace.contextPanel.task') }}</dt>
          <dd>{{ inspectedTask.task_id }}</dd>
        </div>
        <div>
          <dt>{{ t('agent.workspace.contextPanel.status') }}</dt>
          <dd>{{ taskStatusLabel }}</dd>
        </div>
        <div v-if="inspectedTask.agent_name">
          <dt>{{ t('agent.workspace.contextPanel.type') }}</dt>
          <dd>{{ inspectedTask.agent_name }}</dd>
        </div>
      </dl>
      <p v-if="inspectedTask.description">{{ inspectedTask.description }}</p>
      <pre v-if="taskDetailText" class="agent-context-panel__task-output">{{ taskDetailText }}</pre>
    </section>

    <section>
      <h3>{{ t('agent.workspace.contextPanel.approvalMemory') }}</h3>
      <div v-if="approvalEntries.length" class="agent-context-panel__list">
        <button
          v-for="entry in approvalEntries"
          :key="entry"
          type="button"
          :title="t('agent.workspace.contextPanel.removeApprovalMemory', { key: entry })"
          @click="$emit('revoke-approval-memory', entry)"
        >
          <span>{{ entry }}</span>
          <v-icon icon="mdi-close" size="13" />
        </button>
      </div>
      <p v-else>{{ t('agent.workspace.contextPanel.noApprovalMemory') }}</p>
    </section>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ApprovalRequestEvent } from '../types/events.ts'
import type { AgentToolActionResult } from '../types/api.ts'
import type { WorkspaceFile } from '../types/api.ts'
import type { AgentConnectionState, AgentSessionMode } from '../types/session.ts'

const props = withDefaults(defineProps<{
  mode?: AgentSessionMode
  connection?: AgentConnectionState
  pendingApprovals?: ApprovalRequestEvent[]
  approvalEntries?: string[]
  inspectedTask?: AgentToolActionResult | null
  /** 窄屏浮层形态下显示关闭按钮，给用户明确的退出路径。 */
  closable?: boolean
  /** 当前会话的临时文件。 */
  workspaceFiles?: WorkspaceFile[]
  workspaceLoading?: boolean
  workspaceBusy?: boolean
}>(), {
  mode: 'build',
  connection: 'idle',
  pendingApprovals: () => [],
  approvalEntries: () => [],
  inspectedTask: null,
  closable: false,
  workspaceFiles: () => [],
  workspaceLoading: false,
  workspaceBusy: false,
})

defineEmits<{
  'revoke-approval-memory': [key: string]
  close: []
  'clear-workspace': []
  'remove-workspace-file': [artifactId: string]
}>()

const { t } = useI18n()

const modeLabel = computed(() => t(`agent.workspace.mode.${props.mode === 'plan' ? 'plan' : 'build'}`))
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
const taskStatusLabel = computed(() => {
  const status = String(props.inspectedTask?.status || '')
  const known = ['pending', 'running', 'completed', 'failed', 'cancelled', 'removed']
  if (known.includes(status)) return t(`agent.task.status.${status}`)
  return status || '-'
})
/** 把字节数格式化成用户能快速判断的尺寸。 */
function formatSize(value: number) {
  const bytes = Number(value || 0)
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const taskDetailText = computed(() => {
  const result = props.inspectedTask?.result
  const error = props.inspectedTask?.error
  if (typeof result === 'string' && result.trim()) return result.trim()
  if (result && typeof result === 'object') return JSON.stringify(result, null, 2)
  return typeof error === 'string' ? error.trim() : ''
})
</script>

<style scoped>
.agent-context-panel {
  position: relative;
  display: grid;
  align-content: start;
  gap: 16px;
  /* 填满父级给出的高度：宽屏是网格列，移动端是底部抽屉（高度由 inset 决定）。 */
  height: 100%;
  min-height: 0;
  max-height: 100%;
  padding: 14px;
  overflow: auto;
  border-left: 1px solid var(--agent-border);
  background: var(--agent-bg-raised);
}

.agent-context-panel__close {
  position: absolute;
  top: 8px;
  right: 8px;
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 6px;
  background: var(--agent-bg-subtle);
  color: var(--agent-muted);
  cursor: pointer;
}

.agent-context-panel__close:hover {
  color: var(--agent-text);
  background: var(--agent-panel);
}

.agent-context-panel section {
  display: grid;
  gap: 8px;
}

.agent-context-panel h3 {
  margin: 0;
  color: var(--agent-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.agent-context-panel dl {
  display: grid;
  gap: 2px;
  margin: 0;
}

.agent-context-panel dl > div {
  display: flex;
  gap: 12px;
  align-items: baseline;
  justify-content: space-between;
  min-height: 28px;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--agent-bg-subtle);
}

.agent-context-panel dt,
.agent-context-panel p,
.agent-context-panel li {
  margin: 0;
  color: var(--agent-muted);
  font-size: 12px;
}

.agent-context-panel dd {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: var(--agent-text);
  font-size: 12px;
  font-weight: 500;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-context-panel ul {
  display: grid;
  gap: 4px;
  margin: 0;
  padding-left: 16px;
}

.agent-context-panel__list {
  display: grid;
  gap: 4px;
}

.agent-context-panel__list button {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 16px;
  gap: 6px;
  align-items: center;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: var(--agent-bg-subtle);
  color: var(--agent-muted);
  font-size: 12px;
  text-align: left;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.agent-context-panel__list button:hover {
  background: var(--agent-panel);
  color: var(--agent-text);
}

.agent-context-panel__list span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-context-panel__workspace-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.agent-context-panel__text-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--agent-accent);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}

.agent-context-panel__text-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.agent-context-panel__hint {
  margin: 0;
  color: var(--agent-muted);
  font-size: 12px;
}

.agent-context-panel__files {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.agent-context-panel__files li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 16px;
  gap: 6px;
  align-items: center;
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--agent-bg-subtle);
}

.agent-context-panel__file-name {
  overflow: hidden;
  color: var(--agent-text);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-context-panel__file-meta {
  color: var(--agent-muted);
  font-size: 11px;
  white-space: nowrap;
}

.agent-context-panel__task-output {
  max-height: 200px;
  margin: 0;
  overflow: auto;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--agent-pre-bg);
  color: var(--agent-text);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 1024px) {
  .agent-context-panel {
    border-left: 1px solid var(--agent-border);
    background: var(--agent-bg-raised);
  }
}
</style>
