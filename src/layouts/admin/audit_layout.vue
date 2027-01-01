<script setup lang="ts">
import { markRaw, onBeforeUnmount, onMounted, provide, ref, watch, computed } from 'vue'
import { useRoute } from 'vue-router'
import bus from 'vue3-eventbus'
import UserSessionLog from "@/components/tables/auditPage/userSessionLog.vue"
import NodeSessionLog from "@/components/tables/auditPage/nodeSessionLog.vue"
import ClusterTaskAudit from "@/components/tables/auditPage/clusterTaskAudit.vue"
import AuditEventList from "@/components/tables/auditPage/AuditEventList.vue"
import operationLog from "@/components/tables/auditPage/operationLog.vue"
import systemLog from "@/components/tables/auditPage/systemLog.vue"
import accessLog from "@/components/tables/auditPage/accessLog.vue"
import fileChangeLog from "@/components/tables/auditPage/fileChangeLog.vue"
import TerminalCommandAudit from "@/components/tables/auditPage/terminalCommandAudit.vue"
import AgentAuditTab from "@/views/agent/AgentAuditTab.vue"
import busConstant from '@/scripts/constant/bus_constant'
import { hasPermission } from '@/shared/session/user'
import { loadPluginVueComponent, listPluginFrontendComponents, invalidatePluginComponentsCatalog, type ComponentMeta } from '@/scripts/plugins/runtimeLoader'
import { createPluginHttpClient } from '@/scripts/plugins/pluginHttpClient'

interface PluginAuditTab extends ComponentMeta {
  value?: string
  component?: any
}

const tab = ref<string>('events')
const route = useRoute()
const pluginAuditTabs = ref<PluginAuditTab[]>([])
const pluginHttpClient = createPluginHttpClient()
let pluginAuditUpdateHandler: (() => void) | null = null
let loadSerial = 0

// Agent 审计读取的是 Agent 会话与工具调用记录，只有具备 Agent 使用权限的
// 用户才有意义；与 `/agent/settings` 的审计 tab 同一口径。
const canViewAgentAudit = computed(() => hasPermission('agent.use'))

provide('httpClient', pluginHttpClient)

function pluginTabTitle(item: PluginAuditTab): string {
  return item.title || item.menu_title || item.component_name || ''
}

async function loadPluginAuditTabs() {
  const serial = ++loadSerial
  try {
    // 共享清单缓存：audit_tab 与 sidebar/global/app_bar 复用同一份按 placement 分桶的请求。
    const items = (await listPluginFrontendComponents('audit_tab'))
      .filter((item) => item.component_type === 'audit_tab')
      .filter((item) => !!item.entry_file && hasPermission(item.required_permission))

    if (serial !== loadSerial) return
    const loaded: PluginAuditTab[] = []
    for (const item of items) {
      try {
        const component = await loadPluginVueComponent(item.plugin_id!, item.entry_file!, item)
        if (serial !== loadSerial) return
        loaded.push({
          ...item,
          value: `plugin:${item.plugin_id}:${item.component_name}`,
          component: markRaw(component),
        })
      } catch (error) {
        if (serial !== loadSerial) return
        console.error(`加载插件审计页签 ${item.plugin_id}/${item.component_name} 失败:`, error)
      }
    }
    if (serial === loadSerial) pluginAuditTabs.value = loaded
  } catch {
    if (serial === loadSerial) pluginAuditTabs.value = []
  }
}

onMounted(() => {
  loadPluginAuditTabs()
  pluginAuditUpdateHandler = () => { invalidatePluginComponentsCatalog(); loadPluginAuditTabs() }
  bus.on(busConstant.UPDATE_PLUGIN_MENU, pluginAuditUpdateHandler)
})

watch(
  () => route.query.tab,
  (value) => {
    if (typeof value === 'string' && value) tab.value = value
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  ++loadSerial
  if (pluginAuditUpdateHandler) bus.off(busConstant.UPDATE_PLUGIN_MENU, pluginAuditUpdateHandler)
})
</script>

