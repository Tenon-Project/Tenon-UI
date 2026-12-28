<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import InstallProgressPanel from '@/components/nodeControl/InstallProgressPanel.vue'
import DiskPartitionList from '@/components/nodeControl/diskPartitionList.vue'
import NodeInfo from '@/components/nodeControl/nodeInfo.vue'
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import NodeStatus from '@/components/nodeControl/nodeStatus.vue'
import NodeWatch from '@/components/nodeControl/nodeWatch.vue'
import { listNodeInstallTasksApi } from '@/shared/api/node_install'
import type { NodeInstallTaskItem } from '@/shared/api/node_install'
import {
  installStatusColor,
  isInstallRunningStatus,
  installStatusIcon,
  normalizeInstallStatus,
} from '@/shared/node/installSteps'
import type { NodeInstallStatusKey } from '@/shared/node/installSteps'
import { isSameUuid } from '@/shared/utils/uuid'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'OverviewPanel' })

/** 状态页只跟踪安装与重装任务；卸载任务不描述节点客户端的就绪状态。 */
const TRACKED_INSTALL_ACTIONS: ReadonlySet<number> = new Set([1, 2])

const { t } = useI18n()

const emit = defineEmits<{
  (e: 'open-storage'): void
}>()

const props = withDefaults(defineProps<{
  canInstall?: boolean
  connected?: boolean
  nodeUuid?: string
  baseInfo?: NodeControlBaseInfo | null
  usageData?: unknown
  online?: boolean
  systemOperationEvent?: Record<string, unknown> | null
}>(), {
  baseInfo: null,
  canInstall: false,
  connected: false,
  nodeUuid: '',
  online: false,
})

const usage = computed<Record<string, unknown>>(() => (
  props.usageData && typeof props.usageData === 'object' && !Array.isArray(props.usageData)
    ? props.usageData as Record<string, unknown>
    : {}
))
const partitions = computed(() => Array.isArray(usage.value.disk_space) ? usage.value.disk_space : [])

/** 节点名/主机/分组/架构已在页面头部展示，卡片只剩描述、标签与系统细节；全空时隐藏整卡。 */
const nodeInfoVisible = computed(() => {
  const info = props.baseInfo
  if (!info) return false
  return Boolean(info.node_description) || (Array.isArray(info.node_tags) && info.node_tags.length > 0) || Boolean(info.node_system_info)
})

const installTask = ref<NodeInstallTaskItem | null>(null)
const installStatusKey = ref<NodeInstallStatusKey>('pending')
const installLoadState = ref<'loading' | 'ready' | 'error'>('loading')
let installRequestGeneration = 0

// 手动安装/修复后节点已在线，旧的失败或取消记录只属于安装历史；
// 在线时仍显示真正执行中的重装任务，且不修改任何历史任务或日志。
const showInstallTask = computed(() => Boolean(
  installTask.value
  && installStatusKey.value !== 'success'
  && (!props.online || isInstallRunningStatus(installStatusKey.value))
))

/**
 * 读取最近一次安装任务。已成功的任务不再占用状态页：节点客户端就绪后，
 * 系统状态与监控卡片本身就是结果。
 */
async function loadInstallTask(): Promise<void> {
  const nodeUuid = props.nodeUuid
  if (!nodeUuid || !props.canInstall) {
    installRequestGeneration += 1
    installLoadState.value = 'ready'
    return
  }
  const request = ++installRequestGeneration
  try {
    const { data } = await listNodeInstallTasksApi(nodeUuid, { page: 1, pageSize: 1 })
    if (request !== installRequestGeneration) return
    const latest: NodeInstallTaskItem | undefined = data?.list?.[0]
    const tracked = Boolean(
      latest?.task_id
      && isSameUuid(latest.node_uuid, nodeUuid)
      && TRACKED_INSTALL_ACTIONS.has(Number(latest.action))
      && normalizeInstallStatus(latest.status) !== 'success'
    )
    installStatusKey.value = normalizeInstallStatus(latest?.status)
    installTask.value = tracked && latest ? latest : null
    installLoadState.value = 'ready'
  } catch {
    if (request !== installRequestGeneration) return
    installLoadState.value = 'error'
  }
}

/** 重试会生成新任务：状态页立即跟随新任务，具体状态由进度面板读回后回报。 */
function followRetry(taskId: string): void {
  installStatusKey.value = 'pending'
  installTask.value = { task_id: taskId }
}

watch(
  () => [props.nodeUuid, props.canInstall] as const,
  () => {
    installTask.value = null
    installStatusKey.value = 'pending'
    installLoadState.value = 'loading'
    void loadInstallTask()
  },
  { immediate: true },
)

const installProgress = ref<InstanceType<typeof InstallProgressPanel> | null>(null)

