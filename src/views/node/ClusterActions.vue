<template>
  <section class="sm-page sm-page--wide cluster-actions-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-lightning-bolt-outline</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('routes.clusterActions') }}</h1>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="loadAll">
          {{ $t('common.actions.refresh') }}
        </v-btn>
      </div>
    </header>

    <v-alert
      v-if="trackedExecutionUuid"
      :type="executionAlertType"
      variant="tonal"
      class="cluster-actions-query"
    >
      <div class="execution-tracker">
        <div>
          <div class="text-subtitle-2">{{ $t('cluster.action.submitted') }}</div>
          <div class="text-body-2">
            {{ $t('cluster.execution.fields.resultUuid') }}：
            <span class="mono-cell">{{ trackedExecutionUuid }}</span>
          </div>
          <div v-if="executionPhase" class="text-body-2">
            {{ executionPhaseLabel }}
          </div>
          <div v-if="lastResult?.action_id" class="text-body-2">
            {{ $t('cluster.action.actionLabel') }}：
            <span class="mono-cell">{{ lastResult.action_id }}</span>
          </div>
        </div>
        <v-btn variant="tonal" prepend-icon="mdi-open-in-new" @click="openExecution">
          {{ $t('cluster.execution.result.browse') }}
        </v-btn>
      </div>
    </v-alert>

    <section class="sm-panel">
      <div class="sm-panel__body cluster-actions-layout">
        <!-- 动作选择：列表本身就是选择器，不再额外放一个重复的下拉 -->
        <aside class="actions-list">
          <h2 class="actions-list__title">{{ $t('cluster.action.availableActions') }}</h2>
          <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" />
          <v-alert v-else-if="!actions.length" type="info" variant="tonal" density="compact">
            {{ $t('cluster.action.noAvailableActions') }}
          </v-alert>
          <ul v-else class="action-items">
            <li v-for="item in actions" :key="item.action_id">
              <button
                type="button"
                class="action-item"
                :class="{ 'action-item--active': item.action_id === selectedActionId }"
                :aria-pressed="item.action_id === selectedActionId"
                @click="handleActionRowClick($event, { item })"
              >
                <v-icon :icon="item.icon || 'mdi-lightning-bolt-outline'" size="18" />
                <span class="action-item__body">
                  <span class="action-item__label">{{ item.label }}</span>
                  <span class="action-item__meta">{{ item.action_id }}</span>
                </span>
                <v-chip :color="riskColor(item.risk_level)" size="x-small" variant="tonal">
                  {{ riskText(item.risk_level) }}
                </v-chip>
              </button>
            </li>
          </ul>
        </aside>

        <div class="action-runner">
          <div class="runner-header">
            <div>
              <h2>{{ selectedAction?.label || $t('cluster.action.selectAction') }}</h2>
              <p>{{ selectedAction?.description || $t('cluster.action.selectActionHint') }}</p>
            </div>
            <v-chip v-if="selectedAction" :color="riskColor(selectedAction.risk_level)" variant="tonal">
              {{ riskText(selectedAction.risk_level) }}
            </v-chip>
          </div>
          <div v-if="runnerErrors.action.length" class="text-error text-caption mb-2">
            {{ runnerErrors.action[0] }}
          </div>

          <v-row dense>
            <v-col cols="12" md="6">
              <div class="cluster-actions__target" aria-live="polite">
                <span>{{ $t('clusterWorkspace.targetDomain') }}</span>
                <strong>{{ selectedGroupName || $t('clusterWorkspace.selectTarget') }}</strong>
              </div>
              <div v-if="runnerErrors.group.length" class="text-error text-caption mt-2">
                {{ runnerErrors.group[0] }}
              </div>
            </v-col>
            <v-col cols="12" md="6">
              <v-autocomplete
                v-model="selectedNodeUuids"
                :items="nodeOptions"
                item-title="title"
                item-value="value"
                :label="$t('cluster.action.targetNodes')"
                variant="outlined"
                density="compact"
                multiple
                chips
                closable-chips
                :loading="loadingNodes"
                :error-messages="runnerErrors.nodes"
                @update:model-value="runnerErrors.nodes = []"
              />
            </v-col>
          </v-row>

          <div class="node-actions">
            <v-btn size="small" variant="tonal" prepend-icon="mdi-select-all" :disabled="!nodeOptions.length" @click="selectAllNodes">
              {{ $t('cluster.action.selectAllNodes') }}
            </v-btn>
            <v-btn size="small" variant="text" prepend-icon="mdi-close-circle-outline" :disabled="!selectedNodeUuids.length" @click="selectedNodeUuids = []">
              {{ $t('common.actions.clear') }}
            </v-btn>
            <span class="text-caption text-medium-emphasis">{{ $t('cluster.action.selectedCount', { selected: selectedNodeUuids.length, total: nodeOptions.length }) }}</span>
            <span v-if="!loadingNodes && !nodeOptions.length" class="text-caption text-medium-emphasis">
              {{ $t('cluster.action.noOnlineNodes') }}
            </span>
          </div>

          <v-divider class="my-4" />

          <div v-if="selectedAction?.params?.length" class="params-grid">
            <template v-for="param in selectedAction.params" :key="param.name">
              <!-- 执行策略用可视化编辑器，不让用户手写 JSON -->
              <v-expansion-panels
                v-if="isStrategyParam(param)"
                variant="accordion"
                class="strategy-panel"
              >
                <v-expansion-panel elevation="0">
                  <v-expansion-panel-title>
                    <div class="strategy-panel__title">
                      <v-icon size="18">mdi-tune-variant</v-icon>
                      <span>{{ $t('cluster.execution.strategy.title') }}</span>
                    </div>
                  </v-expansion-panel-title>
                  <v-expansion-panel-text>
                    <ExecutionStrategyPanel
                      :model-value="executionStrategy"
                      @update:model-value="updateExecutionStrategy"
                    />
                  </v-expansion-panel-text>
                </v-expansion-panel>
              </v-expansion-panels>
              <template v-else-if="isBoolParam(param)">
                <v-switch
                  v-model="actionParams[param.name]"
                  color="primary"
                  hide-details
                  @update:model-value="clearParamError(param.name)"
                >
                  <template #label>
                    <span>
                      {{ param.name }}
                      <span v-if="param.required" class="sm-required-star" aria-hidden="true">*</span>
                    </span>
                  </template>
                </v-switch>
                <div
                  v-if="(paramErrors[param.name] || []).length"
                  class="text-error text-caption mt-n2"
                >
                  {{ paramErrors[param.name][0] }}
                </div>
              </template>
              <v-select
                v-else-if="hasChoices(param)"
                v-model="actionParams[param.name]"
                :items="param.choices"
                :label="param.name"
                :required="Boolean(param.required)"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                :hint="param.description"
                persistent-hint
                :error-messages="paramErrors[param.name] || []"
                @update:model-value="clearParamError(param.name)"
              />
              <v-text-field
                v-else-if="isNumberParam(param)"
                v-model.number="actionParams[param.name]"
                :label="param.name"
                :required="Boolean(param.required)"
                type="number"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                :hint="param.description"
                persistent-hint
                :error-messages="paramErrors[param.name] || []"
                @update:model-value="clearParamError(param.name)"
              />
              <ClusterCommand
                v-else-if="isLongTextParam(param)"
                v-model="actionParams[param.name]"
                :label="paramLabel(param)"
                label-icon="mdi-console-line"
                :hide-label="false"
                :min-height="140"
                :max-height="350"
                :error-messages="paramErrors[param.name] || []"
                @update:model-value="clearParamError(param.name)"
              />
              <v-text-field
                v-else
                v-model="actionParams[param.name]"
                :label="param.name"
                :required="Boolean(param.required)"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                :hint="param.description"
                persistent-hint
                :error-messages="paramErrors[param.name] || []"
                @update:model-value="clearParamError(param.name)"
              />
            </template>
          </div>
          <v-empty-state v-else icon="mdi-form-textbox" :title="$t('cluster.action.noExtraParams')" />

          <div class="runner-actions">
            <p class="runner-actions__summary">
              {{ $t('cluster.action.executeSummary', {
                action: selectedAction?.label || '—',
                count: selectedNodeUuids.length,
              }) }}
            </p>
            <v-btn
              color="primary"
              prepend-icon="mdi-play"
              :loading="executing"
              :disabled="!selectedAction"
              @click="executeAction()"
            >
              {{ $t('cluster.action.executeAction') }}
            </v-btn>
          </div>

        </div>
      </div>
    </section>

    <GuardConfirmDialog
      v-if="guardPreflight"
      v-model="guardDialogOpen"
      :preflight="guardPreflight"
      :kind-label="selectedAction?.label"
      :summary="guardSummary"
      @confirmed="handleGuardConfirmed"
      @cancelled="handleGuardCancelled"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import node_group from '@/shared/api/node_group'
