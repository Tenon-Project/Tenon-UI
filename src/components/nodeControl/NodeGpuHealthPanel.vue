<script setup lang="ts">
/**
 * GPU 健康与拓扑面板：ECC 计数、NVLink 拓扑、降频原因与告警状态。
 *
 * 沿用既有资产清单面板的范式——挂载时读取、手动采集、手动刷新，不做任何
 * 周期轮询。健康等级全部由后端派生，这里只负责展示映射，避免阈值在前后端
 * 各写一份而逐渐分叉。
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import message from '@/scripts/utils/message'
import {
  collectNodeGpuHealthApi,
  getNodeGpuHealthApi,
  type GpuHealthDevice,
  type GpuHealthLevel,
  type NodeGpuHealthSnapshot,
} from '@/shared/api/node_manager'
import {
  eccDeltaLabel,
  edgeTier,
  formatEcc,
  healthLevelTone,
  reasonI18nKey,
} from '@/shared/utils/gpuHealth'
import GpuTopologyGraph from './GpuTopologyGraph.vue'

const props = defineProps<{ nodeUuid: string; online: boolean }>()

const { t } = useI18n()

const snapshot = ref<NodeGpuHealthSnapshot | null>(null)
const loading = shallowRef(false)
const collecting = shallowRef(false)
const failed = shallowRef(false)
const topologyView = shallowRef<'graph' | 'matrix'>('graph')
let collectRefreshTimer: ReturnType<typeof setTimeout> | null = null

function clearCollectRefreshTimer() {
  if (collectRefreshTimer !== null) {
    clearTimeout(collectRefreshTimer)
    collectRefreshTimer = null
  }
}

/** 当前快照的设备列表；缺省为空数组，避免模板里反复判空。 */
const devices = computed<GpuHealthDevice[]>(() => snapshot.value?.devices ?? [])

/** 无快照、或节点无 NVIDIA 驱动时都属"没有数据"，但提示文案不同。 */
const hasSnapshot = computed(() => Boolean(snapshot.value) && snapshot.value?.status !== 'none')
const unsupported = computed(() => hasSnapshot.value && snapshot.value?.supported === false)

/** 按 GPU 索引收敛健康等级，供拓扑图节点着色。 */
const deviceLevels = computed<GpuHealthLevel[]>(() => {
  const levels: GpuHealthLevel[] = []
  for (const device of devices.value) {
    const index = typeof device.gpu_index === 'number' ? device.gpu_index : levels.length
    levels[index] = device.health?.level ?? 'unknown'
  }
  // 补齐空洞，保证下标与 GPU 索引严格对应。
  return Array.from(levels, (level) => level ?? 'unknown')
})

/** 拓扑矩阵的列头与行数据，来自后端解析后的方阵。 */
const topologyRows = computed(() => {
  const topology = snapshot.value?.topology
  if (!topology) return []
  return topology.labels.map((label, index) => ({
    label,
    cells: topology.matrix[index] ?? [],
  }))
})

const hasTopology = computed(() => (snapshot.value?.topology?.labels.length ?? 0) > 0)

/** 矩阵单元格按互联档位轻着色，方便与拓扑图域分组对照。 */
function matrixCellClass(cell: string): string {
  const text = cell.trim().toUpperCase()
  if (text === 'X') return 'is-self'
  return `is-${edgeTier(text)}`
}

/** 采集时间优先展示浏览器本地时间，缺失时不显示占位。 */
const collectedAt = computed(() => (
  snapshot.value?.collected_at
    ? displayBrowserDateTime(snapshot.value.collected_at, snapshot.value.collected_at)
    : ''
))

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data
    ? (data as { data?: T }).data || null
    : (data as T) || null
}

function levelLabel(level: GpuHealthLevel | undefined): string {
  return t(`node.control.gpu.levels.${level ?? 'unknown'}`)
}

function levelColor(level: GpuHealthLevel | undefined) {
  return healthLevelTone(level)
}

/** 温度与功耗合并成一行紧凑文案，避免表格列过多。 */
function thermalText(device: GpuHealthDevice): string {
  const parts: string[] = []
  if (typeof device.temperature_c === 'number') parts.push(`${device.temperature_c}℃`)
  if (typeof device.power_w === 'number') {
    parts.push(
      typeof device.power_limit_w === 'number'
        ? `${device.power_w} / ${device.power_limit_w} W`
        : `${device.power_w} W`,
    )
  }
  return parts.join(' · ')
}

/** ECC 展示：不支持时明确写"不支持"，不能用 0 冒充健康。 */
function eccText(device: GpuHealthDevice): string {
  if (device.ecc_mode === 'unsupported') return t('node.control.gpu.eccUnsupported')
  const ecc = formatEcc(device.ecc)
  if (!ecc.available) return t('node.control.gpu.unknown')
  return `${ecc.corrected} / ${ecc.uncorrected}`
}

