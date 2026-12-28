<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'

import nodeManager from '@/shared/api/node_manager'
import { acceleratorSummaryLabel } from '@/shared/utils/acceleratorDisplay'
import { formatAgentVersion, stripAgentVersionPrefix } from '@/shared/utils/agentVersion'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import format from '@/scripts/utils/format'
import { showRequestError } from '@/scripts/utils/apiError'
import message from '@/scripts/utils/message'
import { hasPermission } from '@/shared/session/user'
import AgentUpgradeConfirmDialog from '@/components/nodeControl/AgentUpgradeConfirmDialog.vue'

interface NodeBaseData {
  online?: boolean
  platform?: string
  hostname?: string
  cpu_usage?: string
  memory_used?: string
  memory_total?: number | null
  core_count?: number | null
  storage_used?: string
  gpu_count?: number
  gpu_usage?: string
  network_received?: number
  network_sent?: number
  last_telemetry_at?: string
}
interface NodeItem {
  uuid: string
  name?: string
  description?: string
  group?: string | null
  tags?: string[]
  creator?: string | null
  warning_count?: number
  agent_version?: string
  latest_agent_version?: string
  upgrade_available?: boolean
  delete_state?: 'none' | 'uninstalling' | 'uninstall_failed'
  delete_task_id?: string
  safe_flags?: Record<string, unknown> | null
  baseData?: NodeBaseData
}

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{ node: NodeItem | null }>()
const emit = defineEmits<{ edit: [uuid: string]; delete: [uuid: string] }>()
const { t } = useI18n()
const router = useRouter()
const loading = ref(false)
const detail = ref<Record<string, unknown> | null>(null)
const upgradeDialogOpen = ref(false)

const base = computed<NodeBaseData>(() => props.node?.baseData ?? {})
const canEdit = computed(() => hasPermission('node.edit'))
const status = computed(() => base.value.online ? 'online' : base.value.platform === '未知' ? 'uninitialized' : 'offline')
const statusKey = computed(() => `node.list.baseInfo.${status.value}`)
const tags = computed(() => Array.isArray(detail.value?.tags) ? detail.value.tags as string[] : props.node?.tags ?? [])
const nodeGroup = computed(() => String(detail.value?.group ?? props.node?.group ?? t('common.fields.none')))
const rawAgentVersion = computed(() => String(detail.value?.agent_version ?? props.node?.agent_version ?? ''))
const agentVersion = computed(() => formatAgentVersion(rawAgentVersion.value))
const latestAgentVersion = computed(() => stripAgentVersionPrefix(detail.value?.latest_agent_version ?? props.node?.latest_agent_version))
const upgradeAvailable = computed(() => Boolean(detail.value?.upgrade_available ?? props.node?.upgrade_available))
const deleteState = computed(() => String(detail.value?.delete_state ?? props.node?.delete_state ?? 'none'))
const upgradeTarget = computed(() => {
  if (!props.node) return null
  return {
    uuid: props.node.uuid,
    name: props.node.name,
    agent_version: rawAgentVersion.value,
    latest_agent_version: latestAgentVersion.value,
    online: Boolean(base.value.online),
    platform: base.value.platform || '',
    safe_flags: (detail.value?.safe_flags as Record<string, unknown> | null | undefined) ?? props.node.safe_flags ?? null,
  }
})
/**
 * 加速器摘要文案：使用率与设备数量。
 *
 * 逻辑统一放在共享工具里，保证节点列表与详情抽屉展示一致。
 */
const acceleratorSummary = computed(() => acceleratorSummaryLabel(base.value.gpu_count, base.value.gpu_usage))

async function loadDetail() {
  if (!props.node?.uuid) return
  loading.value = true
  detail.value = null
  try {
    const response = await nodeManager.get_node_info(props.node.uuid) as { data?: Record<string, unknown> }
    detail.value = response.data ?? null
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    loading.value = false
  }
}

function enterControl(panel?: string) {
  if (!props.node?.uuid) return
  void router.push({
    name: 'nodeControl',
    hash: `#${props.node.uuid}`,
    ...(panel ? { query: { panel } } : {}),
  })
  open.value = false
}

