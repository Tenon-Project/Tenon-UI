<script setup lang="ts">
import AppEmptyState from '@/components/common/AppEmptyState.vue'
/**
 * SystemUsersPanel — 节点系统用户管理。
 *
 * 列表区分节点本地用户（只读）与受管用户（可创建/编辑/锁定/删除/清理）；
 * 查询与写操作都经 Panel 落库的操作句柄（202 + operation_id）驱动，
 * 这里轮询 `getSystemUserOperationApi` 直到终态。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  cleanupSystemUsersApi,
  createSystemUserApi,
  deleteSystemUserApi,
  getSystemUserOperationApi,
  querySystemUsersApi,
  updateSystemUserApi,
  type SystemUserUpdateRequest,
} from '@/shared/api/node_manager'
import { showRequestError } from '@/scripts/utils/apiError'
import message from '@/scripts/utils/message'
import { PollingClient } from '@/shared/polling'
import NodeOfflineOverlay from '@/components/nodeControl/nodeOfflineOverlay.vue'
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'
import type { NodeControlBaseInfo } from '@/modules/nodes/node-control/protocol'

defineOptions({ name: 'SystemUsersPanel' })

const SHELL_OPTIONS = ['/usr/sbin/nologin', '/bin/bash', '/bin/sh', '/bin/zsh']

interface SystemUserRow {
  username: string
  uid: number
  group_name: string
  shell: string
  home: string
  extra_groups: string[]
  locked: boolean
  source: 'system' | 'managed'
  kind: string
  tags: string[]
  owner_plugin_id: string
  status: string
  quota_bytes: number
  quota_enforced: boolean
  quota_used_bytes: number | null
  active_refs: number
  last_active_at: number | null
  created_by: string
  note: string
}

interface OperationHandle {
  operation_id: string
  status: string
  result?: Record<string, unknown>
  error_code?: string
  error_message?: string
}

const props = withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
  effectivePermissions?: readonly string[] | null
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
  effectivePermissions: null,
})

const { t } = useI18n()

const effectiveNodeUuid = computed(() => props.baseInfo?.node_uuid || props.nodeUuid)

// ---- 页面状态（每类异步页面必备） ----
const loading = ref(false)
const loadError = ref('')
const users = ref<SystemUserRow[]>([])
const total = ref(0)
const sourceFilter = ref<'all' | 'managed' | 'system'>('all')
const searchKeyword = ref('')
const includeUsage = ref(true)
const unsupported = ref(false)
const filteredUsers = computed(() => {
  const kw = searchKeyword.value.trim().toLowerCase()
  if (!kw) return users.value
  return users.value.filter(
    (row) => row.username.toLowerCase().includes(kw)
      || String(row.uid).includes(kw)
      || (row.note || '').toLowerCase().includes(kw),
  )
})
// 服务端分页：节点侧 UserQuery 每页上限 500。
const page = ref(1)
const pageSize = ref(50)

// ---- 写操作状态 ----
const submitting = ref(false)
let contextController = new AbortController()
let queryController: AbortController | null = null

const idempotencyKey = () => `ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** 请求体字段顺序与 DRF 校验严格对齐；未知字段会被拒绝。 */
const activeHandle = ref<OperationHandle | null>(null)

const selectedUsernames = ref<string[]>([])
const detailOpen = ref(false)
const detailUser = ref<SystemUserRow | null>(null)

const canManage = computed(() => props.online && !unsupported.value && Boolean(props.effectivePermissions?.some((permission) => permission === '*' || permission === 'node.system_user.manage')))

const managedFilteredUsers = computed(() => filteredUsers.value.filter((row) => row.source === 'managed'))
const allManagedSelected = computed(() => (
  managedFilteredUsers.value.length > 0
  && managedFilteredUsers.value.every((row) => selectedUsernames.value.includes(row.username))
))
const someManagedSelected = computed(() => (
  !allManagedSelected.value
  && managedFilteredUsers.value.some((row) => selectedUsernames.value.includes(row.username))
))

const toggleSelectAllManaged = () => {
  const managedNames = managedFilteredUsers.value.map((row) => row.username)
  if (allManagedSelected.value) {
    const removeSet = new Set(managedNames)
    selectedUsernames.value = selectedUsernames.value.filter((name) => !removeSet.has(name))
  } else {
    selectedUsernames.value = Array.from(new Set([...selectedUsernames.value, ...managedNames]))
  }
}

const openDetail = (row: SystemUserRow) => {
  detailUser.value = row
  detailOpen.value = true
}

const stopPolling = () => {
  contextController.abort()
  queryController?.abort()
  contextController = new AbortController()
  queryController = null
  activeHandle.value = null
  loading.value = false
  submitting.value = false
}

