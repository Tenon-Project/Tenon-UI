<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import nodeGroupApi from '@/shared/api/node_group'
import { hasPermission } from '@/shared/session/user'

import { useClusterWorkspaceContext } from './context'
import { CLUSTER_WORKSPACE_SECTIONS } from './operations'

type Health = 'healthy' | 'warning' | 'critical'
type AttentionLevel = 'critical' | 'warning' | 'info'

interface ClusterSummary {
  group_count: number
  healthy_group_count: number
  warning_group_count: number
  critical_group_count: number
  node_count: number
  online_node_count: number
  gpu_total: number
  gpu_busy: number
  active_task_count: number
}

interface ClusterItem {
  group_id: number
  group_name: string
  group_desc: string
  group_leader: string
  health: Health
  member_count: number
  online_count: number
  cpu_usage: number
  memory_usage: number
  disk_usage: number
  gpu_total: number
  gpu_busy: number
  warning_count: number
  maintenance_count: number
  active_task_count: number
  last_telemetry_at: string
}

interface AttentionItem {
  kind: 'offline' | 'alarm' | 'maintenance' | 'task'
  level: AttentionLevel
  group_id: number
  group_name: string
  count: number
  message: string
}

interface WorkspaceOverview {
  summary: ClusterSummary
  clusters: ClusterItem[]
  attention: AttentionItem[]
}

const workspace = useClusterWorkspaceContext()
const loading = ref(false)
const error = ref(false)
const overview = ref<WorkspaceOverview | null>(null)

const quickSections = computed(() => CLUSTER_WORKSPACE_SECTIONS
  .filter(section => section.id !== 'overview' && hasPermission(section.permission))
  .slice(0, 6))
const summary = computed<ClusterSummary>(() => overview.value?.summary ?? {
  group_count: 0,
  healthy_group_count: 0,
  warning_group_count: 0,
  critical_group_count: 0,
  node_count: 0,
  online_node_count: 0,
  gpu_total: 0,
  gpu_busy: 0,
  active_task_count: 0,
})

const summaryTiles = computed(() => [
  {
    key: 'health',
    icon: 'mdi-heart-pulse',
    label: 'clusterWorkspace.overview.tiles.health',
    value: `${summary.value.healthy_group_count}/${summary.value.group_count}`,
    hint: 'clusterWorkspace.overview.tiles.healthHint',
    tone: summary.value.critical_group_count ? 'error' : summary.value.warning_group_count ? 'warning' : 'success',
  },
  {
    key: 'nodes',
    icon: 'mdi-server-network',
    label: 'clusterWorkspace.overview.tiles.nodes',
    value: `${summary.value.online_node_count}/${summary.value.node_count}`,
    hint: 'clusterWorkspace.overview.tiles.nodesHint',
    tone: summary.value.online_node_count < summary.value.node_count ? 'warning' : 'success',
  },
  {
    key: 'gpu',
    icon: 'mdi-expansion-card-variant',
    label: 'clusterWorkspace.overview.tiles.gpu',
    value: `${summary.value.gpu_busy}/${summary.value.gpu_total}`,
    hint: 'clusterWorkspace.overview.tiles.gpuHint',
    tone: 'primary',
  },
  {
    key: 'tasks',
    icon: 'mdi-progress-clock',
    label: 'clusterWorkspace.overview.tiles.tasks',
    value: String(summary.value.active_task_count),
    hint: 'clusterWorkspace.overview.tiles.tasksHint',
    tone: 'primary',
  },
])

function unwrapResponse(response: unknown): WorkspaceOverview | null {
  const raw = response as { data?: unknown }
  const envelope = raw?.data as { data?: unknown } | undefined
  const payload = (envelope?.data ?? raw?.data) as Partial<WorkspaceOverview> | undefined
  if (!payload || !payload.summary || !Array.isArray(payload.clusters) || !Array.isArray(payload.attention)) return null
  return payload as WorkspaceOverview
}

function healthColor(health: Health): string {
  return health === 'healthy' ? 'success' : health === 'warning' ? 'warning' : 'error'
}

function healthLabel(health: Health): string {
  return `clusterWorkspace.overview.health.${health}`
}

function attentionIcon(kind: AttentionItem['kind']): string {
  return {
    offline: 'mdi-server-off',
    alarm: 'mdi-alert-circle-outline',
    maintenance: 'mdi-wrench-clock-outline',
    task: 'mdi-progress-clock',
  }[kind]
}

function formatPercent(value: number): string {
  return `${Math.round(value)}%`
}

