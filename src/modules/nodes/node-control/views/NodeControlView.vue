<script setup lang="ts">
import { computed, defineAsyncComponent, defineComponent, ref, shallowRef, toRef, watch } from 'vue'
import type { Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { LocationQueryRaw } from 'vue-router'
import { useI18n } from 'vue-i18n'

import HostSlot from '@/shared/plugin-sdk/HostSlot.vue'
import nodeManagerApi, {
  getNodeSystemOperationSummaryApi,
  submitNodeSystemOperationApi,
} from '@/shared/api/node_manager'
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import confirmDialog from '@/scripts/utils/confirmDialog'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import NodeOperationNavigation from '../components/NodeOperationNavigation.vue'
import NodeWorkspaceHeader from '../components/NodeWorkspaceHeader.vue'

const EditNodeDialog = defineAsyncComponent(() => import('@/components/dialogs/node/editNode.vue'))
const DeleteNodeDialog = defineAsyncComponent(() => import('@/components/dialogs/node/DeleteNodeDialog.vue'))
const ResetTokenResultDialog = defineAsyncComponent(() => import('@/components/dialogs/node/ResetTokenResult.vue'))
const NodeConfigGuideDialog = defineAsyncComponent(() => import('@/components/dialogs/node/NodeConfigGuide.vue'))
import { useNodeControl } from '../composables/useNodeControl'
import {
  NODE_OPERATION_SPECS,
  NODE_WORKSPACE_KEPT_PANEL_NAMES,
  findNodeOperation,
  isNodeOperationVisible,
  resolveNodeOperationId,
} from '../operations/registry'

const props = defineProps<{
  nodeUuid: string
}>()

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const editDialogOpen = ref(false)
const deleteDialogOpen = ref(false)
const configGuideOpen = ref(false)
const resetTokenResult = ref<{ flag: boolean; token: string; nodeName: string }>({ flag: false, token: '', nodeName: '' })

// 页头电源操作确认弹窗状态（复用 system-operations/summary 接口）
const powerDialogOpen = ref(false)
const powerOperation = ref<'reboot' | 'shutdown'>('reboot')
const powerReason = ref('')
const powerShutdownConfirmation = ref('')
const powerSummaryLoading = ref(false)
const powerSubmitting = ref(false)
const powerSystemEnabled = ref(false)
const powerRunningTaskCount = ref<number | null>(null)
const powerPluginRunningTaskCount = ref<number | null>(null)
const powerActiveOperationStatus = ref('')
const powerSummaryError = ref('')

function handleSwitchNode(nextUuid: string) {
  void router.push({
    name: 'nodeControl',
    hash: `#${nextUuid}`,
    query: { ...route.query, uuid: nextUuid },
  })
}

async function loadPowerSummary() {
  if (!props.nodeUuid) return
  powerSummaryLoading.value = true
  powerSummaryError.value = ''
  try {
    const response = await getNodeSystemOperationSummaryApi(props.nodeUuid)
    const data = (response as { data?: Record<string, unknown> } | null)?.data || {}
    powerRunningTaskCount.value = Number(data.running_task_count ?? 0)
    powerPluginRunningTaskCount.value = data.plugin_running_task_count === null
      ? null
      : Number(data.plugin_running_task_count ?? 0)
    powerSystemEnabled.value = Boolean(data.system_operation_enabled)
    powerActiveOperationStatus.value = String(data.active_operation_status || '')
  } catch (err) {
    powerRunningTaskCount.value = null
    powerPluginRunningTaskCount.value = null
    powerSystemEnabled.value = false
    powerActiveOperationStatus.value = ''
    powerSummaryError.value = err instanceof Error ? err.message : t('common.feedback.requestError')
  } finally {
    powerSummaryLoading.value = false
  }
}

async function handleHeaderPowerAction(operation: 'reboot' | 'shutdown') {
  powerOperation.value = operation
  powerReason.value = ''
  powerShutdownConfirmation.value = ''
  powerRunningTaskCount.value = null
  powerPluginRunningTaskCount.value = null
  powerSystemEnabled.value = false
  powerActiveOperationStatus.value = ''
  powerSummaryError.value = ''
  powerDialogOpen.value = true
  await loadPowerSummary()
}

async function submitHeaderPowerAction() {
  if (!props.nodeUuid || !powerCanSubmit.value) return
  powerSubmitting.value = true
  const actionLabel = powerActionLabel.value
  try {
    const idempotencyKey = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `header-${powerOperation.value}-${Date.now()}`
    await submitNodeSystemOperationApi(props.nodeUuid, {
      operation: powerOperation.value,
      idempotency_key: idempotencyKey,
      reason: powerReason.value.trim() || undefined,
    })
    powerDialogOpen.value = false
    message.showSuccess(null, `${actionLabel} ✓`)
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
    await loadPowerSummary()
  } finally {
    powerSubmitting.value = false
  }
}

function handleHeaderResetToken() {
  confirmDialog(
    t('node.list.messages.resetTokenConfirmTitle'),
    t('node.list.messages.resetTokenConfirmText'),
    () => {
      void (async () => {
        const code = await collectOperationTwoFactorCode()
        if (code === null) return
        nodeManagerApi.reset_token(null, props.nodeUuid, (token: string) => {
          resetTokenResult.value = { flag: true, token, nodeName: baseInfo.value?.node_name || props.nodeUuid }
        }, code)
      })()
    },
    'warning',
  )
}

function handleNodeDeleted(payload: { nodeUuids: string[]; uninstallingTasks: Array<{ nodeUuid: string; taskId: string }> }) {
  if (payload.uninstallingTasks.length > 0) {
    selectOperation('install')
    return
  }
  void router.push({ name: 'nodeList' })
}
const {
  client,
  baseInfo,
  online,
  connected,
  connectionStatus,
  connectionError,
  reconnectAttempt,
  usageData,
  systemOperationEvent,
  systemManagementEvent,
} = useNodeControl(toRef(props, 'nodeUuid'))

const activeOperationId = shallowRef('overview')
const activeComponent = shallowRef<Component | null>(null)
const panelLoading = shallowRef(false)
const panelError = shallowRef<string | null>(null)
const loadedPanelComponents = new Map<string, Component>()
const keptPanelNames = [...NODE_WORKSPACE_KEPT_PANEL_NAMES]
let panelLoadGeneration = 0

/** 面板不可用或尚未加载时占位，保证 KeepAlive 始终有且只有一个子节点。 */
const placeholderPanel: Component = defineComponent({
  name: 'NodeWorkspacePlaceholder',
  render: () => null,
})

const activeOperation = computed(() => findNodeOperation(activeOperationId.value))
const hasNodeTarget = computed(() => Boolean(props.nodeUuid.trim()))
/**
 * 节点侧功能开关（safe flag），来自概览的 base_info.safe_flags。
 *
 * 用于隐藏节点本身未开启的功能域（如 process_list 关闭时隐藏进程面板）。
 * 概览尚未到达时为 null：声明了 requiredSafeFlags 的功能域将 fail-closed 隐藏。
 */
const nodeSafeFlags = computed<Readonly<Record<string, unknown>> | null>(() => {
  const flags = baseInfo.value?.safe_flags
  return flags && typeof flags === 'object' && !Array.isArray(flags)
    ? (flags as Readonly<Record<string, unknown>>)
    : null
})
const operationAvailable = computed(() => {
  if (activeOperation.value.availability === 'always') return true
  if (activeOperation.value.availability === 'connected') return connected.value
  return connected.value && online.value
})
/**
 * 是否已经拿到过可展示的内容。
 *
 * 只有「从没连上过」才适合用整块覆盖层挡住面板；一旦已有内容，
 * 重连或短暂抖动只应显示非阻塞提示，否则每次重连都会把图表和列表
 * 整屏遮住，观感上就是「刷一下连接中」。
 */
const hasPresentedContent = computed(() => Boolean(baseInfo.value))

/**
 * 不可用原因；仅用于「尚未拿到任何内容」时的阻塞占位。
 *
 * 连接状态本身由页头徽标展示，各面板也自带离线态，因此不再额外渲染
 * 提示条——重复提示只会挤压内容高度。
 */
const unavailableReason = computed<'error' | 'connecting' | 'offline' | null>(() => {
  // 硬错误优先：这是唯一需要用户介入的状态。
  if (connectionStatus.value === 'error') return 'error'
  if (!connected.value) return 'connecting'
  // 节点离线与面板类型无关：实时面板拿不到新数据，历史面板也无法刷新。
  if (!online.value) return 'offline'
  return operationAvailable.value ? null : 'offline'
})
/**
 * 请求的功能域依赖节点侧开关（safe flag），但握手内容尚未到达：
 * 该面板此刻无法提供，应以「连接中/离线」阻塞占位，而不是静默退回概览页，
 * 让用户知道所请求的功能域在等待节点状态。节点状态已知（baseInfo 到达）后
 * 此条件不再成立——此时隐藏/展示由 safe flag 的可见性判定接管。
 */
const requestedOperationBlockedByUnknownNodeState = computed(() => {
  if (baseInfo.value) return false
  const requested = findNodeOperation(resolveNodeOperationId(route.query))
  return Boolean(requested.requiredSafeFlags && requested.requiredSafeFlags.length > 0)
})
/**
 * 阻塞式覆盖层只在没有任何可展示内容、且当前功能确实不可用时出现。
 *
 * 不依赖节点在线的功能（远程安装、授权等）对从未上线的节点同样可用，
 * 离线占位不能挡在它前面，否则新节点装不上客户端就没有恢复入口。
 */
const showBlockingOverlay = computed(() => (
  !hasPresentedContent.value
  && Boolean(unavailableReason.value)
  && (!operationAvailable.value || requestedOperationBlockedByUnknownNodeState.value)
))
/** 面板暂时不可用（掉线或节点离线）时禁用交互，但保留已缓存实例。 */
const stageInert = computed(() => (operationAvailable.value ? undefined : true))
/**
 * 解析应当展示的功能域：优先保持请求的功能域，被权限隐藏时退回首个可见功能域。
 *
 * @param preferred 请求的功能域 id
 * @param permissions 当前节点的有效权限集合
 * @returns 实际可展示的功能域 id
 */
const resolveVisibleOperationId = (
  preferred: string,
  permissions: readonly string[] | null,
): string => {
  const safeFlags = nodeSafeFlags.value
  const preferredSpec = findNodeOperation(preferred)
  if (isNodeOperationVisible(preferredSpec, permissions, safeFlags)) return preferredSpec.id
  const fallback = NODE_OPERATION_SPECS.find((spec) => isNodeOperationVisible(spec, permissions, safeFlags))
  return fallback ? fallback.id : 'overview'
}

const selectOperation = (operationId: string) => {
  const nextOperation = findNodeOperation(operationId)
  if (!isNodeOperationVisible(nextOperation, nodeEffectivePermissions.value, nodeSafeFlags.value)) return
  if (nextOperation.id === activeOperationId.value) return
  activeOperationId.value = nextOperation.id
  const query: LocationQueryRaw = { ...route.query, panel: nextOperation.id, uuid: props.nodeUuid }
  delete query.tab
  void router.replace({ query })
}

watch(activeOperationId, async (operationId) => {
  const generation = ++panelLoadGeneration
  panelError.value = null
  const cachedComponent = loadedPanelComponents.get(operationId)
  if (cachedComponent) {
    activeComponent.value = cachedComponent
    panelLoading.value = false
    return
  }
  // 首次访问该功能时保留当前面板并叠加加载覆盖层：清空 activeComponent 会让
// keep-alive 的子节点短暂为空，破坏其缓存记账，切回时反而全量重挂载。
  panelLoading.value = true
  try {
    const module = await findNodeOperation(operationId).load()
    if (generation !== panelLoadGeneration) return
    loadedPanelComponents.set(operationId, module.default)
    activeComponent.value = module.default
  } catch (error) {
    if (generation !== panelLoadGeneration) return
    activeComponent.value = null
    panelError.value = error instanceof Error ? error.message : String(error)
  } finally {
    if (generation === panelLoadGeneration) panelLoading.value = false
  }
}, { immediate: true })

const nodeEffectivePermissions = ref<string[] | null>(null)
const permissionsStatus = ref<'loading' | 'ready' | 'error'>('loading')
const permissionsError = ref<string | null>(null)
let permissionsLoadGeneration = 0

async function loadNodeEffectivePermissions(uuid: string): Promise<void> {
  const generation = ++permissionsLoadGeneration
  // 切换节点时立即清空上一节点的有效权限，避免并发竞态或旧节点权限短暂泄露
  nodeEffectivePermissions.value = null
  permissionsError.value = null
  if (!uuid) {
    permissionsStatus.value = 'ready'
    return
  }
  permissionsStatus.value = 'loading'
  try {
    const res = await nodeManagerApi.getNodeInfoApi(uuid)
    if (generation !== permissionsLoadGeneration) return
    const raw = (res as { data?: { effectivePermissions?: string[] } } | null)?.data?.effectivePermissions
    if (Array.isArray(raw)) {
      nodeEffectivePermissions.value = raw
      permissionsStatus.value = 'ready'
    } else {
      nodeEffectivePermissions.value = []
      permissionsStatus.value = 'error'
      permissionsError.value = t('node.control.permissions.invalidFormat')
    }
  } catch (err: unknown) {
    if (generation !== permissionsLoadGeneration) return
    nodeEffectivePermissions.value = []
    permissionsStatus.value = 'error'
    permissionsError.value = err instanceof Error ? err.message : t('node.control.permissions.loadFailed')
  }
}

watch(
  () => props.nodeUuid,
  (uuid) => { void loadNodeEffectivePermissions(uuid) },
  { immediate: true },
)

/**
 * 权限加载完成后重新加载节点有效权限。
 *
 * 授权面板内的授权变更会立即影响当前用户自身的可用功能域，必须回到服务端重算，
 * 不能就地推测。
 */
function reloadEffectivePermissions(): void {
  void loadNodeEffectivePermissions(props.nodeUuid)
}

const deleteState = computed(() => baseInfo.value?.delete_state || 'active')
const showDeleteStateBanner = computed(() => (
  deleteState.value === 'uninstalling' || deleteState.value === 'uninstall_failed'
))

const powerNodeName = computed(() => baseInfo.value?.node_name || props.nodeUuid)
const powerActionLabel = computed(() => t(
  powerOperation.value === 'reboot'
    ? 'node.control.systemOperations.actions.reboot'
    : 'node.control.systemOperations.actions.shutdown',
))
const powerHasActiveOperation = computed(() => Boolean(powerActiveOperationStatus.value))
const powerTotalRunningTaskCount = computed(() => {
  if (powerRunningTaskCount.value === null || powerPluginRunningTaskCount.value === null) return null
  return powerRunningTaskCount.value + powerPluginRunningTaskCount.value
})
const powerCanSubmit = computed(() => (
  online.value
  && !powerSummaryLoading.value
  && !powerSubmitting.value
  && powerSystemEnabled.value
  && powerTotalRunningTaskCount.value === 0
  && !powerHasActiveOperation.value
  && (powerOperation.value !== 'shutdown' || powerShutdownConfirmation.value === powerNodeName.value)
))

const configGuideNode = computed(() => ({
  node_uuid: baseInfo.value?.node_uuid || props.nodeUuid,
  node_name: baseInfo.value?.node_name || props.nodeUuid,
  token: '<NODE_TOKEN>',
  server_host: typeof window !== 'undefined' ? window.location.origin : '',
}))

/** 仅声明了专属事件的面板才接收监听器，避免无谓的事件透传。 */
const panelListeners = computed<Record<string, () => void>>(() => {
  const listeners: Record<string, () => void> = {}
  if (activeOperationId.value === 'access-control') {
    listeners['permissions-changed'] = reloadEffectivePermissions
  }
  if (activeOperationId.value === 'overview') {
    listeners['open-storage'] = () => selectOperation('storage')
  }
  return listeners
})

/** 只有声明了专属入参的功能域才拿到对应绑定，其余功能域不接收多余属性。 */
const panelBindings = computed<Record<string, unknown>>(() => {
  if (activeOperationId.value === 'overview') {
    return {
      canInstall: permissionsStatus.value === 'ready'
        && isNodeOperationVisible(findNodeOperation('install'), nodeEffectivePermissions.value, nodeSafeFlags.value),
    }
  }
  if (
    activeOperationId.value === 'system-users'
    || activeOperationId.value === 'access-control'
    || activeOperationId.value === 'install'
  ) {
    return { effectivePermissions: nodeEffectivePermissions.value }
  }
  return {}
})

watch(
  () => [route.query.panel, route.query.tab, nodeEffectivePermissions.value, permissionsStatus.value, nodeSafeFlags.value] as const,
  () => {
    // 权限未就绪：保持 overview，任何受限功能域都不挂载。
    if (permissionsStatus.value === 'loading') return
    const requested = resolveNodeOperationId(route.query)
    const visibleId = resolveVisibleOperationId(requested, nodeEffectivePermissions.value)
    if (visibleId !== activeOperationId.value) {
      activeOperationId.value = visibleId
    }
  },
  { immediate: true },
)
</script>

<template>
  <section class="node-workspace" aria-live="polite" :data-permissions-status="permissionsStatus">
    <v-alert v-if="!hasNodeTarget" type="warning" variant="tonal" data-testid="missing-node-target">
      {{ $t('node.control.messages.missingTarget') }}
    </v-alert>

    <template v-else>
    <node-workspace-header
      :node-uuid="nodeUuid"
      :base-info="baseInfo"
      :online="online"
      :connection-status="connectionStatus"
      :connection-error="connectionError"
      :reconnect-attempt="reconnectAttempt"
      :effective-permissions="nodeEffectivePermissions"
      @switch-node="handleSwitchNode"
      @open-install="selectOperation('install')"
      @open-upgrade="selectOperation('install')"
      @open-config-guide="configGuideOpen = true"
      @power-action="handleHeaderPowerAction"
      @edit-node="editDialogOpen = true"
      @reset-token="handleHeaderResetToken"
      @delete-node="deleteDialogOpen = true"
    />

    <v-alert
      v-if="showDeleteStateBanner"
      :type="deleteState === 'uninstall_failed' ? 'error' : 'warning'"
      variant="tonal"
      density="compact"
      data-testid="node-delete-state-banner"
    >
      <div class="d-flex align-center justify-space-between flex-wrap ga-2 w-100">
        <span>
          {{ deleteState === 'uninstall_failed'
            ? $t('node.control.deleteBanner.uninstallFailed')
            : $t('node.control.deleteBanner.uninstalling') }}
        </span>
        <div class="d-flex align-center ga-2">
          <v-btn
            data-testid="delete-banner-view-progress"
            size="x-small"
            variant="tonal"
            @click="selectOperation('install')"
          >
            {{ $t('node.control.deleteBanner.viewProgress') }}
          </v-btn>
          <template v-if="deleteState === 'uninstall_failed'">
            <v-btn
              data-testid="delete-banner-retry-uninstall"
              size="x-small"
              variant="tonal"
              color="warning"
              @click="deleteDialogOpen = true"
            >
              {{ $t('node.control.deleteBanner.retryUninstall') }}
            </v-btn>
            <v-btn
              data-testid="delete-banner-skip-delete"
              size="x-small"
              variant="flat"
              color="error"
              @click="deleteDialogOpen = true"
            >
              {{ $t('node.control.deleteBanner.skipAndDelete') }}
            </v-btn>
          </template>
        </div>
      </div>
    </v-alert>

    <v-alert
      v-if="permissionsStatus === 'error' && permissionsError"
      type="warning"
      variant="tonal"
      density="compact"
      class="d-flex align-center"
    >
      <div class="d-flex align-center justify-space-between ga-2 w-100">
        <span>{{ permissionsError }}</span>
        <v-btn size="x-small" variant="text" @click="loadNodeEffectivePermissions(nodeUuid)">{{ $t('node.control.permissions.retry') }}</v-btn>
      </div>
    </v-alert>

    <div class="node-workspace__body">
      <node-operation-navigation
        :active-operation-id="activeOperationId"
        :effective-permissions="nodeEffectivePermissions"
        :safe-flags="nodeSafeFlags"
        @select="selectOperation"
      />

      <section
        class="node-workspace__panel"
        tabindex="-1"
        role="region"
        :aria-label="$t(activeOperation.labelKey)"
      >
        <!--
          面板容器始终挂载：切换面板只是换 :is，离线或加载失败也不会卸载
          keep-alive，已缓存面板的筛选条件、滚动位置与会话状态因此全部保留。
          当前功能由左侧导航的选中态与区域的 aria-label 表达，不再渲染视觉标题。
          连接状态由页头徽标承担，各面板自带离线态，这里不叠加提示条。
        -->
        <div
          class="node-workspace__stage"
          :data-active-operation="activeOperationId"
          data-testid="node-workspace-stage"
          :inert="stageInert"
        >
          <keep-alive :include="keptPanelNames">
            <component
              :is="activeComponent || placeholderPanel"
              v-bind="panelBindings"
              :client="client"
              :base-info="baseInfo"
              :node-uuid="baseInfo?.node_uuid || nodeUuid"
              :online="online"
              :connected="connected"
              :usage-data="usageData"
              :initial-path="route.query.path"
              :system-operation-event="systemOperationEvent"
              :system-management-event="systemManagementEvent"
              v-on="panelListeners"
            />
          </keep-alive>
        </div>

        <div v-if="panelLoading" class="node-workspace__overlay" aria-busy="true">
          <v-progress-circular indeterminate size="28" />
        </div>
        <div v-else-if="panelError" class="node-workspace__overlay node-workspace__overlay--top">
          <v-alert type="error" variant="tonal">{{ panelError }}</v-alert>
        </div>
        <!-- 从没连上过且当前功能不可用：此时没有内容可展示，覆盖层才是合适的表达。 -->
        <div v-else-if="showBlockingOverlay" class="node-workspace__overlay">
          <node-offline-overlay :flag="unavailableReason === 'offline'" />
          <div v-if="unavailableReason === 'connecting'" class="node-workspace__connecting">
            <v-progress-circular indeterminate size="20" />
            <span>{{ $t('node.control.summary.connecting') }}</span>
          </div>
        </div>
      </section>
    </div>

    <host-slot slot-id="node.detail.tabs" :props="{ node: baseInfo }" />

    <EditNodeDialog
      v-if="editDialogOpen"
      :flag="editDialogOpen"
      :uuid="nodeUuid"
      @close="editDialogOpen = false"
      @success="editDialogOpen = false; client.refreshOverview()"
    />
    <DeleteNodeDialog
      v-if="deleteDialogOpen"
      v-model="deleteDialogOpen"
      :targets="[{ uuid: nodeUuid, name: baseInfo?.node_name || nodeUuid, online }]"
      @deleted="handleNodeDeleted"
    />
    <ResetTokenResultDialog
      v-if="resetTokenResult.flag"
      :flag="resetTokenResult.flag"
      :token="resetTokenResult.token"
      :node-name="resetTokenResult.nodeName"
      @close="resetTokenResult.flag = false"
    />
    <NodeConfigGuideDialog
      v-if="configGuideOpen"
      :flag="configGuideOpen"
      :node="configGuideNode"
      mode="reset"
      @close="configGuideOpen = false"
    />
    <v-dialog
      v-if="powerDialogOpen"
      v-model="powerDialogOpen"
      max-width="520"
      persistent
      data-testid="header-power-dialog"
    >
      <v-card>
        <v-card-title>{{ powerActionLabel }}</v-card-title>
        <v-card-text>
          <v-progress-linear v-if="powerSummaryLoading" indeterminate color="primary" class="mb-3" />
          <p class="mb-1">{{ $t('node.control.systemOperations.details.node', { name: powerNodeName }) }}</p>
          <p class="mb-1">
            {{ $t('node.control.systemOperations.details.status', {
              status: $t(online ? 'node.control.systemOperations.online' : 'node.control.systemOperations.offline'),
            }) }}
          </p>
          <p class="mb-3">
            {{ $t('node.control.systemOperations.details.runningTasks', {
              count: powerSummaryLoading || powerTotalRunningTaskCount === null
                ? $t('node.control.systemOperations.checking')
                : powerTotalRunningTaskCount,
            }) }}
          </p>

          <v-alert v-if="powerSummaryError" type="error" variant="tonal" density="compact" class="mb-3">
            {{ powerSummaryError }}
          </v-alert>
          <v-alert v-else-if="!powerSummaryLoading && !powerSystemEnabled" type="warning" variant="tonal" density="compact" class="mb-3">
            {{ $t('node.control.systemOperations.hints.disabled') }}
          </v-alert>
          <v-alert
            v-else-if="!powerSummaryLoading && powerTotalRunningTaskCount !== null && powerTotalRunningTaskCount > 0"
            type="warning"
            variant="tonal"
            density="compact"
            class="mb-3"
          >
            {{ $t('node.control.systemOperations.hints.runningTasks', { count: powerTotalRunningTaskCount }) }}
          </v-alert>
          <v-alert
            v-else-if="!powerSummaryLoading && powerHasActiveOperation"
            type="warning"
            variant="tonal"
            density="compact"
            class="mb-3"
          >
            {{ $t('node.control.systemOperations.hints.activeOperation') }}
          </v-alert>

          <v-alert
            :type="powerOperation === 'shutdown' ? 'error' : 'warning'"
            variant="tonal"
            density="compact"
            class="mb-3"
          >
            {{ powerOperation === 'shutdown'
              ? $t('node.control.systemOperations.warnings.shutdown')
              : $t('node.control.systemOperations.warnings.reboot') }}
          </v-alert>

          <v-text-field
            v-model="powerReason"
            density="compact"
            variant="outlined"
            :label="$t('node.control.systemOperations.reason')"
            maxlength="512"
            hide-details="auto"
            class="mb-3"
          />
          <v-text-field
            v-if="powerOperation === 'shutdown'"
            v-model="powerShutdownConfirmation"
            data-testid="power-shutdown-confirm-input"
            density="compact"
            variant="outlined"
            :label="$t('node.control.systemOperations.shutdownConfirmation')"
            :hint="powerNodeName"
            persistent-hint
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" :disabled="powerSubmitting" @click="powerDialogOpen = false">
            {{ $t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            data-testid="power-confirm-submit"
            :color="powerOperation === 'shutdown' ? 'error' : 'warning'"
            variant="flat"
            :loading="powerSubmitting"
            :disabled="!powerCanSubmit"
            @click="submitHeaderPowerAction"
          >
            {{ powerOperation === 'shutdown'
              ? $t('node.control.systemOperations.confirmShutdown')
              : $t('node.control.systemOperations.confirmReboot') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    </template>
  </section>
</template>

<style scoped>
.node-workspace {
  display: grid;
  gap: 12px;
  min-width: 0;
}

.node-workspace__body {
  display: grid;
  grid-template-columns: 224px minmax(0, 1fr);
  min-width: 0;
  /* 窄窗口下内部 nowrap 文本（UUID、路径、表格列）不得把容器撑出视口。 */
  max-width: 100%;
  min-height: 480px;
  /*
   * 高度上限跟随视口：面板内容（长表格、终端、远程桌面）不该把整页
   * 拉到几千像素；超出部分在面板内部滚动，页头与导航保持可见。
   */
  height: clamp(500px, calc(100dvh - 280px), 920px);
  max-height: clamp(500px, calc(100dvh - 280px), 920px);
  /*
   * 用 clip 而不是 hidden：hidden 会让本元素成为滚动容器，左侧导航的
   * sticky 定位就退化失效；clip 只裁剪圆角，滚动仍归属页面。
   */
  overflow: clip;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 12px);
  box-shadow: var(--sm-shadow);
  background: rgb(var(--v-theme-surface));
}

/*
 * 舞台撑满面板剩余高度并在内部滚动：工作区高度已锁定到视口，
 * 长表格、终端和远程桌面因此不会把整页拉长。
 * min-width: 0 让内部 nowrap 内容（UUID、路径、宽表格）不会把栅格撑开。
 */
.node-workspace__stage {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.24) transparent;
}

.node-workspace__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 20px;
}

.node-workspace__panel:focus {
  outline: none;
}

/* 工作区主体已作为一级卡片承载面板，内部子卡统一降级为无框分隔区块，避免卡套卡 */
.node-workspace__panel :deep(.v-card) {
  border: 0 !important;
  border-radius: 0;
  box-shadow: none !important;
  background: transparent;
}

.node-workspace__panel :deep(.v-card > .v-card__underlay) {
  display: none;
}

.node-workspace__panel :deep(.v-card > .v-card-title),
.node-workspace__panel :deep(.v-card > .v-card-text),
.node-workspace__panel :deep(.v-card > .v-card-item) {
  padding-inline: 0;
}

.node-workspace__panel :deep(.v-card > .v-card-title) {
  padding-top: 0;
  padding-bottom: 10px;
  font-weight: 700;
}

.node-workspace__panel :deep(.v-card > .v-card-text) {
  padding-top: 2px;
  padding-bottom: 4px;
}

.node-workspace__panel :deep(.v-card .v-list) {
  padding-block: 0;
  background: transparent;
}

.node-workspace__panel :deep(.v-card .v-list-item) {
  padding-inline: 8px;
  border-radius: 6px;
}

.node-workspace__panel :deep(.v-row .v-card) {
  padding: 12px 16px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.node-workspace__panel :deep(.v-row .v-card > .v-card-title),
.node-workspace__panel :deep(.v-row .v-card > .v-card-text),
.node-workspace__panel :deep(.v-row .v-card > .v-card-item) {
  padding-inline: 16px;
}

.node-workspace__panel :deep(:not(.v-col) > .v-card + .v-card) {
  margin-top: 12px;
  padding-top: 16px;
  border-top: 1px solid rgba(var(--v-border-color), calc(var(--sm-card-border-opacity, 0.12) * 0.85)) !important;
}

/*
 * 覆盖层半透明：网络抖动时缓存面板仍可见，避免整屏被遮挡产生闪烁；
 * 遮罩同时承接点击，防止在不可用状态下误操作面板。
 */
.node-workspace__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 20px;
  background: rgba(var(--v-theme-surface), 0.82);
  backdrop-filter: blur(1px);
}

/* 错误信息从顶部展开，避免长文案在垂直居中时被裁切。 */
.node-workspace__overlay--top {
  align-items: stretch;
  justify-content: flex-start;
}

.node-workspace__connecting {
  display: flex;
  align-items: center;
  gap: 10px;
  color: rgba(var(--v-theme-on-surface), 0.64);
  font-size: 13px;
}

/* 中等宽度下导航收成图标栏，正文因此获得更多横向空间。 */
@media (max-width: 1100px) and (min-width: 761px) {
  .node-workspace__body {
    grid-template-columns: 56px minmax(0, 1fr);
  }

  .node-workspace__panel {
    padding: 16px;
  }
}

@media (max-width: 760px) {
  /*
   * 手机端恢复自然流式高度：单列堆叠下锁定视口高度会让下拉导航与面板
   * 互相挤压，交给页面整体滚动更符合触屏操作。
   */
  .node-workspace__body {
    display: block;
    height: auto;
    max-height: none;
    min-height: 0;
  }

  .node-workspace__stage {
    overflow-y: visible;
  }

  .node-workspace__panel {
    padding: 16px 12px;
  }
}
</style>