const applyResultToRows = (handle: OperationHandle) => {
  const result = handle.result || {}
  if (result.users && Array.isArray(result.users)) {
    users.value = result.users as SystemUserRow[]
    total.value = Number(result.total ?? result.users.length)
  }
}

/** 等待操作终态，取消与页面隐藏时停止发出查询。 */
const awaitOperation = (
  nodeUuid: string,
  operationId: string,
  parentSignal: AbortSignal = contextController.signal,
): Promise<OperationHandle | null> => new Promise((resolve, reject) => {
  const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(310_000)])
  let settled = false
  const finish = (handle: OperationHandle | null, error?: unknown) => {
    if (settled) return
    settled = true
    poller.stop()
    signal.removeEventListener('abort', cancel)
    if (error) reject(error)
    else resolve(handle)
  }
  const cancel = () => finish(parentSignal.aborted ? null : {
    operation_id: operationId, status: 'timeout',
    error_message: t('node.control.systemUsers.messages.operationTimeout'),
  })
  const poller = new PollingClient(async (requestSignal) => {
    try {
      const { data } = await getSystemUserOperationApi(
        nodeUuid, operationId, AbortSignal.any([signal, requestSignal]),
      )
      if (signal.aborted) return
      const handle = data as OperationHandle | undefined
      if (handle && !['pending', 'sent'].includes(handle.status)) {
        finish(handle)
        return
      }
    } catch (error) {
      if (signal.aborted) return
      const status = (error as { response?: { status?: number } })?.response?.status
      if (status && status >= 400 && status < 500) {
        finish(null, error)
        return
      }
      throw error
    }
    throw new Error('Operation is pending')
  }, {
    interval: 1000, backoffMultiplier: 1.6, maxInterval: 5000,
    enabled: () => document.visibilityState !== 'hidden',
  })
  signal.addEventListener('abort', cancel, { once: true })
  if (signal.aborted) cancel()
  else poller.start()
})

const loadUsers = async () => {
  const nodeUuid = effectiveNodeUuid.value
  if (!nodeUuid || !props.online) return
  queryController?.abort()
  queryController = new AbortController()
  const signal = AbortSignal.any([contextController.signal, queryController.signal])
  loading.value = true
  loadError.value = ''
  try {
    const { data } = await querySystemUsersApi(nodeUuid, {
      source: sourceFilter.value,
      include_usage: includeUsage.value,
      page: page.value,
      pageSize: pageSize.value,
      idempotency_key: idempotencyKey(),
    }, signal)
    if (signal.aborted) return
    const handle = data as OperationHandle | undefined
    if (!handle) throw new Error('empty operation handle')
    activeHandle.value = handle
    const done = await awaitOperation(nodeUuid, handle.operation_id, signal)
    if (!done || signal.aborted) return
    loading.value = false
    activeHandle.value = null
    if (done.status === 'succeeded') {
      unsupported.value = false
      applyResultToRows(done)
    } else {
      loadError.value = done.error_message || t('node.control.systemUsers.messages.loadFailed')
    }
  } catch (error) {
    if (signal.aborted) return
    loading.value = false
    activeHandle.value = null
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 403) {
      unsupported.value = true
      loadError.value = t('node.control.systemUsers.messages.unsupported')
    } else {
      loadError.value = t('node.control.systemUsers.messages.loadFailed')
      showRequestError(message, null, error)
    }
  }
}

watch([effectiveNodeUuid, sourceFilter, includeUsage, page, pageSize, () => props.online], () => {
  stopPolling()
  users.value = []
  total.value = 0
  selectedUsernames.value = []
  detailOpen.value = false
  detailUser.value = null
  void loadUsers()
}, { immediate: true })

usePanelRefresh(() => {
  if (props.online && effectiveNodeUuid.value) void loadUsers()
}, {
  staleMs: 60_000,
  pause: stopPolling,
})

onBeforeUnmount(stopPolling)

// ---- 创建 / 编辑 / 删除 / 清理 ----
const showCreateDialog = ref(false)
const showEditDialog = ref(false)
const showDeleteDialog = ref(false)
const showCleanupDialog = ref(false)
const createUserForm = ref({
  username: '',
  shell: '/usr/sbin/nologin',
  extra_groups: '' as string,
  tags: [] as string[],
  create_home: true,
  note: '',
})
const editUserForm = ref<{ username: string; shell: string; extra_groups: string; locked: boolean | null; note: string }>({
  username: '',
  shell: '/usr/sbin/nologin',
  extra_groups: '',
  locked: null,
  note: '',
})
const deleteUserForm = ref({ username: '', remove_home: false })
const cleanupForce = ref(false)
const editTarget = ref<SystemUserRow | null>(null)

const splitGroups = (raw: string): string[] => raw.split(/[,\s]+/).map((item) => item.trim()).filter(Boolean)

