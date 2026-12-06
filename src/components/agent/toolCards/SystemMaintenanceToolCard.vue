<template>
  <ToolCardShell v-bind="shell">
    <section class="agent-system-maintenance-card">
      <div class="agent-system-maintenance-card__row">
        <span>节点</span><strong>{{ nodeUuid }}</strong>
      </div>
      <div class="agent-system-maintenance-card__row">
        <span>维护操作</span><strong>{{ maintenanceOperation }}</strong>
      </div>
      <div v-if="status" class="agent-system-maintenance-card__row">
        <span>状态</span><strong>{{ status }}</strong>
      </div>
      <template v-if="isProfile">
        <div class="agent-system-maintenance-card__row">
          <span>系统资料</span><strong>{{ profileOs }} {{ profileProduct }} {{ profileVersion }}</strong>
        </div>
        <div class="agent-system-maintenance-card__row">
          <span>软件包管理器</span><strong>{{ profilePackageManager || '未检测到受支持的软件包管理器' }}</strong>
        </div>
        <div class="agent-system-maintenance-card__row">
          <span>维护能力</span><strong>{{ profileCapabilities || '未声明维护能力' }}</strong>
        </div>
        <template v-if="profileOs === 'windows'">
          <div class="agent-system-maintenance-card__row">
            <span>Windows Update API</span><strong>{{ windowsUpdateApiSupported ? '可用' : '不可用' }}</strong>
          </div>
          <div class="agent-system-maintenance-card__row">
            <span>Windows Update 服务</span><strong>{{ windowsUpdateServiceState || '未知' }}</strong>
          </div>
          <div class="agent-system-maintenance-card__row">
            <span>更新策略</span><strong>{{ windowsUpdatePolicyState || '未知' }}</strong>
          </div>
          <div class="agent-system-maintenance-card__row">
            <span>WSUS</span><strong>{{ windowsUpdateWsusManaged ? '由 WSUS 管理' : '未检测到 WSUS 管理' }}</strong>
          </div>
        </template>
      </template>
      <div v-if="message" class="agent-system-maintenance-card__message">{{ message }}</div>
    </section>
    <template v-if="operationId" #footer>
      <button type="button" class="agent-system-maintenance-card__inspect" @click="emitInspect">
        <v-icon icon="mdi-clipboard-text-clock-outline" /> 查看维护任务
      </button>
    </template>
  </ToolCardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ToolCardShell from './ToolCardShell.vue'
import { toolCardAction } from './toolCardActions.ts'

type ToolCardData = Record<string, any>
const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{ action: [payload: Record<string, any>] }>()
const record = computed(() => props.tool.resultRecord || props.tool.result || {})
const args = computed(() => props.tool.args || {})
const nodeUuid = computed(() => String(record.value.node_uuid || args.value.node_uuid || '-'))
const maintenanceOperation = computed(() => String(record.value.operation || args.value.maintenance_operation || props.tool.name || '-'))
const operationId = computed(() => String(record.value.operation_id || ''))
const status = computed(() => String(record.value.status || ''))
const message = computed(() => String(record.value.confirmation_note || record.value.error_message || record.value.message || ''))
const isProfile = computed(() => String(props.tool.name || '') === 'get_system_maintenance_profile')
const profileOs = computed(() => String(record.value.os_family || ''))
const profileProduct = computed(() => String(record.value.product_name || ''))
const profileVersion = computed(() => String(record.value.version || ''))
const profilePackageManager = computed(() => String(record.value.package_manager || ''))
const profileCapabilities = computed(() => Array.isArray(record.value.capabilities) ? record.value.capabilities.map((item: unknown) => String(item)).join('、') : '')
const windowsUpdateApiSupported = computed(() => record.value.windows_update_api_supported === true)
const windowsUpdateServiceState = computed(() => String(record.value.windows_update_service_state || ''))
const windowsUpdatePolicyState = computed(() => String(record.value.windows_update_policy_state || ''))
const windowsUpdateWsusManaged = computed(() => record.value.windows_update_wsus_managed === true)
const shell = computed(() => ({
  title: String(props.tool.title || '系统与软件更新'),
  name: String(props.tool.name || 'system_maintenance'),
  icon: String(props.tool.icon || 'mdi-update'),
  status: props.tool.status || 'completed',
  statusLabel: props.tool.statusLabel || (props.tool.status === 'failed' ? '执行失败' : '已完成'),
  tone: props.tool.tone || (props.tool.status === 'failed' ? 'failed' : 'read'),
  riskLevel: props.tool.riskLevel || '',
  duration: String(props.tool.duration || ''),
}))

function emitInspect() {
  emit('action', toolCardAction(props.tool, 'open-node-maintenance', '查看维护任务', {
    nodeUuid: nodeUuid.value,
    operationId: operationId.value,
  }))
}
</script>

<style scoped>
.agent-system-maintenance-card { display: grid; gap: 1px; margin: 0 14px 12px; overflow: hidden; border-radius: 8px; background: rgba(var(--v-theme-on-surface), .03); }
.agent-system-maintenance-card__row { display: grid; grid-template-columns: minmax(96px, .3fr) 1fr; gap: 8px; padding: 8px 12px; font-size: 12px; }
.agent-system-maintenance-card__row + .agent-system-maintenance-card__row { border-top: 1px solid rgba(var(--v-border-color), .14); }
.agent-system-maintenance-card__row span { color: rgba(var(--v-theme-on-surface), .6); font-weight: 500; }
.agent-system-maintenance-card__row strong { overflow-wrap: anywhere; font-weight: 500; }
.agent-system-maintenance-card__message { padding: 8px 12px; color: var(--agent-warning, #b45309); background: rgba(245, 158, 11, .1); font-size: 12px; }
.agent-system-maintenance-card__inspect { display: inline-flex; align-items: center; gap: 6px; border: 0; padding: 6px 10px; color: rgb(var(--v-theme-primary)); background: transparent; cursor: pointer; font-size: 12px; font-weight: 500; }
</style>
