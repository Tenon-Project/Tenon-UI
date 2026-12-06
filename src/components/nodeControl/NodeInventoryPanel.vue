<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import {
  collectNodeInventoryApi,
  getNodeInventoryApi,
  getNodeInventoryHistorySnapshotApi,
  listNodeInventoryHistoryApi,
  type NodeInventoryHistoryItem,
  type NodeInventorySnapshot,
} from '@/shared/api/node_manager'
import { acceleratorBackendLabel, acceleratorLabel, acceleratorVendorSummary } from '@/shared/utils/acceleratorDisplay'
import NodeGpuHealthPanel from './NodeGpuHealthPanel.vue'

const props = defineProps<{ nodeUuid: string; online: boolean }>()
const { t } = useI18n()

const snapshot = ref<NodeInventorySnapshot | null>(null)
const loading = shallowRef(false)
const collecting = shallowRef(false)
const history = ref<NodeInventoryHistoryItem[]>([])

function formatBytes(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return ''
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let amount = value
  let unit = 0
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024
    unit += 1
  }
  return `${amount >= 10 || unit === 0 ? Math.round(amount) : amount.toFixed(1)} ${units[unit]}`
}

function compactItems(value: unknown, limit = 3) {
  if (!Array.isArray(value) || !value.length) return ''
  const items = value.slice(0, limit).map(item => typeof item === 'string' ? item : item && typeof item === 'object' ? String((item as { name?: unknown; mountpoint?: unknown }).name ?? (item as { mountpoint?: unknown }).mountpoint ?? '') : '').filter(Boolean)
  return `${items.join('、')}${value.length > limit ? ` 等 ${value.length} 项` : ''}`
}

const inventoryRows = computed(() => {
  const inventory = snapshot.value?.inventory || {}
  const cpu = inventory.cpu as { model?: unknown; physical_count?: unknown; logical_count?: unknown } | undefined
  const gpus = inventory.gpus as unknown[] | undefined
  const disks = inventory.disks as Array<{ mountpoint?: unknown; total_bytes?: unknown }> | undefined
  const runtime = inventory.container_runtime as { name?: unknown; version?: unknown } | undefined
  const security = inventory.security_capabilities as { panel_tls?: unknown; require_mtls?: unknown; signed_actions?: unknown } | undefined
  const cpuSummary = cpu && typeof cpu === 'object'
    ? `${typeof cpu.model === 'string' && cpu.model ? cpu.model : '未识别'} · ${typeof cpu.physical_count === 'number' ? cpu.physical_count : 0} 核 / ${typeof cpu.logical_count === 'number' ? cpu.logical_count : 0} 线程`
    : ''
  const diskSummary = Array.isArray(disks) && disks.length
    ? disks.slice(0, 3).map(item => `${typeof item.mountpoint === 'string' ? item.mountpoint : '?'} ${formatBytes(item.total_bytes)}`).join('；') + (disks.length > 3 ? `；等 ${disks.length} 项` : '')
    : ''
  const runtimeSummary = runtime && typeof runtime.name === 'string' && runtime.name
    ? `${runtime.name}${typeof runtime.version === 'string' && runtime.version ? ` ${runtime.version}` : ''}`
    : ''
  const securitySummary = security
    ? `TLS ${security.panel_tls ? '已启用' : '未启用'}；mTLS ${security.require_mtls ? '要求' : '未要求'}；签名 ${security.signed_actions ? '已启用' : '未启用'}`
    : ''
  const acceleratorList = Array.isArray(gpus) ? gpus : []
  const acceleratorItems = acceleratorList.length
    ? acceleratorList.slice(0, 3).map(acceleratorLabel).filter(Boolean).join('、') + (acceleratorList.length > 3 ? ` 等 ${acceleratorList.length} 项` : '')
    : ''
  const acceleratorVendors = acceleratorVendorSummary(acceleratorList)
  // 运行时栈与工具链版本决定该设备能否跑对应框架，缺失时整行省略。
  const acceleratorBackends = [...new Set(
    acceleratorList
      .map(item => (item && typeof item === 'object' ? acceleratorBackendLabel((item as { accelerator_backend?: unknown }).accelerator_backend) : ''))
      .filter(Boolean),
  )].join('、')
  const acceleratorSdk = [...new Set(
    acceleratorList
      .map(item => {
        if (!item || typeof item !== 'object') return ''
        const record = item as { sdk_family?: unknown; sdk_version?: unknown }
        const family = typeof record.sdk_family === 'string' ? record.sdk_family.trim() : ''
        const version = typeof record.sdk_version === 'string' ? record.sdk_version.trim() : ''
        if (!family && !version) return ''
        return `${acceleratorBackendLabel(family) || family}${version ? ` ${version}` : ''}`.trim()
      })
      .filter(Boolean),
  )].join('、')
  // 节点升级前后分别上报 memory_total_mib 与 memory_mib，两者都要能读。
  const acceleratorMemory = formatBytes(acceleratorList.reduce((total: number, item) => {
    if (!item || typeof item !== 'object') return total
    const record = item as { memory_total_mib?: unknown; memory_mib?: unknown }
    const value = typeof record.memory_total_mib === 'number' ? record.memory_total_mib : record.memory_mib
    return typeof value === 'number' && Number.isFinite(value) ? total + value * 1024 * 1024 : total
  }, 0))
  return [
    ['主机名', inventory.hostname],
    ['系统', inventory.system],
    ['版本', inventory.release],
    ['内核', inventory.kernel],
    ['架构', inventory.architecture],
    ['CPU', cpuSummary || inventory.cpu_count],
    ['内存', formatBytes(inventory.memory_total_bytes)],
    ['加速器', acceleratorItems],
    ['加速器厂商', acceleratorVendors],
    [t('node.accelerator.fields.memory'), acceleratorMemory],
    [t('node.accelerator.fields.backend'), acceleratorBackends],
    [t('node.accelerator.fields.sdk'), acceleratorSdk],
    ['MIG', inventory.mig_enabled === true ? '已启用' : inventory.mig_enabled === false ? '未启用' : ''],
    ['磁盘', diskSummary],
    ['网络接口', compactItems(inventory.network_interfaces)],
    ['容器运行时', runtimeSummary],
    ['Agent 版本', inventory.agent_version],
    ['时间同步', inventory.time_synchronization_state],
    ['传输安全', securitySummary],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '')
})
const historicalItems = computed(() => history.value.filter(item => !item.is_current))
const maintenanceRelatedChanges = computed(() => history.value.reduce((total, item) => total + item.maintenance_related_changes, 0))

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data
    ? (data as { data?: T }).data || null
    : data as T || null
}

