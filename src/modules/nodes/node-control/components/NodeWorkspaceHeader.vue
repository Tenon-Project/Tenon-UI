<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import nodeManagerApi from '@/shared/api/node_manager'
import { formatAgentVersion, stripAgentVersionPrefix } from '@/shared/utils/agentVersion'

import type { NodeControlConnectionStatus } from '../api/NodeControlClient'
import type { NodeControlBaseInfo } from '../protocol'

const props = withDefaults(defineProps<{
  nodeUuid: string
  baseInfo?: NodeControlBaseInfo | null
  online?: boolean
  connectionStatus?: NodeControlConnectionStatus
  connectionError?: string | null
  reconnectAttempt?: number
  effectivePermissions?: readonly string[] | null
}>(), {
  baseInfo: null,
  online: false,
  connectionStatus: 'idle',
  connectionError: null,
  reconnectAttempt: 0,
  effectivePermissions: null,
})

const emit = defineEmits<{
  (e: 'switch-node', uuid: string): void
  (e: 'open-install'): void
  (e: 'open-upgrade'): void
  (e: 'open-config-guide'): void
  (e: 'power-action', operation: 'reboot' | 'shutdown'): void
  (e: 'edit-node'): void
  (e: 'reset-token'): void
  (e: 'delete-node'): void
}>()

const { t } = useI18n()
const nodeName = computed(() => props.baseInfo?.node_name || props.nodeUuid || '--')
const displayedNodeUuid = computed(() => props.baseInfo?.node_uuid || props.nodeUuid)
const systemInfo = computed(() => props.baseInfo?.node_system_info || null)
const agentVersion = computed(() => formatAgentVersion(props.baseInfo?.agent_version))
const latestAgentVersion = computed(() => stripAgentVersionPrefix(props.baseInfo?.latest_agent_version))
const upgradeAvailable = computed(() => Boolean(props.baseInfo?.upgrade_available))
const maintenanceActive = computed(() => Boolean(props.baseInfo?.maintenance_window?.status))
const maintenanceExpiresAt = computed(() => props.baseInfo?.maintenance_window?.expires_at || null)
const nowMs = ref(Date.now())
let maintenanceTimer: ReturnType<typeof setInterval> | null = null

function stopMaintenanceTimer() {
  if (maintenanceTimer !== null) {
    clearInterval(maintenanceTimer)
    maintenanceTimer = null
  }
}