watch(() => [open.value, props.node?.uuid] as const, ([isOpen]) => {
  if (isOpen) void loadDetail()
}, { immediate: true })
</script>

<template>
  <v-navigation-drawer v-model="open" location="right" temporary width="520" class="node-quick-drawer">
    <div v-if="node" class="node-quick-drawer__content">
      <header class="node-quick-drawer__header">
        <div>
          <h2 :title="node.name">{{ node.name }}</h2>
          <p>{{ base.hostname || $t('common.fields.unknown') }}</p>
        </div>
        <v-btn icon="mdi-close" variant="text" :aria-label="$t('common.actions.close')" @click="open = false" />
      </header>

      <div class="node-quick-drawer__status">
        <v-chip :color="status === 'online' ? 'success' : status === 'offline' ? 'error' : 'warning'" size="small" variant="tonal">
          {{ $t(statusKey) }}
        </v-chip>
        <v-chip v-if="agentVersion" size="small" variant="outlined" prepend-icon="mdi-tag-outline">
          {{ agentVersion }}
        </v-chip>
        <v-chip
          v-if="upgradeAvailable"
          color="warning"
          size="small"
          variant="tonal"
          prepend-icon="mdi-arrow-up-bold-circle-outline"
          class="cursor-pointer"
          data-testid="drawer-upgrade-chip"
          @click="upgradeDialogOpen = true"
        >
          {{ latestAgentVersion ? $t('node.list.version.upgradeAvailable', { version: latestAgentVersion }) : $t('node.list.version.upgradeBadge') }}
        </v-chip>
        <v-chip
          v-if="deleteState === 'uninstalling'"
          color="warning"
          size="small"
          variant="tonal"
          prepend-icon="mdi-progress-clock"
          class="cursor-pointer"
          @click="enterControl('install')"
        >
          {{ $t('node.list.deleteState.uninstalling') }}
        </v-chip>
        <v-chip
          v-else-if="deleteState === 'uninstall_failed'"
          color="error"
          size="small"
          variant="tonal"
          prepend-icon="mdi-alert-outline"
          class="cursor-pointer"
          @click="emit('delete', node.uuid)"
        >
          {{ $t('node.list.deleteState.uninstallFailed') }}
        </v-chip>
        <v-chip v-if="node.warning_count" color="warning" size="small" variant="tonal" prepend-icon="mdi-alert-circle-outline">
          {{ $t('node.list.quickDetail.activeAlarms', { count: node.warning_count }) }}
        </v-chip>
      </div>

      <v-progress-linear v-if="loading" indeterminate color="primary" class="node-quick-drawer__progress" />

      <section class="node-quick-drawer__resources" :aria-label="$t('node.list.quickDetail.resources')">
        <article><span>CPU</span><strong>{{ base.online ? base.cpu_usage : '—' }}</strong></article>
        <article><span>{{ $t('node.list.baseInfo.memoryUsage') }}</span><strong>{{ base.online ? base.memory_used : '—' }}</strong></article>
        <article><span>{{ $t('node.list.quickDetail.storage') }}</span><strong>{{ base.online ? base.storage_used : '—' }}</strong></article>
        <article><span>{{ $t('node.list.quickDetail.accelerator') }}</span><strong>{{ acceleratorSummary }}</strong></article>
      </section>

      <section class="node-quick-drawer__facts">
        <div><span>{{ $t('node.list.table.group') }}</span><strong :title="nodeGroup">{{ nodeGroup }}</strong></div>
        <div><span>{{ $t('node.list.baseInfo.platform') }}</span><strong>{{ base.platform || $t('common.fields.unknown') }}</strong></div>
        <div><span>{{ $t('node.list.quickDetail.cpuCores') }}</span><strong>{{ base.core_count ?? '—' }}</strong></div>
        <div><span>{{ $t('node.list.quickDetail.memoryTotal') }}</span><strong>{{ base.memory_total ? format.formatBytes(base.memory_total) : '—' }}</strong></div>
        <div><span>{{ $t('node.list.quickDetail.network') }}</span><strong>{{ base.network_received || base.network_sent ? `${format.formatBytes(base.network_received || 0)} ↓ / ${format.formatBytes(base.network_sent || 0)} ↑` : '—' }}</strong></div>
        <div><span>{{ $t('node.list.quickDetail.reportedAt') }}</span><strong :title="base.last_telemetry_at">{{ displayBrowserDateTime(base.last_telemetry_at, '—') }}</strong></div>
      </section>

      <section v-if="tags.length" class="node-quick-drawer__tags">
        <span>{{ $t('node.list.quickDetail.tags') }}</span>
        <v-chip v-for="tag in tags" :key="tag" size="small" color="primary" variant="tonal">{{ tag }}</v-chip>
      </section>
      <p v-if="node.description" class="node-quick-drawer__description">{{ node.description }}</p>

      <footer class="node-quick-drawer__footer">
        <v-btn variant="outlined" prepend-icon="mdi-pencil-outline" @click="emit('edit', node.uuid)">{{ $t('common.actions.edit') }}</v-btn>
        <template v-if="status === 'uninitialized' && canEdit">
          <v-btn variant="tonal" append-icon="mdi-arrow-right" @click="enterControl()">{{ $t('node.list.actions.enterControl') }}</v-btn>
          <v-btn data-testid="drawer-deploy-client" color="primary" variant="flat" prepend-icon="mdi-rocket-launch-outline" @click="enterControl('install')">
            {{ $t('node.list.actions.deployClient') }}
          </v-btn>
        </template>
        <v-btn v-else color="primary" variant="flat" append-icon="mdi-arrow-right" @click="enterControl()">{{ $t('node.list.actions.enterControl') }}</v-btn>
      </footer>
    </div>
    <AgentUpgradeConfirmDialog
      v-model="upgradeDialogOpen"
      :node="upgradeTarget"
      @upgraded="loadDetail"
    />
  </v-navigation-drawer>