<template>
  <div class="h-100">
    <v-tabs
      v-model="tab"
      class="audit-layout__tabs"
      color="primary"
      show-arrows
    >
      <v-tab value="events" v-permission="'audit.read'">
        {{ $t('audit.tabs.events') }}
      </v-tab>
      <v-tab value="operation_log" v-permission="'audit.read'">
        {{ $t('audit.tabs.operation') }}
      </v-tab>
      <v-tab value="System_log" v-permission="'audit.read'">
        {{ $t('audit.tabs.system') }}
      </v-tab>
      <v-tab value="Access_log" v-permission="'audit.read'">
        {{ $t('audit.tabs.access') }}
      </v-tab>
      <v-tab value="File_change_log" v-permission="'audit.read'">
        {{ $t('audit.tabs.fileChange') }}
      </v-tab>
      <v-tab value="User_Session_log" v-permission="'audit.read'">
        {{ $t('audit.tabs.userSession') }}
      </v-tab>
      <v-tab value="Node_Session_log" v-permission="'audit.read'">
        {{ $t('audit.tabs.nodeSession') }}
      </v-tab>
      <v-tab value="cluster_task_audit" v-permission="['audit.read', 'cluster.task.manage']">
        {{ $t('audit.tabs.clusterTask') }}
      </v-tab>
      <v-tab value="Terminal_Command_audit" v-permission="'audit.read'">
        {{ $t('audit.tabs.terminalCommand') }}
      </v-tab>
      <!-- Agent 运行时是宿主能力，审计入口由宿主声明，不再经插件清单下发。 -->
      <v-tab
        v-if="canViewAgentAudit"
        value="Agent_audit"
        v-permission="'audit.read'"
      >
        {{ $t('agent.config.audit.title') }}
      </v-tab>
      <v-tab
        v-for="pluginTab in pluginAuditTabs"
        :key="pluginTab.value"
        :value="pluginTab.value"
      >
        <v-icon v-if="pluginTab.icon || pluginTab.menu_icon" :icon="pluginTab.icon || pluginTab.menu_icon" start />
        {{ pluginTabTitle(pluginTab) }}
      </v-tab>
    </v-tabs>
    <div class="pa-4 h-100">
      <v-window v-model="tab">
        <v-window-item value="events" v-permission="'audit.read'">
          <AuditEventList/>
        </v-window-item>
        <v-window-item value="operation_log" v-permission="'audit.read'">
          <operation-log/>
        </v-window-item>
        <v-window-item value="System_log" v-permission="'audit.read'">
          <system-log/>
        </v-window-item>
        <v-window-item value="Access_log" v-permission="'audit.read'">
          <access-log/>
        </v-window-item>
        <v-window-item value="File_change_log" v-permission="'audit.read'">
          <file-change-log/>
        </v-window-item>
        <v-window-item value="User_Session_log" v-permission="'audit.read'">
          <user-session-log/>
        </v-window-item>
        <v-window-item value="Node_Session_log" v-permission="'audit.read'">
          <node-session-log/>
        </v-window-item>
        <v-window-item value="cluster_task_audit" v-permission="['audit.read', 'cluster.task.manage']">
          <cluster-task-audit/>
        </v-window-item>
        <v-window-item value="Terminal_Command_audit" v-permission="'audit.read'">
          <terminal-command-audit/>
        </v-window-item>
        <v-window-item v-if="canViewAgentAudit" value="Agent_audit">
          <AgentAuditTab />
        </v-window-item>
        <v-window-item
          v-for="pluginTab in pluginAuditTabs"
          :key="pluginTab.value"
          :value="pluginTab.value"
        >
          <component
            :is="pluginTab.component"
            :plugin-id="pluginTab.plugin_id"
            v-bind="pluginTab.props || {}"
          />
        </v-window-item>
      </v-window>
    </div>
  
</div>
</template>

<style scoped>
.audit-layout__tabs {
  border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
}

.audit-layout__tabs :deep(.v-tab) {
  min-width: 0;
  padding-inline: 12px;
  font-size: 13px;
}
</style>
