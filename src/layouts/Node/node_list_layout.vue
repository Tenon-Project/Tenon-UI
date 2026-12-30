<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount, onActivated, onDeactivated, computed, nextTick } from 'vue'
import { PollingClient } from '@/shared/polling'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import ToolsBar from "@/components/nodeList/toolsBar.vue"
import nodeList from "@/components/nodeList/nodeList.vue"
import addNode from "@/components/dialogs/node/addNode.vue"
import node_manager from "@/shared/api/node_manager"
import nodeGroupApi from "@/shared/api/node_group"
import EditNode from "@/components/dialogs/node/editNode.vue"
import DeleteNodeDialog, { type DeleteNodeTarget } from "@/components/dialogs/node/DeleteNodeDialog.vue"
import ResetTokenResult from "@/components/dialogs/node/ResetTokenResult.vue"
import ToolsSelectBar from "@/components/public/toolsSelectBar/ToolsSelectBar.vue"
import type { FilterOption } from "@/components/public/toolsSelectBar/ToolsSelectBar.vue"
import SwitchViewsButton from "@/components/nodeList/SwitchViewsButton.vue"
import NodeOperationalSummary from "@/components/nodeList/NodeOperationalSummary.vue"
import NodeQuickDetailDrawer from "@/components/nodeList/NodeQuickDetailDrawer.vue"
import { useWebsiteSettingStore } from "@/store/webSiteSetting"
import confirmDialog from "@/scripts/utils/confirmDialog"
import message from "@/scripts/utils/message"
import { showRequestError } from "@/scripts/utils/apiError"
import { collectOperationTwoFactorCode } from "@/shared/two-factor/operationGate"
import { hasPermission } from "@/shared/session/user"

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const webSiteSettingStore = useWebsiteSettingStore()
const canCreateNode = computed(() => hasPermission('node.create'))

const emit = defineEmits<{
  (e: 'show_token', type: string, data: any): void
}>()

const add_node = ref<boolean>(false)
const edit_node = ref<{ flag: boolean; uuid: string }>({ flag: false, uuid: '' })
const token_alert = ref<boolean>(false)
const currentPage = ref<number>(1)
const maxPage = ref<number>(0)
const nodeListData = ref<any[]>([])
const nodeSummary = ref<Record<string, number>>({ total: 0, online: 0, offline: 0, uninitialized: 0, warning: 0 })
// 首屏就在加载：挂载后立刻发请求，初值若为 false 会先画一帧「暂无节点」再换成骨架屏。
const loading = ref<boolean>(true)
const displayMode = ref<string>("")
const params = ref<any>({})
const resetTokenResult = ref<{ flag: boolean; token: string; nodeName: string }>({ flag: false, token: '', nodeName: '' })
const deleteDialogOpen = ref(false)
const deleteDialogTargets = ref<DeleteNodeTarget[]>([])
const quickDetailUuid = ref('')
const quickDetailOpen = ref(false)
const groupOptions = ref<Array<{ title: string; value: number }>>([])
let requestSeq = 0
let restoringListState = true
const lastUpdatedAt = ref<string>('')
const NODE_LIST_STATE_KEY = 'tenon:node-list-state'
const NODE_LIST_STATE_TTL_MS = 30 * 60 * 1000

function normalizeSavedParams(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const raw = value as Record<string, any>
  const next: Record<string, any> = {}
  if (typeof raw.search === 'string' && raw.search.trim()) {
    next.search = raw.search
  }
  if (Array.isArray(raw.status)) {
    const status = raw.status.filter(item => ['online', 'offline', 'uninitialized'].includes(String(item)))
    if (status.length) next.status = Array.from(new Set(status))
  }
  if (typeof raw.warning === 'boolean') {
    next.warning = raw.warning
  }
  if (typeof raw.auth_restriction === 'boolean') {
    next.auth_restriction = raw.auth_restriction
  }
  if (typeof raw.group_id === 'number' && raw.group_id > 0) next.group_id = raw.group_id
  if (typeof raw.tag === 'string' && raw.tag.trim()) next.tag = raw.tag.trim()
  if (['name_asc', 'name_desc', 'status', 'created_desc'].includes(String(raw.sort))) next.sort = raw.sort
  return next
}