watch(
  () => maintenanceActive.value && Boolean(maintenanceExpiresAt.value),
  (shouldTick) => {
    stopMaintenanceTimer()
    if (shouldTick) {
      nowMs.value = Date.now()
      maintenanceTimer = setInterval(() => {
        nowMs.value = Date.now()
      }, 30_000)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  stopMaintenanceTimer()
})

const maintenanceRemaining = computed(() => {
  if (!maintenanceActive.value || !maintenanceExpiresAt.value) return ''
  const targetMs = Date.parse(maintenanceExpiresAt.value)
  if (!Number.isFinite(targetMs)) return ''
  const diffMs = targetMs - nowMs.value
  if (diffMs <= 0) return ''
  const totalMinutes = Math.floor(diffMs / 60_000)
  if (totalMinutes < 1) return '<1m'
  const days = Math.floor(totalMinutes / (24 * 60))
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
  return `${minutes}m`
})

const deleteState = computed(() => props.baseInfo?.delete_state || 'active')

const permSet = computed(() => new Set(props.effectivePermissions || []))
const hasPerm = (code: string) => permSet.value.has('*') || permSet.value.has(code)
const canReboot = computed(() => props.online && (hasPerm('node.power.reboot') || hasPerm('node.power')))
const canShutdown = computed(() => props.online && (hasPerm('node.power.shutdown') || hasPerm('node.power')))
const canPower = computed(() => canReboot.value || canShutdown.value)
const canViewConfigGuide = computed(() => hasPerm('node.view') || hasPerm('node.edit') || hasPerm('node.credential.reset'))
const canEdit = computed(() => hasPerm('node.edit'))
const canResetToken = computed(() => hasPerm('node.credential.reset') || hasPerm('node.edit'))
const canDelete = computed(() => hasPerm('node.delete') || hasPerm('node.edit'))
const hasAnyAction = computed(() => canViewConfigGuide.value || canEdit.value || canResetToken.value || canDelete.value)

// 节点快捷切换
const switchMenuOpen = ref(false)
const switchSearch = ref('')
const switchOptions = ref<Array<{ uuid: string; name: string; online?: boolean }>>([])
const switchLoading = ref(false)

async function loadSwitchNodes() {
  if (typeof nodeManagerApi?.get_base_node_list !== 'function') return
  switchLoading.value = true
  try {
    const res = await nodeManagerApi.get_base_node_list(switchSearch.value.trim(), 1, 20) as { data?: { list?: Array<{ uuid?: string; name?: string; online?: boolean }> } }
    const list = Array.isArray(res?.data?.list) ? res.data.list : []
    switchOptions.value = list
      .filter((item) => item?.uuid)
      .map((item) => ({ uuid: String(item.uuid), name: String(item.name || item.uuid), online: Boolean(item.online) }))
  } catch {
    switchOptions.value = []
  } finally {
    switchLoading.value = false
  }
}

function selectSwitchNode(uuid: string) {
  switchMenuOpen.value = false
  if (uuid && uuid !== props.nodeUuid) {
    emit('switch-node', uuid)
  }
}
const connectionColor = computed(() => {
  if (props.connectionStatus === 'connected') return props.online ? 'success' : 'warning'
  if (props.connectionStatus === 'error') return 'error'
  if (props.connectionStatus === 'reconnecting' || props.connectionStatus === 'connecting') return 'info'
  return 'default'
})
const connectionLabel = computed(() => {
  if (props.connectionStatus === 'connected') {
    return t(props.online ? 'node.control.summary.online' : 'node.control.summary.offline')
  }
  // 传输层错误原文来自客户端内部（英文诊断串），这里统一换成用户可读文案，
  // 具体技术细节保留在控制台日志与重连计数里。
  if (props.connectionStatus === 'error') return t('node.control.summary.connectionFailed')
  if (props.connectionStatus === 'reconnecting' || props.connectionStatus === 'connecting') {
    return t('node.control.summary.connecting')
  }
  return t('node.control.summary.offline')
})
/**
 * 连接异常的补充细节，仅在异常时非空。
 *
 * 重试次数与技术错误放在徽标 tooltip 里：这些信息对排查有用，但不该
 * 占用独立的横向提示带——那会把面板内容往下挤。
 */
const connectionDetail = computed(() => {
  if (props.connectionStatus === 'connected' || props.connectionStatus === 'idle') return ''
  const parts: string[] = []
  if (props.connectionStatus === 'error' && props.connectionError) parts.push(props.connectionError)
  if (props.reconnectAttempt > 0) parts.push(t('node.control.summary.reconnectAttempt', { count: props.reconnectAttempt }))
  return parts.join(' · ')
})

const summaryItems = computed(() => [
  { icon: 'mdi-server-outline', label: t('node.control.info.hostname'), value: systemInfo.value?.hostname || '--' },
  {
    icon: 'mdi-lan',
    label: t('node.control.info.group'),
    value: props.baseInfo?.node_group || t('node.control.summary.noGroup'),
    to: props.baseInfo?.node_group_id
      ? { name: 'clusterWorkspaceOverview', query: { group_id: String(props.baseInfo.node_group_id) } }
      : null,
  },
  { icon: 'mdi-chip', label: t('node.control.info.architecture'), value: systemInfo.value?.cpu_architecture || '--' },
  { icon: 'mdi-monitor', label: t('node.control.info.osType'), value: systemInfo.value?.system_type || '--' },
])
async function copyNodeUuid() {
  if (!displayedNodeUuid.value) return

  try {
    await navigator.clipboard.writeText(displayedNodeUuid.value)
    message.showSuccess(null, t('node.list.messages.uuidCopied'))
  } catch {
    message.showWarning(null, t('node.list.messages.copyFailed'))
  }
}
</script>

<template>
  <header class="node-context">
    <div class="node-context__identity">
      <span class="node-context__icon" aria-hidden="true">
        <v-icon icon="mdi-server-network" />
      </span>
      <div class="node-context__identity-body">
        <div class="node-context__title-row">
          <h2>{{ nodeName }}</h2>
          <v-menu
            v-if="effectivePermissions !== null"
            v-model="switchMenuOpen"
            :close-on-content-click="false"
            location="bottom start"
            @update:model-value="(open) => { if (open) void loadSwitchNodes() }"
          >
            <template #activator="{ props: menuProps }">
              <v-btn
                v-bind="menuProps"
                data-testid="node-quick-switcher"
                icon="mdi-swap-horizontal"
                size="x-small"
                variant="text"
                :title="$t('node.control.header.switchNode')"
                :aria-label="$t('node.control.header.switchNode')"
              />
            </template>
            <v-card width="280" class="pa-2">
              <v-text-field
                v-model="switchSearch"
                density="compact"
                variant="outlined"
                hide-details
                clearable
                prepend-inner-icon="mdi-magnify"
                :placeholder="$t('node.control.header.switchPlaceholder')"
                @update:model-value="loadSwitchNodes"
              />
              <v-progress-linear v-if="switchLoading" indeterminate color="primary" class="mt-2" />
              <v-list density="compact" max-height="260" class="overflow-y-auto mt-1">
                <v-list-item
                  v-for="item in switchOptions"
                  :key="item.uuid"
                  :active="item.uuid === nodeUuid"
                  @click="selectSwitchNode(item.uuid)"
                >
                  <v-list-item-title class="text-body-2">{{ item.name }}</v-list-item-title>
                  <template #append>
                    <v-icon size="10" :color="item.online ? 'success' : 'default'" icon="mdi-circle" />
                  </template>
                </v-list-item>
              </v-list>
            </v-card>
          </v-menu>
          <v-tooltip location="bottom" :disabled="!connectionDetail">
            <template #activator="{ props: statusProps }">
              <v-chip
                v-bind="statusProps"
                class="node-context__status"
                :color="connectionColor"
                size="x-small"
                variant="tonal"
              >
                {{ connectionLabel }}
              </v-chip>
            </template>
            <span>{{ connectionDetail }}</span>
          </v-tooltip>
          <v-chip v-if="agentVersion" size="x-small" variant="outlined" class="node-context__status">
            {{ agentVersion }}
          </v-chip>
          <v-chip
            v-if="upgradeAvailable"
            data-testid="header-upgrade-badge"
            size="x-small"
            color="warning"
            variant="tonal"
            prepend-icon="mdi-arrow-up-bold-circle-outline"
            class="node-context__status cursor-pointer"
            @click="emit('open-upgrade')"
          >
            {{ latestAgentVersion ? $t('node.list.version.upgradeAvailable', { version: latestAgentVersion }) : $t('node.list.version.upgradeBadge') }}
          </v-chip>
          <v-chip
            v-if="maintenanceActive"
            data-testid="header-maintenance-badge"
            size="x-small"
            color="warning"
            variant="tonal"
            prepend-icon="mdi-wrench-clock"
            class="node-context__status"
          >
            {{ maintenanceRemaining ? `${$t('node.control.header.maintenanceBadge')} · ${maintenanceRemaining}` : $t('node.control.header.maintenanceBadge') }}
          </v-chip>
          <v-chip v-if="deleteState === 'uninstalling'" size="x-small" color="warning" variant="tonal" class="node-context__status">
            {{ $t('node.list.deleteState.uninstalling') }}
          </v-chip>
          <v-chip v-else-if="deleteState === 'uninstall_failed'" size="x-small" color="error" variant="tonal" class="node-context__status">
            {{ $t('node.list.deleteState.uninstallFailed') }}
          </v-chip>
        </div>
        <div class="node-context__identity-meta">
          <span class="node-context__uuid">
            <code>{{ displayedNodeUuid }}</code>
            <v-tooltip location="bottom">
              <template #activator="{ props: tooltipProps }">
                <v-btn
                  v-bind="tooltipProps"
                  data-testid="node-uuid-copy"
                  :aria-label="$t('node.list.tooltips.copyToClipboard')"
                  :title="$t('node.list.tooltips.copyToClipboard')"
                  icon="mdi-content-copy"
                  size="x-small"
                  variant="text"
                  @click="copyNodeUuid"
                />
              </template>
              <span>{{ $t('node.list.tooltips.copyToClipboard') }}</span>
            </v-tooltip>
          </span>
        </div>
      </div>
    </div>

    <div class="node-context__right">
      <dl class="node-context__summary">
        <div v-for="item in summaryItems" :key="item.label">
          <v-icon :icon="item.icon" size="18" />
          <dt>{{ item.label }}</dt>
          <dd>
            <router-link v-if="item.to" class="node-context__link" :to="item.to">
              {{ item.value }}
            </router-link>
            <span v-else>{{ item.value }}</span>
          </dd>
        </div>
      </dl>

      <div v-if="effectivePermissions !== null && (canPower || hasAnyAction)" class="node-context__actions">
        <v-menu v-if="canPower" location="bottom end">
          <template #activator="{ props: powerProps }">
            <v-btn
              v-bind="powerProps"
              data-testid="header-power-menu"
              size="small"
              variant="tonal"
              color="warning"
              prepend-icon="mdi-power"
            >
              {{ $t('node.control.header.powerMenu') }}
            </v-btn>
          </template>
          <v-list density="compact">
            <v-list-item
              v-if="canReboot"
              data-testid="header-power-reboot"
              prepend-icon="mdi-restart"
              :title="$t('node.control.header.reboot')"
              @click="emit('power-action', 'reboot')"
            />
            <v-list-item
              v-if="canShutdown"
              data-testid="header-power-shutdown"
              prepend-icon="mdi-power-standby"
              class="text-error"
              :title="$t('node.control.header.shutdown')"
              @click="emit('power-action', 'shutdown')"
            />
          </v-list>
        </v-menu>

        <v-menu v-if="hasAnyAction" location="bottom end">
          <template #activator="{ props: moreProps }">
            <v-btn
              v-bind="moreProps"
              data-testid="header-more-menu"
              icon="mdi-dots-vertical"
              size="small"
              variant="text"
              :title="$t('node.control.header.moreActions')"
              :aria-label="$t('node.control.header.moreActions')"
            />
          </template>
          <v-list density="compact">
            <v-list-item
              v-if="canViewConfigGuide"
              data-testid="header-config-guide"
              prepend-icon="mdi-file-cog-outline"
              :title="$t('node.control.header.configGuide')"
              @click="emit('open-config-guide')"
            />
            <v-list-item v-if="canEdit" prepend-icon="mdi-pencil-outline" :title="$t('node.control.header.editNode')" @click="emit('edit-node')" />
            <v-list-item v-if="canResetToken" prepend-icon="mdi-key-variant" :title="$t('node.control.header.resetToken')" @click="emit('reset-token')" />
            <v-list-item v-if="canDelete" prepend-icon="mdi-delete-outline" class="text-error" :title="$t('node.control.header.deleteNode')" @click="emit('delete-node')" />
          </v-list>
        </v-menu>
      </div>
    </div>
  </header>
</template>

<style scoped>
.node-context {
  display: grid;
  /*
   * 两列都允许收缩到容器宽度以下：固定 240px/460px 的下限在窄窗口会撑出
   * 横向滚动条（UUID 长串尤其明显），这里用 min() 把下限绑到可用宽度。
   */
  grid-template-columns: minmax(min(240px, 100%), 0.85fr) minmax(min(440px, 100%), 1.35fr);
  align-items: center;
  gap: 18px;
  padding: 14px 18px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
}

.node-context__identity,
.node-context__title-row,
.node-context__identity-meta {
  display: flex;
  align-items: center;
}

.node-context__identity {
  min-width: 0;
  gap: 12px;
}

.node-context__identity-body {
  min-width: 0;
  flex: 1 1 auto;
}

.node-context__title-row {
  gap: 8px;
  min-width: 0;
}

.node-context__status {
  flex: 0 0 auto;
  font-weight: 600;
}

.node-context__icon {
  display: grid;
  flex: 0 0 40px;
  width: 40px;
  height: 40px;
  place-items: center;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
}

.node-context__identity h2 {
  margin: 0;
  overflow: hidden;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-context__identity-meta {
  gap: 6px;
  margin-top: 2px;
}

.node-context__uuid {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}

.node-context__identity-meta code {
  min-width: 0;
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-context__uuid :deep(.v-btn) {
  flex: 0 0 auto;
  margin-inline-start: 1px;
}

.node-context__right {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-width: 0;
}

.node-context__actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}

.node-context__summary {
  display: grid;
  flex: 1 1 auto;
  min-width: 0;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
}

.node-context__summary > div {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-content: center;
  column-gap: 8px;
}

.node-context__summary .v-icon {
  grid-row: 1 / 3;
  color: rgb(var(--v-theme-primary));
}

.node-context__summary dt,
.node-context__summary dd {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-context__link {
  color: rgb(var(--v-theme-primary));
  text-decoration: none;
}

.node-context__link:hover,
.node-context__link:focus-visible {
  text-decoration: underline;
}

.node-context__summary dt {
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
}

.node-context__summary dd {
  margin: 2px 0 0;
  font-size: 13px;
  font-weight: 700;
}

@media (max-width: 1100px) {
  .node-context {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .node-context__summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 430px) {
  .node-context {
    padding: 16px;
  }

  .node-context__summary {
    grid-template-columns: 1fr;
  }
}
</style>
