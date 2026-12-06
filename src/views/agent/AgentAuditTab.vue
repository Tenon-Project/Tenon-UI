<template>
  <div class="aui-root aui-audit-tab" :class="{ 'aui-dark': theme.current.value.dark }">
    <AuditLogViewer :api-base="apiBase" />
  </div>
</template>

<script setup lang="ts">
/**
 * 审计页里的 Agent 审计 tab。
 *
 * 由 `layouts/admin/audit_layout.vue` 固定挂载（Agent 运行时属宿主能力，
 * 不再经插件清单下发）。
 */
import { useTheme } from 'vuetify'
import AuditLogViewer from './components/AuditLogViewer.vue'
import { agentApiPath } from '@/shared/api/paths'
import '@/components/agent/assistant-ui/styles.css'
import '@/views/agent/settings.css'

const theme = useTheme()

interface Props {
  /** 接口前缀；默认对齐后端模块清单声明的 `api/agent/`。 */
  apiBase?: string
}

withDefaults(defineProps<Props>(), {
  apiBase: agentApiPath(),
})
</script>

<style scoped>
.aui-audit-tab {
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--aui-foreground);
}

.aui-audit-tab :deep(.aui-settings-panel) {
  max-width: none;
}

@media (max-width: 600px) {
  .aui-audit-tab {
    padding: 14px 12px;
  }
}
</style>