import { useClusterWorkspaceContext } from '@/modules/groups/workspace/context'
import {
  clusterActionsApi,
  type ClusterActionExecuteResult,
} from '@/shared/api/cluster_actions'
import type { GuardPreflightResult, GuardReceipt } from '@/shared/api/guard'
import GuardConfirmDialog from '@/features/guard-cards/surfaces/GuardConfirmDialog.vue'
import { getProgressApi } from '@/shared/api/cluster_run'
import ClusterCommand from '@/components/cluster/form/ClusterCommand.vue'
import ExecutionStrategyPanel, {
  DEFAULT_EXECUTION_STRATEGY,
  type ExecutionStrategy,
} from '@/components/cluster/cluster_run/ExecutionStrategyPanel.vue'
import { clusterWorkspaceQuery } from '@/modules/groups/workspace/target'

interface ActionParam {
  name: string
  type: string
  required: boolean
  default?: any
  description?: string
  choices?: string[]
}

interface ClusterAction {
  action_id: string
  label: string
  description?: string
  params?: ActionParam[]
  icon?: string
  risk_level: string
  required_permission?: string
  provider_id?: string
}

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const workspace = useClusterWorkspaceContext()

const loading = ref(false)
const loadingNodes = ref(false)
const executing = ref(false)
const actions = ref<ClusterAction[]>([])
const nodes = ref<any[]>([])
const selectedActionId = ref('')
const selectedGroup = computed<number | null>(() => workspace.selectedGroupId.value)
const selectedNodeUuids = ref<string[]>([])
const actionParams = reactive<Record<string, any>>({})
const cloneExecutionStrategy = (): ExecutionStrategy => ({
  ...DEFAULT_EXECUTION_STRATEGY,
  circuit_breaker: { ...DEFAULT_EXECUTION_STRATEGY.circuit_breaker },
})
// 执行策略走可视化编辑器，提交时再序列化为后端要求的 JSON 字符串
const executionStrategy = ref<ExecutionStrategy>(cloneExecutionStrategy())
const lastResult = ref<ClusterActionExecuteResult | null>(null)
const executionPhase = ref('')
const guardDialogOpen = ref(false)
const guardPreflight = ref<GuardPreflightResult | null>(null)
const guardSummary = computed(() => {
  if (!selectedAction.value) return ''
  return t('cluster.action.guardSummary', {
    action: selectedAction.value.label,
    count: selectedNodeUuids.value.length,
  })
})
const runnerErrors = reactive({
  action: [] as string[],
  group: [] as string[],
  nodes: [] as string[],
})
const paramErrors = reactive<Record<string, string[]>>({})
const queryTaskUuid = computed(() => {
  const value = route.query.task_uuid
  return typeof value === 'string' ? value.trim() : Array.isArray(value) && typeof value[0] === 'string' ? value[0].trim() : ''
})
const trackedExecutionUuid = computed(() => lastResult.value?.task_uuid || queryTaskUuid.value)
const executionPhaseLabel = computed(() => {
  const phase = executionPhase.value === 'queued' ? 'pending' : executionPhase.value
  return phase ? t(`cluster.execution.progress.phase.${phase}`) : ''
})
const executionAlertType = computed(() => {
  if (executionPhase.value === 'failed') return 'error'
  if (executionPhase.value === 'aborted' || executionPhase.value === 'partial') return 'warning'
  return executionPhase.value === 'completed' ? 'success' : 'info'
})