async function reload(): Promise<void> {
  loading.value = true
  error.value = false
  try {
    const response = await nodeGroupApi.getWorkspaceOverview()
    const payload = unwrapResponse(response)
    if (!payload) throw new Error('invalid workspace overview response')
    overview.value = payload
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

async function openCluster(clusterId: number): Promise<void> {
  if (workspace.selectGroup) await workspace.selectGroup(clusterId)
  else workspace.selectedGroupId.value = clusterId
  await workspace.navigate('nodeGroupEdit')
}

function navigate(routeName: string) {
  void workspace.navigate(routeName)
}

onMounted(() => {
  void reload()
})
</script>

<template>
  <section class="sm-page cluster-overview">
    <header class="sm-page__header cluster-overview__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-radar</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('clusterWorkspace.sections.overview.label') }}</h1>
        </div>
      </div>
      <v-btn
        variant="outlined"
        size="small"
        prepend-icon="mdi-refresh"
        :loading="loading"
        @click="reload"
      >
        {{ $t('common.actions.refresh') }}
      </v-btn>
    </header>

    <v-alert v-if="error" type="error" variant="tonal" class="cluster-overview__error">
      <div class="cluster-overview__error-content">
        <span>{{ $t('clusterWorkspace.overview.loadError') }}</span>
        <v-btn size="small" variant="text" @click="reload">{{ $t('clusterWorkspace.retry') }}</v-btn>
      </div>
    </v-alert>

    <section class="cluster-overview__summary" :aria-label="$t('clusterWorkspace.overview.summaryAria')">
      <article v-for="tile in summaryTiles" :key="tile.key" class="sm-panel cluster-overview__summary-item">
        <div class="cluster-overview__summary-title">
          <v-icon :color="tile.tone" size="18">{{ tile.icon }}</v-icon>
          <span>{{ $t(tile.label) }}</span>
        </div>
        <strong :class="`text-${tile.tone}`">{{ tile.value }}</strong>
      </article>
    </section>

    <section class="cluster-overview__primary-grid">
      <article class="sm-panel cluster-overview__comparison">
        <header class="cluster-overview__panel-header">
          <h2>{{ $t('clusterWorkspace.overview.comparison.title') }}</h2>
          <span class="text-caption text-medium-emphasis">{{ summary.group_count }}</span>
        </header>

        <div v-if="loading" class="cluster-overview__loading">
          <v-progress-circular indeterminate size="26" color="primary" />
          <span>{{ $t('common.feedback.loading') }}</span>
        </div>
        <div v-else-if="overview?.clusters.length" class="cluster-overview__table-wrap">
          <table class="cluster-overview__table">
            <thead>
              <tr>
                <th>{{ $t('clusterWorkspace.overview.comparison.cluster') }}</th>
                <th>{{ $t('clusterWorkspace.overview.comparison.health') }}</th>
                <th>{{ $t('clusterWorkspace.overview.comparison.members') }}</th>
                <th>{{ $t('clusterWorkspace.overview.comparison.cpu') }}</th>
                <th>{{ $t('clusterWorkspace.overview.comparison.gpu') }}</th>
                <th>{{ $t('clusterWorkspace.overview.comparison.memory') }}</th>
                <th>{{ $t('clusterWorkspace.overview.comparison.disk') }}</th>
                <th>{{ $t('clusterWorkspace.overview.comparison.activity') }}</th>
                <th><span class="sr-only">{{ $t('common.actions.detail') }}</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="cluster in overview.clusters" :key="cluster.group_id">
                <td class="cluster-overview__cluster-cell">
                  <strong>{{ cluster.group_name }}</strong>
                  <small>{{ cluster.group_desc || $t('clusterWorkspace.overview.comparison.noDescription') }}</small>
                </td>
                <td><v-chip :color="healthColor(cluster.health)" size="x-small" variant="tonal">{{ $t(healthLabel(cluster.health)) }}</v-chip></td>
                <td class="cluster-overview__numeric">{{ cluster.online_count }}/{{ cluster.member_count }}</td>
                <td><span class="cluster-overview__metric" :class="{ 'cluster-overview__metric--warning': cluster.cpu_usage >= 80 }">{{ formatPercent(cluster.cpu_usage) }}</span></td>
                <td class="cluster-overview__numeric">{{ cluster.gpu_busy }}/{{ cluster.gpu_total }}</td>
                <td><span class="cluster-overview__metric" :class="{ 'cluster-overview__metric--warning': cluster.memory_usage >= 80 }">{{ formatPercent(cluster.memory_usage) }}</span></td>
                <td><span class="cluster-overview__metric" :class="{ 'cluster-overview__metric--critical': cluster.disk_usage >= 90 }">{{ formatPercent(cluster.disk_usage) }}</span></td>
                <td>
                  <div class="cluster-overview__activity">
                    <span v-if="cluster.active_task_count"><v-icon size="14">mdi-progress-clock</v-icon>{{ cluster.active_task_count }}</span>
                    <span v-if="cluster.warning_count" class="text-warning"><v-icon size="14">mdi-alert</v-icon>{{ cluster.warning_count }}</span>
                    <span v-if="cluster.maintenance_count"><v-icon size="14">mdi-wrench-clock</v-icon>{{ cluster.maintenance_count }}</span>
                    <span v-if="!cluster.active_task_count && !cluster.warning_count && !cluster.maintenance_count">—</span>
                  </div>
                </td>
                <td>
                  <v-btn icon="mdi-arrow-right" density="comfortable" variant="text" :aria-label="$t('clusterWorkspace.overview.comparison.open', { name: cluster.group_name })" @click="openCluster(cluster.group_id)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cluster-overview__empty">{{ $t('clusterWorkspace.overview.comparison.empty') }}</div>
      </article>

      <aside class="sm-panel cluster-overview__attention">
        <header class="cluster-overview__panel-header">
          <h2>{{ $t('clusterWorkspace.overview.attention.title') }}</h2>
          <v-icon color="warning">mdi-alert-circle-outline</v-icon>
        </header>
        <div v-if="loading" class="cluster-overview__loading cluster-overview__loading--compact"><v-progress-circular indeterminate size="22" color="primary" /></div>
        <ul v-else-if="overview?.attention.length" class="cluster-overview__attention-list">
          <li v-for="item in overview.attention" :key="`${item.kind}-${item.group_id}`">
            <v-icon :color="item.level === 'critical' ? 'error' : item.level === 'warning' ? 'warning' : 'primary'" size="18">{{ attentionIcon(item.kind) }}</v-icon>
            <div>
              <strong>{{ item.group_name }}</strong>
              <span>{{ item.message }}</span>
            </div>
            <v-btn icon="mdi-chevron-right" size="x-small" variant="text" :aria-label="$t('clusterWorkspace.overview.attention.open', { name: item.group_name })" @click="openCluster(item.group_id)" />
          </li>
        </ul>
        <div v-else class="cluster-overview__empty">{{ $t('clusterWorkspace.overview.attention.empty') }}</div>
      </aside>
    </section>

    <section class="cluster-overview__quick" :aria-label="$t('clusterWorkspace.overview.capabilitiesAria')">
      <header class="cluster-overview__panel-header">
        <h2>{{ $t('clusterWorkspace.overview.quick.title') }}</h2>
      </header>
      <div class="cluster-overview__quick-grid">
        <button v-for="section in quickSections" :key="section.id" type="button" class="cluster-overview__card" @click="navigate(section.routeName)">
          <v-icon :icon="section.icon" size="22" />
          <span><strong>{{ $t(section.labelKey) }}</strong></span>
          <v-icon class="cluster-overview__arrow" size="18">mdi-arrow-right</v-icon>
        </button>
      </div>
    </section>
  </section>
</template>

<style scoped>
.cluster-overview { display: grid; gap: 16px; }
.cluster-overview__header { align-items: flex-start; }
.cluster-overview__error { margin: 0; }
.cluster-overview__error-content { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cluster-overview__summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.cluster-overview__summary-item { display: grid; gap: 6px; min-width: 0; padding: 15px; }
.cluster-overview__summary-title { display: flex; align-items: center; gap: 7px; min-width: 0; color: var(--sm-muted); font-size: 12px; }
.cluster-overview__summary-item strong { font-size: 24px; font-variant-numeric: tabular-nums; line-height: 1.1; }
.cluster-overview__summary-item small { color: var(--sm-muted); font-size: 11px; line-height: 1.35; }
.cluster-overview__primary-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(285px, .42fr); gap: 16px; align-items: start; min-width: 0; max-width: 100%; }
.cluster-overview__comparison, .cluster-overview__attention { min-width: 0; max-width: 100%; padding: 16px; overflow: hidden; }
.cluster-overview__panel-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 13px; }
.cluster-overview__panel-header h2 { margin: 0; font-size: 15px; line-height: 1.35; }
.cluster-overview__table-wrap { display: block; width: 100%; min-width: 0; max-width: 100%; overflow-x: auto; margin: 0; overscroll-behavior-x: contain; }
.cluster-overview__table { width: 100%; min-width: 785px; border-collapse: collapse; color: rgb(var(--v-theme-on-surface)); font-size: 12px; }
.cluster-overview__table th { padding: 8px 9px; border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity)); color: var(--sm-muted); font-size: 11px; font-weight: 600; text-align: left; white-space: nowrap; }
.cluster-overview__table td { padding: 11px 9px; border-bottom: 1px solid rgba(var(--v-border-color), .55); vertical-align: middle; }
.cluster-overview__table tr:last-child td { border-bottom: 0; }
.cluster-overview__cluster-cell { min-width: 154px; max-width: 215px; }
.cluster-overview__cluster-cell strong, .cluster-overview__cluster-cell small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cluster-overview__cluster-cell small { margin-top: 2px; color: var(--sm-muted); font-size: 11px; }
.cluster-overview__numeric { font-variant-numeric: tabular-nums; white-space: nowrap; }
.cluster-overview__metric { color: rgb(var(--v-theme-on-surface)); font-variant-numeric: tabular-nums; font-weight: 700; }
.cluster-overview__metric--warning { color: rgb(var(--v-theme-warning)); }.cluster-overview__metric--critical { color: rgb(var(--v-theme-error)); }
.cluster-overview__activity { display: flex; gap: 6px; min-width: 80px; color: var(--sm-muted); white-space: nowrap; }
.cluster-overview__activity span { display: inline-flex; align-items: center; gap: 2px; }
.cluster-overview__loading, .cluster-overview__empty { display: flex; min-height: 170px; align-items: center; justify-content: center; gap: 10px; color: var(--sm-muted); font-size: 12px; text-align: center; }
.cluster-overview__loading--compact { min-height: 120px; }
.cluster-overview__attention-list { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.cluster-overview__attention-list li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 9px; padding: 9px 0; border-bottom: 1px solid rgba(var(--v-border-color), .55); }
.cluster-overview__attention-list li:last-child { border-bottom: 0; }.cluster-overview__attention-list div { min-width: 0; }.cluster-overview__attention-list strong, .cluster-overview__attention-list span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.cluster-overview__attention-list strong { font-size: 12px; }.cluster-overview__attention-list span { margin-top: 2px; color: var(--sm-muted); font-size: 11px; }
.cluster-overview__quick { display: grid; gap: 0; }.cluster-overview__quick > .cluster-overview__panel-header { margin-bottom: 12px; }.cluster-overview__quick-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }.cluster-overview__card { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; min-width: 0; min-height: 76px; padding: 13px; border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity)); border-radius: var(--sm-radius); background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); text-align: left; box-shadow: var(--sm-shadow); cursor: pointer; }.cluster-overview__card:hover, .cluster-overview__card:focus-visible { border-color: rgba(var(--v-theme-primary), .5); outline: none; }.cluster-overview__card > .v-icon:first-child, .cluster-overview__arrow { color: rgb(var(--v-theme-primary)); }.cluster-overview__card span { display: grid; min-width: 0; gap: 3px; }.cluster-overview__card strong, .cluster-overview__card small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.cluster-overview__card strong { font-size: 13px; }.cluster-overview__card small { color: var(--sm-muted); font-size: 11px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (max-width: 1380px) { .cluster-overview__primary-grid { grid-template-columns: minmax(0, 1fr); }.cluster-overview__attention { max-height: none; } }
@media (max-width: 1220px) { .cluster-overview__primary-grid { grid-template-columns: minmax(0, 1fr); }.cluster-overview__attention { max-height: none; }.cluster-overview__attention-list { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 16px; }.cluster-overview__attention-list li:nth-last-child(-n + 2) { border-bottom: 0; } }
@media (max-width: 900px) { .cluster-overview__summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }.cluster-overview__quick-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 620px) {
  .cluster-overview__header { gap: 12px; }
  .cluster-overview__header { margin-bottom: 0; }
  .cluster-overview__header > .v-btn { width: 100%; }
  .cluster-overview__summary { grid-template-columns: 1fr 1fr; gap: 8px; }
  .cluster-overview__summary-item { padding: 12px; }
  .cluster-overview__summary-item strong { font-size: 21px; }
  .cluster-overview__comparison, .cluster-overview__attention { padding: 13px; }
  .cluster-overview__comparison { overflow: visible; }
  .cluster-overview__table-wrap { width: 100%; max-width: 100%; overflow-x: auto; }
  .cluster-overview__table { min-width: 0; table-layout: fixed; font-size: 11px; }
  .cluster-overview__table th, .cluster-overview__table td { padding: 8px 4px; }
  .cluster-overview__table th:nth-child(5), .cluster-overview__table td:nth-child(5),
  .cluster-overview__table th:nth-child(8), .cluster-overview__table td:nth-child(8) { display: none; }
  .cluster-overview__cluster-cell { min-width: 0; max-width: none; width: 25%; }
  .cluster-overview__cluster-cell small { display: none; }
  .cluster-overview__activity { min-width: 0; }
  .cluster-overview__attention-list { grid-template-columns: 1fr; }
  .cluster-overview__attention-list li:nth-last-child(2) { border-bottom: 1px solid rgba(var(--v-border-color), .55); }
  .cluster-overview__quick-grid { grid-template-columns: 1fr; }
  .cluster-overview__card { min-height: 66px; }
  .cluster-overview__error-content { align-items: flex-start; flex-direction: column; gap: 4px; }
}
</style>