function deviceName(device: GpuHealthDevice): string {
  return device.name || device.gpu_uuid || `#${device.gpu_index ?? '?'}`
}

async function refresh() {
  if (!props.nodeUuid) return
  loading.value = true
  failed.value = false
  try {
    snapshot.value = dataOf<NodeGpuHealthSnapshot>(await getNodeGpuHealthApi(props.nodeUuid))
  } catch (error: any) {
    failed.value = true
    message.showError(null, error?.response?.data?.message || t('node.control.gpu.messages.loadFailed'))
  } finally {
    loading.value = false
  }
}

async function collect() {
  if (!props.nodeUuid || !props.online) return
  collecting.value = true
  try {
    await collectNodeGpuHealthApi(props.nodeUuid, crypto.randomUUID())
    message.showSuccess(null, t('node.control.gpu.messages.collectDispatched'))
    // 采集是异步回传，延迟一次刷新让用户无需手动再点。
    clearCollectRefreshTimer()
    collectRefreshTimer = setTimeout(() => {
      collectRefreshTimer = null
      void refresh()
    }, 3000)
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.gpu.messages.collectFailed'))
  } finally {
    collecting.value = false
  }
}

onMounted(refresh)
onBeforeUnmount(clearCollectRefreshTimer)
defineExpose({ refresh })
</script>

<template>
  <div class="node-gpu-health">
    <div class="node-gpu-health__header">
      <span class="node-gpu-health__title">{{ t('node.control.gpu.title') }}</span>
      <div class="node-gpu-health__actions">
        <v-btn
          v-permission="'node.inventory.collect'"
          data-testid="gpu-health-collect"
          color="primary"
          size="small"
          :disabled="!online"
          :loading="collecting"
          @click="collect"
        >{{ t('node.control.gpu.actions.collect') }}</v-btn>
        <v-btn
          data-testid="gpu-health-refresh"
          variant="tonal"
          size="small"
          :loading="loading"
          @click="refresh"
        >{{ t('common.actions.refresh') }}</v-btn>
      </div>
    </div>

    <v-alert v-if="failed" density="compact" type="error" variant="tonal">
      {{ t('node.control.gpu.messages.loadFailed') }}
    </v-alert>
    <v-alert v-else-if="!online" density="compact" type="warning" variant="tonal">
      {{ t('node.control.gpu.messages.offline') }}
    </v-alert>
    <div v-else-if="!loading && !hasSnapshot" class="node-gpu-health__empty" data-testid="gpu-health-empty-state">
      <v-icon icon="mdi-expansion-card-variant" size="20" class="text-medium-emphasis" />
      <span>{{ t('node.control.gpu.messages.empty') }}</span>
    </div>
    <div v-else-if="unsupported" class="node-gpu-health__empty" data-testid="gpu-health-unsupported-state">
      <v-icon icon="mdi-expansion-card-variant" size="20" class="text-medium-emphasis" />
      <span>{{ t('node.control.gpu.messages.unsupported') }}</span>
    </div>

    <template v-if="hasSnapshot && !unsupported">
      <div v-if="collectedAt" class="node-gpu-health__meta">
        {{ t('node.control.gpu.collectedAt') }}：{{ collectedAt }}
        <template v-if="snapshot?.driver_version"> · {{ t('node.control.gpu.driver') }} {{ snapshot.driver_version }}</template>
      </div>

      <div v-if="devices.length" class="node-gpu-health__table" role="table">
        <div class="node-gpu-health__row node-gpu-health__row--head" role="row">
          <span role="columnheader">{{ t('node.control.gpu.columns.device') }}</span>
          <span role="columnheader">{{ t('node.control.gpu.columns.health') }}</span>
          <span role="columnheader">{{ t('node.control.gpu.columns.ecc') }}</span>
          <span role="columnheader">{{ t('node.control.gpu.columns.thermal') }}</span>
          <span role="columnheader">{{ t('node.control.gpu.columns.reasons') }}</span>
        </div>
        <div v-for="device in devices" :key="device.gpu_uuid ?? device.gpu_index" class="node-gpu-health__row" role="row">
          <span class="node-gpu-health__device" role="cell">
            <strong>{{ deviceName(device) }}</strong>
            <small v-if="device.pstate">{{ t('node.control.gpu.pstate') }} {{ device.pstate }}</small>
          </span>
          <span role="cell">
            <v-chip :color="levelColor(device.health?.level)" size="small" variant="tonal">
              {{ levelLabel(device.health?.level) }}
            </v-chip>
          </span>
          <span role="cell">
            {{ eccText(device) }}
            <small v-if="eccDeltaLabel(device.ecc_delta)" class="node-gpu-health__delta">
              {{ t('node.control.gpu.sinceLast') }} {{ eccDeltaLabel(device.ecc_delta) }}
            </small>
          </span>
          <span role="cell">{{ thermalText(device) || t('node.control.gpu.unknown') }}</span>
          <span role="cell" class="node-gpu-health__reasons">
            <template v-if="device.health?.reasons?.length">
              <v-chip
                v-for="reason in device.health.reasons"
                :key="reason"
                size="x-small"
                variant="text"
                :color="levelColor(device.health.level)"
              >{{ t(reasonI18nKey(reason)) }}</v-chip>
            </template>
            <span v-else>{{ t('node.control.gpu.noReasons') }}</span>
          </span>
        </div>
      </div>

      <section v-if="hasTopology" class="node-gpu-health__topology">
        <div class="d-flex align-center justify-space-between flex-wrap ga-2">
          <h4 class="node-gpu-health__section-title mb-0">{{ t('node.control.gpu.topology.title') }}</h4>
          <v-btn-toggle
            v-model="topologyView"
            mandatory
            density="compact"
            variant="outlined"
            divided
            color="primary"
            data-testid="gpu-topology-view-toggle"
          >
            <v-btn value="graph" size="x-small" data-testid="gpu-topology-mode-graph">
              {{ t('node.control.gpu.topology.viewGraph') }}
            </v-btn>
            <v-btn value="matrix" size="x-small" data-testid="gpu-topology-mode-matrix">
              {{ t('node.control.gpu.topology.viewMatrix') }}
            </v-btn>
          </v-btn-toggle>
        </div>
        <GpuTopologyGraph v-if="topologyView === 'graph'" :topology="snapshot?.topology" :levels="deviceLevels" />
        <div v-else class="node-gpu-health__matrix" role="table" data-testid="gpu-topology-matrix">
          <div class="node-gpu-health__matrix-row" role="row">
            <span role="columnheader" />
            <span v-for="label in snapshot?.topology?.labels" :key="label" role="columnheader">{{ label }}</span>
          </div>
          <div v-for="row in topologyRows" :key="row.label" class="node-gpu-health__matrix-row" role="row">
            <span role="rowheader">{{ row.label }}</span>
            <span
              v-for="(cell, index) in row.cells"
              :key="`${row.label}-${index}`"
              role="cell"
              class="node-gpu-health__matrix-cell"
              :class="matrixCellClass(cell)"
            >{{ cell }}</span>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.node-gpu-health {
  display: grid;
  gap: 12px;
}