const selectedAction = computed(() => actions.value.find(item => item.action_id === selectedActionId.value) || null)
const selectedGroupName = computed(() => workspace.selectedGroup.value?.name || '')
const nodeOptions = computed(() =>
  nodes.value.map(item => ({ title: item.name || item.node_name || item.uuid, value: item.uuid }))
)

function riskColor(value: string) {
  if (value === 'high') return 'red'
  if (value === 'medium') return 'orange'
  return 'green'
}

function riskText(value: string) {
  if (value === 'high') return t('cluster.action.riskHigh')
  if (value === 'medium') return t('cluster.action.riskMedium')
  return t('cluster.action.riskLow')
}

function isBoolParam(param: ActionParam) {
  return param.type === 'bool' || typeof param.default === 'boolean'
}

function isNumberParam(param: ActionParam) {
  return param.type === 'int' || param.type === 'float'
}

function hasChoices(param: ActionParam) {
  return param.type === 'choice' || (Array.isArray(param.choices) && param.choices.length > 0)
}

function isLongTextParam(param: ActionParam) {
  return param.name === 'shell' || param.name.includes('command') || String(param.description || '').length > 40
}

/** 执行策略参数由可视化编辑器接管，不再渲染自由文本框。 */
function isStrategyParam(param: ActionParam) {
  return param.name === 'strategy'
}