const openEdit = (row: SystemUserRow) => {
  editTarget.value = row
  editUserForm.value = {
    username: row.username,
    shell: row.shell || '/usr/sbin/nologin',
    extra_groups: row.extra_groups.join(', '),
    locked: row.locked,
    note: row.note,
  }
  showEditDialog.value = true
}

const submitCreate = async () => {
  const nodeUuid = effectiveNodeUuid.value
  if (!nodeUuid || submitting.value) return
  const signal = contextController.signal
  submitting.value = true
  try {
    const normalizedShell = String(createUserForm.value.shell || '/usr/sbin/nologin').trim() || '/usr/sbin/nologin'
    const normalizedTags = (createUserForm.value.tags || [])
      .map((tag) => String(tag).trim())
      .filter(Boolean)
    const { data } = await createSystemUserApi(nodeUuid, {
      node_uuid: nodeUuid,
      username: createUserForm.value.username.trim(),
      shell: normalizedShell,
      extra_groups: splitGroups(createUserForm.value.extra_groups),
      tags: normalizedTags,
      create_home: createUserForm.value.create_home,
      note: createUserForm.value.note,
      idempotency_key: idempotencyKey(),
    })
    if (signal.aborted) return
    const handle = data as OperationHandle | undefined
    showCreateDialog.value = false
    if (handle) {
      const done = await awaitOperation(nodeUuid, handle.operation_id, signal)
      if (!done || signal.aborted) return
      submitting.value = false
      if (done.status === 'succeeded') {
        message.showSuccess(null, t('node.control.systemUsers.messages.createSuccess'))
        void loadUsers()
      } else {
        message.showError(null, done.error_message || t('node.control.systemUsers.messages.createFailed'))
      }
    }
  } catch (error) {
    if (signal.aborted) return
    submitting.value = false
    showRequestError(message, null, error)
  } finally {
    if (!signal.aborted) submitting.value = false
  }
}

const submitUpdate = async () => {
  const nodeUuid = effectiveNodeUuid.value
  const row = editTarget.value
  if (!nodeUuid || !row || submitting.value) return
  const signal = contextController.signal
  const request: SystemUserUpdateRequest = {
    node_uuid: nodeUuid,
    username: row.username,
    idempotency_key: idempotencyKey(),
  }
  const form = editUserForm.value
  if (form.shell && form.shell !== row.shell) request.shell = form.shell
  if (form.extra_groups.trim() !== row.extra_groups.join(', ')) request.extra_groups = splitGroups(form.extra_groups)
  if (form.locked !== null && form.locked !== row.locked) request.locked = form.locked
  if (form.note !== row.note) request.note = form.note
  if (Object.keys(request).length <= 3) {
    message.showWarning(null, t('node.control.systemUsers.messages.noChanges'))
    return
  }
  submitting.value = true
  try {
    const { data } = await updateSystemUserApi(nodeUuid, request)
    if (signal.aborted) return
    const handle = data as OperationHandle | undefined
    showEditDialog.value = false
    if (handle) {
      const done = await awaitOperation(nodeUuid, handle.operation_id, signal)
      if (!done || signal.aborted) return
      submitting.value = false
      if (done.status === 'succeeded') {
        message.showSuccess(null, t('node.control.systemUsers.messages.updateSuccess'))
        void loadUsers()
      } else {
        message.showError(null, done.error_message || t('node.control.systemUsers.messages.updateFailed'))
      }
    }
  } catch (error) {
    if (signal.aborted) return
    submitting.value = false
    showRequestError(message, null, error)
  } finally {
    if (!signal.aborted) submitting.value = false
  }
}

const submitDelete = async () => {
  const nodeUuid = effectiveNodeUuid.value
  if (!nodeUuid || submitting.value) return
  const signal = contextController.signal
  submitting.value = true
  try {
    const { data } = await deleteSystemUserApi(nodeUuid, {
      node_uuid: nodeUuid,
      username: deleteUserForm.value.username,
      remove_home: deleteUserForm.value.remove_home,
      idempotency_key: idempotencyKey(),
    })
    if (signal.aborted) return
    const handle = data as OperationHandle | undefined
    showDeleteDialog.value = false
    if (handle) {
      const done = await awaitOperation(nodeUuid, handle.operation_id, signal)
      if (!done || signal.aborted) return
      submitting.value = false
      if (done.status === 'succeeded') {
        message.showSuccess(null, t('node.control.systemUsers.messages.deleteSuccess'))
        void loadUsers()
      } else {
        message.showError(null, done.error_message || t('node.control.systemUsers.messages.deleteFailed'))
      }
    }
  } catch (error) {
    if (signal.aborted) return
    submitting.value = false
    showRequestError(message, null, error)
  } finally {
    if (!signal.aborted) submitting.value = false
  }
}