async function refresh() {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    const [snapshotResponse, historyResponse] = await Promise.all([
      getNodeInventoryApi(props.nodeUuid),
      listNodeInventoryHistoryApi(props.nodeUuid),
    ])
    snapshot.value = dataOf<NodeInventorySnapshot>(snapshotResponse)
    history.value = dataOf<{ items?: NodeInventoryHistoryItem[] }>(historyResponse)?.items || []
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取节点资产清单')
  } finally {
    loading.value = false
  }
}

async function collect() {
  if (!props.nodeUuid || !props.online) return
  collecting.value = true
  try {
    await collectNodeInventoryApi(props.nodeUuid, crypto.randomUUID())
    message.showSuccess(null, '资产清单采集已下发')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '资产清单采集提交失败')
  } finally {
    collecting.value = false
  }
}

async function viewHistory(snapshotId: string) {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    snapshot.value = dataOf<NodeInventorySnapshot>(await getNodeInventoryHistorySnapshotApi(props.nodeUuid, snapshotId))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取历史资产快照')
  } finally {
    loading.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <v-card class="node-inventory-panel" variant="tonal">
    <v-card-title class="text-subtitle-1">硬件与系统信息</v-card-title>
    <v-card-text class="node-inventory-panel__body">
      <div class="node-inventory-panel__actions">
        <v-btn v-permission="'node.inventory.collect'" data-testid="inventory-collect" color="primary" :disabled="!online" :loading="collecting" @click="collect">采集清单</v-btn>
        <v-btn data-testid="inventory-refresh" variant="tonal" :loading="loading" @click="refresh">刷新</v-btn>
      </div>
      <v-alert v-if="!online" density="compact" type="warning" variant="tonal">节点离线，不能采集新清单。</v-alert>
      <v-alert v-else-if="snapshot?.status === 'none'" density="compact" type="info" variant="tonal">尚无资产快照。</v-alert>
      <template v-else>
        <div v-if="snapshot?.collected_at" class="node-inventory-panel__meta">采集时间：{{ snapshot.collected_at }}</div>
        <div v-if="history.length" class="node-inventory-panel__meta">历史快照：{{ history.length }}；维护关联差异：{{ maintenanceRelatedChanges }}</div>
        <v-list v-if="historicalItems.length" density="compact"><v-list-item v-for="item in historicalItems" :key="item.snapshot_id" :title="item.collected_at" :subtitle="`${item.change_count} 项变化`"><template #append><v-btn size="small" variant="text" @click="viewHistory(item.snapshot_id)">查看快照</v-btn></template></v-list-item></v-list>
        <div v-if="inventoryRows.length" class="node-inventory-panel__grid">
          <template v-for="row in inventoryRows" :key="row[0]">
            <span>{{ row[0] }}</span><strong>{{ row[1] }}</strong>
          </template>
        </div>
        <v-list v-if="snapshot?.changes?.length" density="compact" class="node-inventory-panel__changes">
          <v-list-item v-for="change in snapshot.changes" :key="change.field" :title="change.field" :subtitle="`${String(change.before?.value ?? '未设置')} -> ${String(change.after?.value ?? '未设置')}`">
            <template #append><v-chip v-if="change.maintenance_context?.maintenance_window_id" color="success" size="small">维护关联</v-chip><v-chip :color="change.severity === 'warning' ? 'warning' : 'info'" size="small">{{ change.severity === 'warning' ? '需关注' : '已记录' }}</v-chip></template>
          </v-list-item>
        </v-list>
      </template>
      <!-- GPU 拓扑与 ECC 健康：与资产清单同源展示，避免另开入口才能看到 -->
      <NodeGpuHealthPanel :node-uuid="nodeUuid" :online="online" />
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-inventory-panel__body { display: grid; gap: 12px; }
.node-inventory-panel__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.node-inventory-panel__meta { color: rgba(var(--v-theme-on-surface), .62); font-size: 12px; }
.node-inventory-panel__grid { display: grid; grid-template-columns: minmax(96px, .35fr) 1fr; gap: 8px 16px; }
.node-inventory-panel__grid span { color: rgba(var(--v-theme-on-surface), .62); }
.node-inventory-panel__grid strong { overflow-wrap: anywhere; }
.node-inventory-panel__changes { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }
</style>