const updateExecutionStrategy = (value: ExecutionStrategy) => {
  executionStrategy.value = value
}

function paramLabel(param: ActionParam) {
  return `${param.name}${param.required ? ' *' : ''}`
}

function defaultParamValue(param: ActionParam) {
  if (param.default !== undefined && param.default !== null) return param.default
  if (isBoolParam(param)) return false
  if (hasChoices(param)) return param.choices?.[0] || ''
  if (isNumberParam(param)) return 0
  return ''
}

function resetActionParams() {
  Object.keys(actionParams).forEach(key => delete actionParams[key])
  Object.keys(paramErrors).forEach(key => delete paramErrors[key])
  for (const param of selectedAction.value?.params || []) {
    actionParams[param.name] = defaultParamValue(param)
    paramErrors[param.name] = []
  }
  if (lastResult.value) {
    lastResult.value = null
    executionPhase.value = ''
  }
}

function clearRunnerErrors() {
  runnerErrors.action = []
  runnerErrors.group = []
  runnerErrors.nodes = []
  Object.keys(paramErrors).forEach(key => {
    paramErrors[key] = []
  })
}

function clearParamError(name: string) {
  paramErrors[name] = []
}

function selectAction(action: ClusterAction) {
  selectedActionId.value = action.action_id
}

function handleActionRowClick(_event: MouseEvent, row: { item: ClusterAction }) {
  selectAction(row.item)
}

async function loadActions() {
  const res: any = await clusterActionsApi.list()
  actions.value = Array.isArray(res.data) ? res.data : []
  if (!selectedActionId.value && actions.value[0]) {
    selectedActionId.value = actions.value[0].action_id
  }
}