const openCleanup = () => {
  if (!selectedUsernames.value.length) return
  showCleanupDialog.value = true
}

const submitCleanup = async () => {
  const nodeUuid = effectiveNodeUuid.value
  if (!nodeUuid || submitting.value) return
  const signal = contextController.signal
  submitting.value = true
  try {
    const { data } = await cleanupSystemUsersApi(nodeUuid, {
      node_uuid: nodeUuid,
      usernames: [...selectedUsernames.value],
      force: cleanupForce.value,
      idempotency_key: idempotencyKey(),
    })
    if (signal.aborted) return
    const handle = data as OperationHandle | undefined
    showCleanupDialog.value = false
    selectedUsernames.value = []
    if (handle) {
      const done = await awaitOperation(nodeUuid, handle.operation_id, signal)
      if (!done || signal.aborted) return
      submitting.value = false
      if (done.status === 'succeeded') {
        message.showSuccess(null, t('node.control.systemUsers.messages.cleanupSuccess'))
        void loadUsers()
      } else {
        message.showError(null, done.error_message || t('node.control.systemUsers.messages.cleanupFailed'))
      }
    }
  } catch (error) {
    if (signal.aborted) return
    submitting.value = false
    showRequestError(message, null, error)
  } finally {
    if (!signal.aborted) submitting.value = false
  }
}

const toggleSelection = (username: string) => {
  selectedUsernames.value = selectedUsernames.value.includes(username)
    ? selectedUsernames.value.filter((item) => item !== username)
    : [...selectedUsernames.value, username]
}