.node-gpu-health__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.node-gpu-health__title {
  font-size: 14px;
  font-weight: 600;
}

.node-gpu-health__actions {
  display: flex;
  gap: 8px;
}

.node-gpu-health__meta {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
}

.node-gpu-health__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px 16px;
  border-radius: 8px;
  border: 1px dashed rgba(var(--v-border-color), 0.18);
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 13px;
}

.node-gpu-health__table {
  display: grid;
  gap: 4px;
  overflow-x: auto;
}

.node-gpu-health__row {
  display: grid;
  grid-template-columns: minmax(150px, 1.4fr) minmax(80px, 0.7fr) minmax(120px, 1fr) minmax(110px, 0.9fr) minmax(150px, 1.4fr);
  gap: 12px;
  align-items: center;
  padding: 6px 0;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.node-gpu-health__row--head {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 500;
}

.node-gpu-health__device {
  display: grid;
  gap: 2px;
  overflow-wrap: anywhere;
}

.node-gpu-health__device small,
.node-gpu-health__delta {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 11px;
}

.node-gpu-health__reasons {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}

.node-gpu-health__section-title {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 600;
}

.node-gpu-health__topology {
  display: grid;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}

.node-gpu-health__matrix {
  display: grid;
  gap: 2px;
  overflow-x: auto;
  font-size: 12px;
}

.node-gpu-health__matrix-row {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(56px, 1fr);
  gap: 2px;
}

.node-gpu-health__matrix-row span {
  padding: 4px 6px;
  text-align: center;
  border-radius: var(--sm-radius, 4px);
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.node-gpu-health__matrix-row span:first-child {
  font-weight: 600;
  background: transparent;
}

.node-gpu-health__matrix-cell.is-self {
  color: rgba(var(--v-theme-on-surface), 0.45);
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.node-gpu-health__matrix-cell.is-nvlink {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.14);
  font-weight: 600;
}

.node-gpu-health__matrix-cell.is-pcie-high {
  color: rgb(var(--v-theme-info));
  background: rgba(var(--v-theme-info), 0.14);
  font-weight: 600;
}

.node-gpu-health__matrix-cell.is-pcie {
  color: rgba(var(--v-theme-on-surface), 0.88);
  background: rgba(var(--v-theme-on-surface), 0.08);
  font-weight: 500;
}

.node-gpu-health__matrix-cell.is-system {
  color: rgba(var(--v-theme-on-surface), 0.48);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

@media (max-width: 900px) {
  .node-gpu-health__row {
    grid-template-columns: 1fr;
    gap: 4px;
    padding: 8px 0;
  }

  .node-gpu-health__row--head {
    display: none;
  }
}
</style>