</template>

<style scoped>
.node-quick-drawer { max-width: calc(100vw - 16px); }.node-quick-drawer__content { display: grid; align-content: start; gap: 16px; min-height: 100%; padding: 18px; }.node-quick-drawer__header { display: flex; justify-content: space-between; gap: 12px; }.node-quick-drawer__header > div { min-width: 0; }.node-quick-drawer__header span { color: var(--sm-muted); font-size: 11px; }.node-quick-drawer__header h2 { overflow: hidden; margin: 3px 0; font-size: 20px; text-overflow: ellipsis; white-space: nowrap; }.node-quick-drawer__header p { overflow: hidden; margin: 0; color: var(--sm-muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }.node-quick-drawer__status, .node-quick-drawer__tags { display: flex; flex-wrap: wrap; gap: 7px; }.node-quick-drawer__progress { margin-top: -8px; }.node-quick-drawer__resources { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }.node-quick-drawer__resources article, .node-quick-drawer__facts > div { display: grid; min-width: 0; gap: 4px; padding: 10px; border-radius: 8px; background: rgba(var(--v-theme-surface-variant), .48); }.node-quick-drawer__resources span, .node-quick-drawer__facts span, .node-quick-drawer__tags > span { color: var(--sm-muted); font-size: 11px; }.node-quick-drawer__resources strong { overflow: hidden; font-size: 17px; font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap; }.node-quick-drawer__facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }.node-quick-drawer__facts strong { overflow: hidden; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }.node-quick-drawer__tags { align-items: center; }.node-quick-drawer__description { margin: 0; color: var(--sm-muted); font-size: 13px; line-height: 1.55; }.node-quick-drawer__footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: auto; padding-top: 16px; border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity)); }
@media (max-width: 520px) { .node-quick-drawer__content { padding: 14px; }.node-quick-drawer__resources, .node-quick-drawer__facts { grid-template-columns: 1fr; }.node-quick-drawer__footer { display: grid; grid-template-columns: 1fr; }.node-quick-drawer__footer .v-btn { width: 100%; } }
</style>