function loadSavedListState() {
  try {
    const raw = localStorage.getItem(NODE_LIST_STATE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const savedAt = Number(parsed.savedAt || 0)
    if (!savedAt || Date.now() - savedAt > NODE_LIST_STATE_TTL_MS) {
      localStorage.removeItem(NODE_LIST_STATE_KEY)
      return null
    }
    return {
      params: normalizeSavedParams(parsed.params),
      page: Number(parsed.page || 1),
    } as { params?: Record<string, any>; page?: number }
  } catch {
    localStorage.removeItem(NODE_LIST_STATE_KEY)
    return null
  }
}

function saveListState() {
  try {
    localStorage.setItem(NODE_LIST_STATE_KEY, JSON.stringify({
      params: params.value || {},
      page: currentPage.value || 1,
      savedAt: Date.now(),
    }))
  } catch {}
}

const options = computed<FilterOption[]>(() => [
  {
    prop: 'status',
    label: t('node.list.filters.status'),
    optional: [
      { label: t('node.list.filters.online'), value: 'online' },
      { label: t('node.list.filters.offline'), value: 'offline' },
      { label: t('node.list.filters.uninitialized'), value: 'uninitialized' }
    ],
    type: 'checkbox'
  },
  {
    prop: 'sort',
    label: t('node.list.filters.sort'),
    optional: [
      { label: t('node.list.sort.nameAsc'), value: 'name_asc' },
      { label: t('node.list.sort.nameDesc'), value: 'name_desc' },
      { label: t('node.list.sort.status'), value: 'status' },
      { label: t('node.list.sort.created'), value: 'created_desc' },
    ],
    type: 'select',
  },
  {
    prop: 'warning',
    label: t('node.list.filters.warning'),
    optional: [
      { label: t('node.list.filters.yes'), value: true },
      { label: t('node.list.filters.no'), value: false }
    ],
    type: 'radio'
  },
  {
    prop: 'auth_restriction',
    label: t('node.list.filters.authRestriction'),
    optional: [
      { label: t('node.list.filters.enabled'), value: true },
      { label: t('node.list.filters.disabled'), value: false }
    ],
    type: 'radio'
  }
])

const hasActiveFilters = computed<boolean>(() => {
  return Object.entries(params.value || {}).some(([, value]) => {
    if (Array.isArray(value)) return value.length > 0
    return value !== null && value !== undefined && value !== ''
  })
})


function getNodeList(searchVal = "", page = 1, signal?: AbortSignal) {
  params.value.search = searchVal || params.value.search || ''
  const seq = ++requestSeq
  if (!signal) loading.value = true
  const query = { ...params.value, page, pageSize: 24 }
  const request = signal ? node_manager.getNodeListApi(query, signal) : node_manager.getNodeListApi(query)
  return request.then((res: any) => {
    if (seq !== requestSeq || signal?.aborted) return
    const data = res.data
    if (!data) return
    maxPage.value = data.maxPage
    currentPage.value = data.currentPage
    nodeListData.value = Array.isArray(data.list) ? data.list : []
    nodeSummary.value = data.summary && typeof data.summary === 'object'
      ? data.summary
      : { total: nodeListData.value.length, online: 0, offline: 0, uninitialized: 0, warning: 0 }
    lastUpdatedAt.value = new Date().toLocaleTimeString()
    if (!signal) saveListState()
  }).catch((err: unknown) => {
    if (seq !== requestSeq || signal?.aborted) return
    if (signal) throw err
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => {
    if (seq === requestSeq) loading.value = false
  })
}

const refresh = new PollingClient(
  signal => getNodeList(params.value.search, currentPage.value, signal),
  { interval: 15_000, enabled: () => !document.hidden && !loading.value },
)
onMounted(() => refresh.start())
onActivated(() => refresh.start())
onDeactivated(() => refresh.stop())
onBeforeUnmount(() => refresh.stop())

function switch_display_mode(mode: string) {
  displayMode.value = mode
}

function refreshFirstPage(searchVal = params.value.search || '') {
  if (currentPage.value === 1) {
    getNodeList(String(searchVal || ''), 1)
    return
  }
  currentPage.value = 1
}

function applyQuickSearch(searchVal: string) {
  params.value.search = searchVal
  refreshFirstPage(searchVal)
}

function applyStatusSummaryFilter(status: 'online' | 'offline' | 'warning') {
  if (status === 'warning') {
    params.value = { ...params.value, warning: true }
  } else {
    params.value = { ...params.value, status: [status] }
  }
  refreshFirstPage(String(params.value.search || ''))
}

const quickDetailNode = computed(() => nodeListData.value.find(node => node.uuid === quickDetailUuid.value) ?? null)

function openQuickDetail(nodeUuid: string) {
  quickDetailUuid.value = nodeUuid
  quickDetailOpen.value = true
}

async function loadGroupOptions() {
  try {
    const response = await nodeGroupApi.getNodeGroupListApi({ page: 1, pageSize: 1000 }) as { data?: { list?: unknown[] } }
    const rows = Array.isArray(response.data?.list) ? response.data.list : []
    groupOptions.value = rows.flatMap((item): Array<{ title: string; value: number }> => {
      if (!item || typeof item !== 'object') return []
      const group = item as { group_id?: unknown; group_name?: unknown }
      return typeof group.group_id === 'number' && typeof group.group_name === 'string'
        ? [{ title: group.group_name, value: group.group_id }]
        : []
    })
  } catch {
    groupOptions.value = []
  }
}

function clearFilters() {
  params.value = { search: '' }
  refreshFirstPage('')
}

function handleDeleteNode(nodeUuid: string) {
  const item = nodeListData.value.find(n => n.uuid === nodeUuid)
  deleteDialogTargets.value = [{
    uuid: nodeUuid,
    name: item?.name || nodeUuid,
    online: Boolean(item?.baseData?.online),
  }]
  deleteDialogOpen.value = true
}

function handleBatchDelete(nodeUuids: string[]) {
  if (!nodeUuids.length) return
  deleteDialogTargets.value = nodeUuids.map((uuid) => {
    const item = nodeListData.value.find(n => n.uuid === uuid)
    return {
      uuid,
      name: item?.name || uuid,
      online: Boolean(item?.baseData?.online),
    }
  })
  deleteDialogOpen.value = true
}

function handleNodesDeleted() {
  getNodeList(params.value.search, currentPage.value)
}

async function handleBatchUpgrade(nodeUuids: string[]) {
  if (!nodeUuids.length) return
  confirmDialog(
    t('node.list.bulk.upgradeConfirmTitle'),
    t('node.list.bulk.upgradeConfirmText', { count: nodeUuids.length }),
    () => {
      void (async () => {
        const code = await collectOperationTwoFactorCode()
        if (code === null) return
        try {
          const res = await node_manager.batchUpgradeNodeAgentsApi({
            node_uuids: nodeUuids,
            channel: 'auto',
            code,
          })
          const items = ((res?.data?.items ?? []) as Array<{ status?: string }>)
          const failed = items.filter((item) => item.status === 'error').length
          if (failed > 0) {
            message.showWarning(null, t('node.list.bulk.upgradePartial', { total: items.length, failed }))
          } else {
            message.showSuccess(null, t('node.list.bulk.upgradeSubmitted', { count: items.length }))
          }
          getNodeList(params.value.search, currentPage.value)
        } catch (err) {
          showRequestError(message, null, err, t('common.feedback.operationFailed'))
        }
      })()
    },
    'info',
  )
}

async function handleResetToken(nodeUuid: string) {
  const nodeName = nodeListData.value.find(n => n.uuid === nodeUuid)?.name || ''
  confirmDialog(
    t('node.list.messages.resetTokenConfirmTitle'),
    t('node.list.messages.resetTokenConfirmText'),
    async () => {
      const code = await collectOperationTwoFactorCode()
      if (code === null) return
      node_manager.reset_token(null, nodeUuid, (token: string) => {
        resetTokenResult.value = { flag: true, token, nodeName }
        emit('show_token', 'reset_token', { token, node_uuid: nodeUuid, node_name: nodeName, server_host: window.location.origin })
      }, code)
    },
    'warning'
  )
}

onMounted(() => {
  const savedState = loadSavedListState()
  params.value = { ...(savedState?.params || {}) }
  if (typeof route.query.search === 'string') {
    params.value.search = route.query.search
  }
  const savedPage = Number(savedState?.page || 1)
  currentPage.value = savedPage > 0 ? savedPage : 1
  getNodeList(params.value.search as string, currentPage.value)
  void loadGroupOptions()
  displayMode.value = webSiteSettingStore.viewMode.nodeList || ''
  void nextTick(() => {
    restoringListState = false
  })
})

watch(currentPage, (val: number) => {
  if (restoringListState) return
  getNodeList(params.value.search, val)
})
</script>

<template>
  <div class="node-list-layout">
    <NodeOperationalSummary :summary="nodeSummary" @filter="applyStatusSummaryFilter" />
    <ToolsSelectBar
      v-model="params"
      :button-label="$t('node.list.add')"
      :search-label="$t('node.list.searchByName')"
      :hide-add-button="!canCreateNode"
      :bar-class="['node-list-toolbar', { 'node-list-toolbar--no-add': !canCreateNode }]"
      button-color="primary"
      button-variant="flat"
      search-variant="outlined"
      surface="flat"
      @add-button-click="add_node=true"
      @search:input="getNodeList()"
      @option:click="getNodeList()"
      :options="options"
    >
      <template #after>
        <v-select
          v-model="params.group_id"
          class="node-list-toolbar__group"
          :items="groupOptions"
          density="compact"
          variant="outlined"
          hide-details
          clearable
          prepend-inner-icon="mdi-server-network"
          :label="$t('node.list.filters.group')"
          @update:model-value="refreshFirstPage()"
        />
        <v-text-field
          v-model="params.tag"
          class="node-list-toolbar__tag"
          density="compact"
          variant="outlined"
          hide-details
          clearable
          prepend-inner-icon="mdi-tag-outline"
          :label="$t('node.list.filters.tag')"
          @update:model-value="refreshFirstPage()"
        />
      </template>
      <template #append>
        <SwitchViewsButton @switch_display_mode="switch_display_mode"/>
      </template>
    </ToolsSelectBar>
    <node-list
      :nodeList="nodeListData"
      :display-mode="displayMode"
      :loading="loading"
      :has-active-filters="hasActiveFilters"
      @action:add_node="add_node = true"
      @action:clear_filters="clearFilters"
      @action:click_tag="args => applyQuickSearch(`tag:${args}`)"
      @action:click_status="args => applyQuickSearch(`status:${args}`)"
      @action:del_node="handleDeleteNode"
      @action:batch_delete="handleBatchDelete"
      @action:batch_upgrade="handleBatchUpgrade"
      @action:reset_token="handleResetToken"
      @action:edit="args => {edit_node.uuid = args; edit_node.flag = true}"
      @action:quick_detail="openQuickDetail"
    />
    <div class="dialogs">
      <add-node
        :flag="add_node"
        @close="add_node = false"
        @success="getNodeList(params.search, currentPage)"
      />
      <edit-node
        :flag="edit_node.flag"
        :uuid="edit_node.uuid"
        @close="edit_node.flag = false; edit_node.uuid = ''"
        @success="getNodeList(params.search, currentPage)"
      />
      <reset-token-result
        :flag="resetTokenResult.flag"
        :token="resetTokenResult.token"
        :node-name="resetTokenResult.nodeName"
        @close="resetTokenResult.flag = false"
      />
      <DeleteNodeDialog
        v-model="deleteDialogOpen"
        :targets="deleteDialogTargets"
        @deleted="handleNodesDeleted"
      />
      <NodeQuickDetailDrawer
        v-model:open="quickDetailOpen"
        :node="quickDetailNode"
        @edit="args => { quickDetailOpen = false; edit_node.uuid = args; edit_node.flag = true }"
        @delete="args => { quickDetailOpen = false; handleDeleteNode(args) }"
      />
    </div>
    <div class="node-list-refresh-meta" v-if="lastUpdatedAt">
      <v-icon icon="mdi-clock-outline" size="15" />
      <span>{{ $t('common.actions.refresh') }} {{ lastUpdatedAt }}</span>
    </div>
    <div class="node-list-pagination" v-if="maxPage > 1">
      <v-pagination
        v-model="currentPage"
        :length="maxPage"
        :total-visible="6"
        prev-icon="mdi:mdi-menu-left"
        next-icon="mdi:mdi-menu-right"
        rounded="circle"
      ></v-pagination>
    </div>
  </div>
</template>

<style scoped>
.node-list-layout {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

:deep(.node-list-toolbar) {
  display: grid;
  grid-template-columns: auto minmax(220px, 1fr) minmax(150px, .45fr) minmax(150px, .42fr) auto;
  align-items: center;
  gap: 10px;
  padding: 0;
  margin-bottom: 0;
  border-radius: var(--sm-radius);
}

:deep(.node-list-toolbar--no-add) {
  grid-template-columns: minmax(220px, 1fr) minmax(150px, .45fr) minmax(150px, .42fr) auto;
}

:deep(.node-list-toolbar .switch-view-button) {
  order: 10;
}

:deep(.node-list-toolbar__group),
:deep(.node-list-toolbar__tag) {
  min-width: 150px;
}

:deep(.node-list-toolbar .v-btn:not(:last-child)),
:deep(.node-list-toolbar .v-text-field:not(:last-child)) {
  margin-right: 0;
}

:deep(.node-list-toolbar > .v-btn:first-child) {
  min-height: 40px;
  padding-inline: 18px;
  font-weight: 700;
  letter-spacing: 0;
}

:deep(.node-list-toolbar .search) {
  min-width: 0;
}

:deep(.node-list-toolbar__group),
:deep(.node-list-toolbar__tag) {
  min-width: 0;
}

:deep(.node-list-toolbar .v-field) {
  border-radius: var(--sm-radius);
}

.node-list-pagination {
  display: flex;
  justify-content: center;
  padding: 4px 0 8px;
}

.node-list-refresh-meta {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 5px;
  min-height: 22px;
  margin-top: 8px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 12px;
}

@media screen and (max-width: 780px) {
  :deep(.node-list-toolbar) {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  :deep(.node-list-toolbar > .v-btn:first-child) {
    grid-column: 1;
    grid-row: 2;
    width: auto;
  }

  :deep(.node-list-toolbar .search) {
    grid-column: 1 / -1;
    grid-row: 1;
  }

  :deep(.node-list-toolbar__group),
  :deep(.node-list-toolbar__tag) {
    grid-column: span 1;
  }

  :deep(.node-list-toolbar .switch-view-button) {
    grid-column: 2;
    grid-row: 2;
  }
}

@media screen and (max-width: 520px) {
  :deep(.node-list-toolbar) {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  :deep(.node-list-toolbar > .v-btn:first-child),
  :deep(.node-list-toolbar .search),
  :deep(.node-list-toolbar__group),
  :deep(.node-list-toolbar__tag),
  :deep(.node-list-toolbar .switch-view-button) {
    grid-column: 1;
    grid-row: auto;
  }

  :deep(.node-list-toolbar > .v-btn:first-child),
  :deep(.node-list-toolbar .switch-view-button) {
    width: 100%;
  }
}

</style>
