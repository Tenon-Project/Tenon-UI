<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'

import type { NodeControlConnectionStatus } from '../api/NodeControlClient'
import type { NodeControlBaseInfo } from '../protocol'

const props = withDefaults(defineProps<{
  nodeUuid: string
  baseInfo?: NodeControlBaseInfo | null
  online?: boolean
  connectionStatus?: NodeControlConnectionStatus
  connectionError?: string | null
  reconnectAttempt?: number
}>(), {
  baseInfo: null,
  online: false,
  connectionStatus: 'idle',
  connectionError: null,
  reconnectAttempt: 0,
})

const { t } = useI18n()
const nodeName = computed(() => props.baseInfo?.node_name || props.nodeUuid || '--')
const displayedNodeUuid = computed(() => props.baseInfo?.node_uuid || props.nodeUuid)
const systemInfo = computed(() => props.baseInfo?.node_system_info || null)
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

.node-context__summary {
  display: grid;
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