// 切到其他功能域期间任务可能已有进展，切回时重新读取；已显示的卡片保留到新结果到达。
async function refreshInstallTask(): Promise<void> {
  const previousTaskId = installTask.value?.task_id
  await loadInstallTask()
  // 任务没变时进度面板不会自行重读：显式重读详情，停用期间错过的事件才不会让状态停在旧值。
  if (installTask.value && installTask.value.task_id === previousTaskId) {
    void installProgress.value?.reload()
  }
}

usePanelRefresh(() => { void refreshInstallTask() }, { staleMs: 0 })

// 状态页被 KeepAlive 停用后进度卡片仍在后台：挂起它的实时订阅与计时，切回来由 usePanelRefresh 重新读取。
onDeactivated(() => {
  installProgress.value?.suspend()
})

onBeforeUnmount(() => {
  installRequestGeneration += 1
})

const installChipColor = computed<string>(() => installStatusColor(installStatusKey.value))
const installChipIcon = computed<string>(() => installStatusIcon(installStatusKey.value))
const installStatusLabel = computed<string>(() => t(`node.control.install.status.${installStatusKey.value}`))
const installTaskId = computed<string>(() => String(installTask.value?.task_id || ''))
</script>

<template>
  <div class="overview-panel">
    <v-alert
      v-if="installLoadState === 'error'"
      type="warning"
      variant="tonal"
      density="compact"
      class="overview-panel__install-error"
      data-testid="overview-install-error"
    >
      {{ t('node.control.install.messages.loadFailed') }}
      <v-btn
        variant="text"
        size="small"
        class="ml-2"
        @click="loadInstallTask"
      >
        {{ t('node.control.install.actions.refresh') }}
      </v-btn>
    </v-alert>

    <section
      v-if="showInstallTask && installTask"
      class="overview-panel__card overview-panel__card--wide"
      data-testid="overview-install-card"
    >
      <div class="overview-panel__card-header">
        <h3>{{ t('node.control.install.wizard.steps.progress') }}</h3>
        <v-chip :color="installChipColor" size="small" variant="tonal" data-testid="overview-install-status">
          <v-icon v-if="installChipIcon" :icon="installChipIcon" size="13" class="mr-1" />
          {{ installStatusLabel }}
        </v-chip>
      </div>
      <InstallProgressPanel
        ref="installProgress"
        :key="nodeUuid"
        :node-uuid="nodeUuid"
        :task-id="installTaskId"
        :initial-task="installTask"
        @task-change="followRetry"
        @status-change="installStatusKey = $event"
      />
    </section>

    <node-offline-overlay v-if="!baseInfo && connected && !online" flag />

    <div v-if="baseInfo" class="overview-panel__grid">
      <section v-if="online" class="overview-panel__card overview-panel__card--wide">
        <h3>{{ t('node.control.cards.systemStatus') }}</h3>
        <node-status :status_data="usage" :base_info="baseInfo" />
      </section>
      <section v-if="online" class="overview-panel__card overview-panel__card--wide">
        <h3>{{ t('node.control.cards.monitor') }}</h3>
        <node-watch :node_uuid="nodeUuid || baseInfo?.node_uuid || ''" :status_data="usage" :base_info="baseInfo" />
      </section>
      <section v-if="nodeInfoVisible" class="overview-panel__card" :class="{ 'overview-panel__card--wide': !online }">
        <h3>{{ t('node.control.cards.nodeInfo') }}</h3>
        <node-info :node_base_info="baseInfo" />
      </section>
      <!--
        已注册但从未上报的节点：其余卡片都依赖在线状态，
        用统一的离线占位替代此前只重复节点名的空信息卡。
      -->
      <node-panel-state v-else-if="!online" kind="offline" class="overview-panel__card--wide" />
      <section v-if="online" class="overview-panel__card" :class="{ 'overview-panel__card--wide': !nodeInfoVisible }">
        <div class="overview-panel__card-header">
          <h3>{{ t('node.control.cards.diskList') }}</h3>
          <v-btn
            data-testid="overview-open-storage"
            size="x-small"
            variant="text"
            color="primary"
            append-icon="mdi-arrow-right"
            @click="emit('open-storage')"
          >
            {{ t('node.control.overview.manageStorage') }}
          </v-btn>
        </div>
        <disk-partition-list :partition_list="partitions" />
      </section>
    </div>
  </div>
</template>

<style scoped>
.overview-panel,
.overview-panel__grid {
  display: grid;
  gap: 16px;
}

.overview-panel__grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.overview-panel__card {
  min-width: 0;
  padding: 16px;
  border: 0;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.overview-panel__card--wide {
  grid-column: 1 / -1;
}

.overview-panel__card h3 {
  margin: 0 0 14px;
  font-size: 14px;
  font-weight: 700;
}

.overview-panel__card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.overview-panel__card-header h3 {
  margin: 0;
}

@media (max-width: 900px) {
  .overview-panel__grid {
    grid-template-columns: 1fr;
  }

  .overview-panel__card--wide {
    grid-column: auto;
  }
}
</style>