const formatBytes = (value: number | null): string => {
  if (value === null || value === undefined) return t('node.control.systemUsers.usage.unknown')
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(1)} MB`
  return `${(value / 1024 ** 3).toFixed(2)} GB`
}

const formatTime = (value: number | null): string => {
  if (!value) return t('node.control.systemUsers.usage.never')
  return new Date(value * 1000).toLocaleString()
}

const statusColor = (row: SystemUserRow): string => {
  if (row.status === 'failed' || row.status === 'orphan') return 'error'
  if (row.locked) return 'warning'
  if (row.status === 'idle') return 'info'
  return 'success'
}

const quotaLabel = (row: SystemUserRow): string => {
  if (!row.quota_bytes) return t('node.control.systemUsers.quota.unlimited')
  return row.quota_enforced
    ? t('node.control.systemUsers.quota.enforced')
    : t('node.control.systemUsers.quota.patrol')
}

const tagColor = (tag: string): string => {
  if (tag.startsWith('temp:platform')) return 'blue'
  if (tag.startsWith('temp:job')) return 'cyan'
  if (tag.startsWith('custom:')) return 'purple'
  return 'grey'
}
</script>

<template>
  <div class="system-users-panel">
    <node-offline-overlay v-if="!online" :flag="true" />

    <template v-else>
    <v-progress-linear v-if="submitting" indeterminate color="primary" class="mb-2" data-test="system-users-submitting" />

    <div class="system-users-toolbar">
      <v-select
        v-model="sourceFilter"
        :items="[
          { value: 'all', title: t('node.control.systemUsers.source.all') },
          { value: 'managed', title: t('node.control.systemUsers.source.managed') },
          { value: 'system', title: t('node.control.systemUsers.source.system') },
        ]"
        :label="t('node.control.systemUsers.source.label')"
        density="compact"
        variant="outlined"
        hide-details
        class="system-users-source"
        data-test="system-users-source-filter"
      />
      <v-switch
        v-model="includeUsage"
        color="primary"
        inset
        :label="t('node.control.systemUsers.usage.include')"
        density="compact"
        hide-details
        data-test="system-users-include-usage"
      />
      <v-text-field
        v-model="searchKeyword"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        prepend-inner-icon="mdi-magnify"
        :placeholder="t('node.control.systemUsers.searchPlaceholder')"
        style="max-width: 220px"
      />
      <v-btn
        size="small"
        variant="tonal"
        icon="mdi-refresh"
        :loading="loading"
        :disabled="!online"
        :aria-label="t('common.actions.refresh')"
        :title="t('common.actions.refresh')"
        @click="loadUsers"
      />
      <v-spacer />
      <v-btn
        v-if="canManage && selectedUsernames.length"
        color="error"
        variant="tonal"
        prepend-icon="mdi-delete-sweep-outline"
        :disabled="submitting"
        data-test="system-users-batch-cleanup"
        @click="openCleanup"
      >
        {{ t('node.control.systemUsers.actions.cleanupSelected', { count: selectedUsernames.length }) }}
      </v-btn>
      <v-btn
        v-if="canManage"
        color="primary"
        prepend-icon="mdi-account-plus-outline"
        data-test="system-users-create"
        @click="showCreateDialog = true"
      >
        {{ t('node.control.systemUsers.actions.create') }}
      </v-btn>
    </div>

    <div v-if="loading" class="py-8 text-center">
      <v-progress-circular indeterminate color="primary" data-test="system-users-loading" />
    </div>

    <v-alert v-else-if="loadError" type="error" variant="tonal" class="mb-4" data-test="system-users-error">
      {{ loadError }}
      <v-btn variant="text" size="small" class="ml-2" @click="loadUsers">
        {{ t('node.control.systemUsers.actions.retry') }}
      </v-btn>
    </v-alert>

    <AppEmptyState
      v-else-if="!users.length"
      compact illustration="no-users"
      :title="t('node.control.systemUsers.empty.title')"
      :description="t('node.control.systemUsers.empty.text')"
      data-test="system-users-empty"
    />

    <template v-else>
      <div class="system-users-table-wrap" tabindex="0" role="region" :aria-label="t('node.control.tabs.systemUsers')">
        <table class="system-users-table">
          <thead>
            <tr>
              <th scope="col">
                <div class="system-users-account__identity">
                  <v-checkbox
                    v-if="canManage && managedFilteredUsers.length"
                    :model-value="allManagedSelected"
                    :indeterminate="someManagedSelected"
                    color="primary"
                    hide-details
                    density="compact"
                    :aria-label="t('node.control.systemUsers.actions.selectAll')"
                    data-test="system-users-select-all"
                    @update:model-value="toggleSelectAllManaged"
                  />
                  <span>{{ t('node.control.systemUsers.columns.account') }}</span>
                </div>
              </th>
              <th scope="col">{{ t('node.control.systemUsers.columns.status') }}</th>
              <th scope="col">{{ t('node.control.systemUsers.fields.shell') }}</th>
              <th scope="col">{{ t('node.control.systemUsers.columns.storage') }}</th>
              <th scope="col">{{ t('node.control.systemUsers.fields.lastActive') }}</th>
              <th v-if="canManage" scope="col" class="system-users-actions">{{ t('node.control.systemUsers.columns.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in filteredUsers"
              :key="`${row.source}-${row.username}`"
              class="system-users-row--clickable"
              data-test="system-users-row"
              @click="openDetail(row)"
            >
              <th scope="row" class="system-users-account">
                <div class="system-users-account__identity">
                  <v-checkbox
                    v-if="canManage && row.source === 'managed'"
                    :model-value="selectedUsernames.includes(row.username)"
                    color="primary" hide-details density="compact"
                    :aria-label="row.username"
                    :data-test="`system-users-select-${row.username}`"
                    @click.stop
                    @update:model-value="toggleSelection(row.username)"
                  />
                  <v-icon v-else :icon="row.source === 'managed' ? 'mdi-account-outline' : 'mdi-account-cog-outline'" size="19" :color="row.source === 'managed' ? 'primary' : undefined" />
                  <div class="system-users-account__name">
                    <strong>{{ row.username }}</strong>
                    <span>UID {{ row.uid }} · {{ t(`node.control.systemUsers.source.${row.source}`) }}</span>
                  </div>
                </div>
                <div v-if="row.tags.length" class="system-users-tags">
                  <v-chip v-for="tag in row.tags" :key="tag" size="x-small" variant="tonal" :color="tagColor(tag)">{{ tag }}</v-chip>
                </div>
              </th>
              <td :data-label="t('node.control.systemUsers.columns.status')">
                <v-chip size="small" variant="tonal" :color="row.locked ? 'warning' : statusColor(row)">
                  {{ t(`node.control.systemUsers.status.${row.locked ? 'locked' : row.status || 'active'}`) }}
                </v-chip>
              </td>
              <td :data-label="t('node.control.systemUsers.fields.shell')"><code class="system-users-shell">{{ row.shell || '—' }}</code></td>
              <td :data-label="t('node.control.systemUsers.columns.storage')">
                <template v-if="row.source === 'managed'">
                  <span>{{ row.quota_used_bytes === null ? t('node.control.systemUsers.usage.unknown') : formatBytes(row.quota_used_bytes) }}</span>
                  <small>{{ quotaLabel(row) }}</small>
                </template>
                <span v-else class="text-disabled">—</span>
              </td>
              <td :data-label="t('node.control.systemUsers.fields.lastActive')">
                <span class="system-users-time">{{ row.last_active_at ? formatTime(row.last_active_at) : '—' }}</span>
              </td>
              <td v-if="canManage" class="system-users-actions" @click.stop>
                <template v-if="row.source === 'managed'">
                  <v-btn size="small" variant="text" icon="mdi-pencil-outline" color="primary"
                    :aria-label="`${t('node.control.systemUsers.actions.edit')} ${row.username}`"
                    :data-test="`system-users-edit-${row.username}`" @click="openEdit(row)" />
                  <v-menu>
                    <template #activator="{ props: menuProps }">
                      <v-btn size="small" variant="text" icon="mdi-dots-vertical" v-bind="menuProps"
                        :aria-label="`${t('node.control.systemUsers.actions.more')} ${row.username}`"
                        :data-test="`system-users-more-${row.username}`" />
                    </template>
                    <v-list>
                      <v-list-item class="text-error" prepend-icon="mdi-delete-outline" :title="t('node.control.systemUsers.actions.delete')"
                        :data-test="`system-users-delete-${row.username}`"
                        @click="deleteUserForm = { username: row.username, remove_home: false }; showDeleteDialog = true" />
                    </v-list>
                  </v-menu>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="system-users-count">{{ t('node.control.systemUsers.count', { count: total }) }}</div>

      <v-pagination
        v-if="total > pageSize"
        v-model="page"
        :length="Math.ceil(total / pageSize)"
        :total-visible="7"
        density="comfortable"
        class="mt-3"
        data-test="system-users-pagination"
      />
    </template>

    <!-- 用户只读详情侧栏 -->
    <v-navigation-drawer
      v-model="detailOpen"
      location="right"
      temporary
      width="420"
      class="system-users-drawer"
      data-test="system-users-detail-drawer"
    >
      <div v-if="detailUser" class="system-users-drawer__content">
        <header class="system-users-drawer__header">
          <div class="system-users-drawer__title">
            <h3>{{ detailUser.username }}</h3>
            <span>UID {{ detailUser.uid }} · {{ detailUser.group_name || '—' }}</span>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            :aria-label="t('common.actions.close')"
            @click="detailOpen = false"
          />
        </header>

        <div class="d-flex flex-wrap align-center ga-2">
          <v-chip size="small" variant="tonal" :color="detailUser.source === 'managed' ? 'primary' : undefined">
            {{ t(`node.control.systemUsers.source.${detailUser.source}`) }}
          </v-chip>
          <v-chip size="small" variant="tonal" :color="detailUser.locked ? 'warning' : statusColor(detailUser)">
            {{ t(`node.control.systemUsers.status.${detailUser.locked ? 'locked' : detailUser.status || 'active'}`) }}
          </v-chip>
        </div>

        <dl class="system-users-drawer__facts">
          <div>
            <dt>{{ t('node.control.systemUsers.detail.home') }}</dt>
            <dd><code>{{ detailUser.home || '—' }}</code></dd>
          </div>
          <div>
            <dt>{{ t('node.control.systemUsers.fields.shell') }}</dt>
            <dd><code>{{ detailUser.shell || '—' }}</code></dd>
          </div>
          <div>
            <dt>{{ t('node.control.systemUsers.fields.extraGroups') }}</dt>
            <dd>
              <div v-if="detailUser.extra_groups.length" class="d-flex flex-wrap justify-end ga-1">
                <v-chip v-for="grp in detailUser.extra_groups" :key="grp" size="x-small" variant="tonal">{{ grp }}</v-chip>
              </div>
              <span v-else>—</span>
            </dd>
          </div>
          <div>
            <dt>{{ t('node.control.systemUsers.fields.tags') }}</dt>
            <dd>
              <div v-if="detailUser.tags.length" class="d-flex flex-wrap justify-end ga-1">
                <v-chip v-for="tag in detailUser.tags" :key="tag" size="x-small" variant="tonal" :color="tagColor(tag)">{{ tag }}</v-chip>
              </div>
              <span v-else>—</span>
            </dd>
          </div>
          <div>
            <dt>{{ t('node.control.systemUsers.detail.quota') }}</dt>
            <dd>
              <span>{{ detailUser.quota_used_bytes === null ? t('node.control.systemUsers.usage.unknown') : formatBytes(detailUser.quota_used_bytes) }}</span>
              <span v-if="detailUser.quota_bytes"> / {{ formatBytes(detailUser.quota_bytes) }}</span>
              <small class="d-block">{{ quotaLabel(detailUser) }}</small>
            </dd>
          </div>
          <div>
            <dt>{{ t('node.control.systemUsers.detail.activeRefs') }}</dt>
            <dd>{{ detailUser.active_refs }}</dd>
          </div>
          <div>
            <dt>{{ t('node.control.systemUsers.detail.ownerPlugin') }}</dt>
            <dd><code>{{ detailUser.owner_plugin_id || '—' }}</code></dd>
          </div>
          <div>
            <dt>{{ t('node.control.systemUsers.fields.lastActive') }}</dt>
            <dd>{{ detailUser.last_active_at ? formatTime(detailUser.last_active_at) : '—' }}</dd>
          </div>
          <div>
            <dt>{{ t('node.control.systemUsers.fields.note') }}</dt>
            <dd>{{ detailUser.note || '—' }}</dd>
          </div>
        </dl>
      </div>
    </v-navigation-drawer>

    <!-- 创建对话框 -->
    <v-dialog v-model="showCreateDialog" max-width="560" data-test="system-users-create-dialog">
      <v-card>
        <v-card-title>{{ t('node.control.systemUsers.create.title') }}</v-card-title>
        <v-card-text>
          <v-form @submit.prevent="submitCreate">
            <v-text-field
              v-model="createUserForm.username"
              :label="t('node.control.systemUsers.fields.username')"
              :hint="t('node.control.systemUsers.fields.usernameHint')"
              persistent-hint
              required
              data-test="system-users-create-username"
            />
            <v-combobox
              v-model="createUserForm.shell"
              :items="SHELL_OPTIONS"
              :label="t('node.control.systemUsers.fields.shell')"
              data-test="system-users-create-shell"
            />
            <v-text-field
              v-model="createUserForm.extra_groups"
              :label="t('node.control.systemUsers.fields.extraGroups')"
              :placeholder="t('node.control.systemUsers.fields.extraGroupsPlaceholder')"
              data-test="system-users-create-groups"
            />
            <v-combobox
              v-model="createUserForm.tags"
              multiple
              chips
              closable-chips
              :label="t('node.control.systemUsers.fields.tags')"
              :placeholder="t('node.control.systemUsers.fields.tagsPlaceholder')"
              data-test="system-users-create-tags"
            />
            <v-switch
              v-model="createUserForm.create_home"
              color="primary"
              :label="t('node.control.systemUsers.fields.createHome')"
              data-test="system-users-create-home"
            />
            <v-text-field
              v-model="createUserForm.note"
              :label="t('node.control.systemUsers.fields.note')"
              data-test="system-users-create-note"
            />
          </v-form>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="showCreateDialog = false">
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="primary"
            :loading="submitting"
            :disabled="!createUserForm.username.trim()"
            data-test="system-users-create-submit"
            @click="submitCreate"
          >
            {{ t('common.actions.create') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 编辑对话框 -->
    <v-dialog v-model="showEditDialog" max-width="560" data-test="system-users-edit-dialog">
      <v-card>
        <v-card-title>{{ t('node.control.systemUsers.edit.title', { name: editUserForm.username }) }}</v-card-title>
        <v-card-text>
          <v-combobox
            v-model="editUserForm.shell"
            :items="SHELL_OPTIONS"
            :label="t('node.control.systemUsers.fields.shell')"
            data-test="system-users-edit-shell"
          />
          <v-text-field
            v-model="editUserForm.extra_groups"
            :label="t('node.control.systemUsers.fields.extraGroups')"
            data-test="system-users-edit-groups"
          />
          <v-switch
            v-if="editUserForm.locked !== null"
            v-model="editUserForm.locked"
            :label="t('node.control.systemUsers.fields.locked')"
            color="warning"
            data-test="system-users-edit-locked"
          />
          <v-text-field
            v-model="editUserForm.note"
            :label="t('node.control.systemUsers.fields.note')"
            data-test="system-users-edit-note"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="showEditDialog = false">
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="primary"
            :loading="submitting"
            data-test="system-users-edit-submit"
            @click="submitUpdate"
          >
            {{ t('common.actions.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 删除确认 -->
    <v-dialog v-model="showDeleteDialog" max-width="480" data-test="system-users-delete-dialog">
      <v-card>
        <v-card-title>{{ t('node.control.systemUsers.delete.title') }}</v-card-title>
        <v-card-text>
          <p class="mb-2">{{ t('node.control.systemUsers.delete.confirm', { name: deleteUserForm.username }) }}</p>
          <v-switch
            v-model="deleteUserForm.remove_home"
            :label="t('node.control.systemUsers.delete.removeHome')"
            color="error"
            data-test="system-users-delete-remove-home"
          />
          <v-alert type="warning" variant="tonal" density="compact">
            {{ t('node.control.systemUsers.delete.warning') }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="showDeleteDialog = false">
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="error"
            :loading="submitting"
            data-test="system-users-delete-submit"
            @click="submitDelete"
          >
            {{ t('node.control.systemUsers.actions.delete') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 批量清理确认 -->
    <v-dialog v-model="showCleanupDialog" max-width="560" data-test="system-users-cleanup-dialog">
      <v-card>
        <v-card-title>{{ t('node.control.systemUsers.cleanup.title') }}</v-card-title>
        <v-card-text>
          <p class="mb-2">
            {{ t('node.control.systemUsers.cleanup.confirm', { names: selectedUsernames.join(', ') }) }}
          </p>
          <v-switch
            v-model="cleanupForce"
            :label="t('node.control.systemUsers.cleanup.force')"
            color="error"
            data-test="system-users-cleanup-force"
          />
          <v-alert type="warning" variant="tonal" density="compact">
            {{ t('node.control.systemUsers.cleanup.warning') }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="showCleanupDialog = false">
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="error"
            :loading="submitting"
            data-test="system-users-cleanup-submit"
            @click="submitCleanup"
          >
            {{ t('node.control.systemUsers.actions.cleanup') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    </template>
  </div>
</template>

<style scoped>
.system-users-panel { min-inline-size: 0; }
.system-users-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding-block: 4px 20px; }
.system-users-source { flex: 0 1 180px; min-inline-size: 140px; }
.system-users-table-wrap { container-type: inline-size; max-inline-size: 100%; overflow-x: auto; border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); border-radius: 8px; background: rgb(var(--v-theme-surface)); }
.system-users-table-wrap:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.system-users-table { inline-size: 100%; border-collapse: separate; border-spacing: 0; text-align: start; font-size: 13px; }
.system-users-table thead { position: sticky; inset-block-start: 0; z-index: 2; background: rgb(var(--v-theme-surface)); }
.system-users-table th, .system-users-table td { padding: 12px; border-block-end: 1px solid rgba(var(--v-border-color), .08); vertical-align: middle; text-align: start; }
.system-users-table thead th { font-size: 12px; font-weight: 600; color: rgba(var(--v-theme-on-surface), .6); white-space: nowrap; background: rgba(var(--v-theme-on-surface), .035); }
.system-users-table tbody tr:last-child > * { border-block-end: 0; }
.system-users-table tbody tr:hover { background: rgba(var(--v-theme-primary), .025); }
.system-users-row--clickable { cursor: pointer; }
.system-users-drawer { max-width: calc(100vw - 16px); }
.system-users-drawer__content { display: grid; align-content: start; gap: 16px; height: 100%; padding: 18px; overflow-y: auto; }
.system-users-drawer__header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.system-users-drawer__title h3 { margin: 0 0 2px; font-size: 17px; font-weight: 700; overflow-wrap: anywhere; }
.system-users-drawer__title span { font-size: 12px; color: rgba(var(--v-theme-on-surface), .6); }
.system-users-drawer__facts { display: grid; gap: 10px; margin: 0; }
.system-users-drawer__facts > div { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 12px; padding-block-end: 8px; border-block-end: 1px solid rgba(var(--v-border-color), .08); }
.system-users-drawer__facts dt { flex: 0 0 auto; color: rgba(var(--v-theme-on-surface), .6); font-size: 11px; }
.system-users-drawer__facts dd { margin: 0; min-inline-size: 0; text-align: end; overflow-wrap: anywhere; }
.system-users-account { min-inline-size: 180px; font-weight: 400; }
.system-users-account__identity { display: flex; align-items: center; gap: 10px; }
.system-users-account__identity :deep(.v-input) { flex: 0 0 24px; }
.system-users-account__name { display: grid; gap: 4px; min-inline-size: 0; }
.system-users-account__name strong { font-weight: 600; overflow-wrap: anywhere; }
.system-users-account__name span, .system-users-table small { display: block; font-size: 11px; font-weight: 400; color: rgba(var(--v-theme-on-surface), .55); }
.system-users-table small { margin-block-start: 4px; }
.system-users-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-block-start: 6px; }
.system-users-shell { font-size: 11px; color: rgba(var(--v-theme-on-surface), .7); overflow-wrap: anywhere; }
.system-users-time { font-size: 12px; color: rgba(var(--v-theme-on-surface), .65); }
.system-users-table .system-users-actions { text-align: end; white-space: nowrap; padding-inline: 4px; }
.system-users-count { padding: 12px 2px 0; font-size: 12px; color: rgba(var(--v-theme-on-surface), .55); }
@container (width < 640px) {
  .system-users-table, .system-users-table tbody { display: block; }
  .system-users-table thead { display: none; }
  .system-users-table tbody tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; padding: 16px; border-block-end: 1px solid rgba(var(--v-border-color), .12); }
  .system-users-table tbody tr:last-child { border-block-end: 0; }
  .system-users-table th, .system-users-table td { display: block; padding: 0; border: 0; min-inline-size: 0; }
  .system-users-table td[data-label]::before { content: attr(data-label); display: block; margin-block-end: 5px; font-size: 11px; color: rgba(var(--v-theme-on-surface), .55); }
  .system-users-table .system-users-actions { grid-column: 2; grid-row: 1; }
  .system-users-account { grid-column: 1; }
}
</style>