async function loadResolvedNodes() {
  if (!selectedGroup.value) {
    nodes.value = []
    selectedNodeUuids.value = []
    return
  }
  loadingNodes.value = true
  try {
    const res: any = await node_group.getResolvedNodes(selectedGroup.value)
    nodes.value = Array.isArray(res.data?.nodes) ? res.data.nodes : []
    selectedNodeUuids.value = selectedNodeUuids.value.filter(uuid => nodes.value.some(node => node.uuid === uuid))
  } catch (error) {
    nodes.value = []
    selectedNodeUuids.value = []
    showRequestError(message, null, error, t('cluster.action.loadNodesFailed'))
  } finally {
    loadingNodes.value = false
  }
}

async function loadAll() {
  loading.value = true
  try {
    await loadActions()
    await loadResolvedNodes()
  } catch (error) {
    showRequestError(message, null, error, t('cluster.action.loadFailed'))
  } finally {
    loading.value = false
  }
}

function selectAllNodes() {
  selectedNodeUuids.value = nodeOptions.value.map(item => item.value)
}

function createIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `cluster-action-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

async function loadExecutionPhase(taskUuid: string) {
  try {
    const res: any = await getProgressApi(taskUuid)
    if (trackedExecutionUuid.value === taskUuid && typeof res.data?.phase === 'string') {
      executionPhase.value = res.data.phase
    }
  } catch (error) {
    showRequestError(message, null, error, t('cluster.action.loadFailed'))
  }
}

async function openExecution() {
  const taskUuid = trackedExecutionUuid.value
  if (!taskUuid) return
  await router.push({
    name: 'clusterExecution',
    query: clusterWorkspaceQuery(
      selectedGroup.value,
      { uuid: taskUuid },
    ),
  })
}

function validateRequiredParams() {
  for (const param of selectedAction.value?.params || []) {
    // 策略由可视化面板接管，永远有合法默认值，不参与必填校验
    if (isStrategyParam(param)) continue
    const value = actionParams[param.name]
    const empty = value === undefined || value === null || value === ''
    if (param.required && empty) {
      paramErrors[param.name] = [t('cluster.action.paramRequired', { name: param.name })]
      return false
    }
  }
  return true
}

/** 是否偏离后端默认策略；全默认时不下发，让后端沿用自身默认值。 */
function isStrategyDefault(): boolean {
  const current = executionStrategy.value
  const fallback = DEFAULT_EXECUTION_STRATEGY
  return (
    current.batch_size === fallback.batch_size &&
    current.canary_count === fallback.canary_count &&
    current.timeout_per_node === fallback.timeout_per_node &&
    current.max_retries === fallback.max_retries &&
    current.stop_on_failure === fallback.stop_on_failure &&
    current.circuit_breaker.max_failures === fallback.circuit_breaker.max_failures &&
    current.circuit_breaker.failure_rate === fallback.circuit_breaker.failure_rate &&
    current.circuit_breaker.min_sample === fallback.circuit_breaker.min_sample
  )
}

/** 后端 strategy 参数是 JSON 字符串，这里把可视化结果序列化。 */
function buildStrategyParam(): string {
  return isStrategyDefault() ? '' : JSON.stringify(executionStrategy.value)
}

async function executeAction(guardReceipt = '', asyncGuard = false) {
  clearRunnerErrors()
  if (!selectedAction.value) {
    runnerErrors.action = [t('cluster.action.selectActionRequired')]
    return
  }
  if (!selectedGroup.value) {
    runnerErrors.group = [t('cluster.action.selectClusterRequired')]
    return
  }
  if (!selectedNodeUuids.value.length) {
    runnerErrors.nodes = [t('cluster.action.selectNodesRequired')]
    return
  }
  if (!validateRequiredParams()) return
  executing.value = true
  try {
    const params: Record<string, any> = { ...actionParams }
    // 策略参数由可视化面板生成，覆盖自由文本框留下的旧值
    if ((selectedAction.value.params || []).some(isStrategyParam)) {
      params.strategy = buildStrategyParam()
    }
    const res: any = await clusterActionsApi.execute(
      selectedAction.value.action_id,
      {
        group_id: selectedGroup.value,
        node_uuids: selectedNodeUuids.value,
        params,
        idempotency_key: createIdempotencyKey(),
      },
      { receipt: guardReceipt, asyncGuard },
    )
    lastResult.value = res.data
    if (res.data?.status === 'awaiting_guard') {
      executionPhase.value = ''
      message.showSuccess(null, t('cluster.action.awaitingGuard'))
      return
    }
    message.showApiSuccess(null, res, 'common.feedback.success')
    executionPhase.value = res.data.status
  } catch (error) {
    const preflight = guardPreflightFromError(error)
    if (preflight?.outcome === 'approval') {
      // 审批必须异步落单：自动带异步标记重提，任务以 paused 等待审批。
      executing.value = false
      await executeAction('', true)
      return
    }
    if (preflight?.outcome === 'confirm') {
      guardPreflight.value = preflight
      guardDialogOpen.value = true
      return
    }
    showRequestError(message, null, error, t('cluster.action.executeFailed'))
  } finally {
    executing.value = false
  }
}

function guardPreflightFromError(error: unknown): GuardPreflightResult | null {
  const response = (error as {
    response?: { status?: number; data?: { code?: string; data?: GuardPreflightResult } }
  })?.response
  if (response?.status !== 428 || response.data?.code !== 'GUARD_REQUIRED') return null
  return response.data.data ?? null
}

function handleGuardConfirmed(receipt: GuardReceipt) {
  guardDialogOpen.value = false
  void executeAction(receipt.token)
}

function handleGuardCancelled() {
  guardDialogOpen.value = false
  guardPreflight.value = null
}

watch(selectedActionId, resetActionParams)
watch(selectedGroup, loadResolvedNodes)
watch(queryTaskUuid, taskUuid => {
  if (!taskUuid) return
  lastResult.value = null
  executionPhase.value = ''
  void loadExecutionPhase(taskUuid)
})

onMounted(async () => {
  await loadAll()
  if (queryTaskUuid.value) await loadExecutionPhase(queryTaskUuid.value)
})
</script>

<style scoped>
.cluster-actions-page {
  gap: 16px;
}

/* 执行策略面板：与集群动作页的块状分组保持一致 */
.strategy-panel {
  grid-column: 1 / -1;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 8px;
  overflow: hidden;
}

.strategy-panel__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
}

.cluster-actions-query {
  border-radius: 8px;
}

.execution-tracker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.cluster-actions-layout {
  display: grid;
  grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}

/* 动作选择器 */
.actions-list {
  min-width: 0;
}

.actions-list__title {
  margin: 0 0 10px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.action-items {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.action-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: var(--sm-radius);
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.action-item:hover {
  border-color: rgba(var(--v-theme-primary), 0.45);
  background: rgba(var(--v-theme-primary), 0.05);
}

.action-item:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 1px;
}

/* 选中态同时用背景与左侧色条，避免只靠颜色区分 */
.action-item--active {
  border-color: rgba(var(--v-theme-primary), 0.6);
  background: rgba(var(--v-theme-primary), 0.1);
  box-shadow: inset 3px 0 0 0 rgb(var(--v-theme-primary));
}

.action-item__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.action-item__label {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.action-item__meta {
  overflow: hidden;
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cluster-actions__target {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
  padding: 10px 12px;
  border-left: 3px solid rgb(var(--v-theme-primary));
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-primary), 0.06);
}

.cluster-actions__target span {
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 700;
}

.cluster-actions__target strong {
  min-width: 0;
  overflow: hidden;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.action-runner {
  min-width: 0;
}

.runner-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.runner-header h2 {
  margin: 0;
  font-size: 18px;
}

.runner-header p {
  margin: 4px 0 0;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.node-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: -6px;
}

.params-grid {
  display: grid;
  gap: 12px;
}

.runner-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 12px 16px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.runner-actions__summary {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  line-height: 1.5;
}

.mono-cell {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

@media (max-width: 1180px) {
  .cluster-actions-layout {
    grid-template-columns: 1fr;
  }
}
</style>
