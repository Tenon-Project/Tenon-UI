<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { getApiErrorMessage, showRequestError } from '@/scripts/utils/apiError'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import { debounce } from '@/scripts/utils/debounce'
import { usePermission } from '@/composables/usePermission'
import { usePermissionEditorMode } from '@/composables/usePermissionEditorMode'
import { useUserStore } from '@/store/userInfo'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppErrorState from '@/components/common/AppErrorState.vue'
import AppTableState from '@/components/common/AppTableState.vue'
import PermissionGroupEditorDialog from '@/components/permission/PermissionGroupEditorDialog.vue'
import PermissionGroupDetailDrawer from '@/components/permission/PermissionGroupDetailDrawer.vue'
import PermissionTrackPanel from '@/components/permission/PermissionTrackPanel.vue'
import PermissionInspectorPanel from '@/components/permission/PermissionInspectorPanel.vue'
import type { PermissionCatalogItem, PermissionGroupSummary, PermissionPreset } from '@/types/permission'

const { t, te } = useI18n()
const { can, canAny } = usePermission()
const userStore = useUserStore()
const { mode: editorMode, setMode: setEditorMode } = usePermissionEditorMode()
const isSimpleMode = computed(() => editorMode.value === 'simple')

const canManage = computed(() => can('permission.manage'))
const canMoveTrackUsers = computed(() => canAny(['permission.manage', 'user.manage']))
const canInspect = computed(() => canAny(['permission.inspect', 'permission.manage']))
const operatorMaxWeight = computed(() => {
  const groupsMax = (userStore.groups || []).reduce((max, g) => Math.max(max, Number(g.weight || 0)), 0)
  if (typeof userStore.maxWeight === 'number' && Number.isFinite(userStore.maxWeight)) {
    return Math.max(userStore.maxWeight, groupsMax)
  }
  return groupsMax
})

function canEditGroup(group: PermissionGroupSummary): boolean {
  if (!canManage.value || group.key === 'super_admin') return false
  if (userStore.isSuperuser) return true
  if (group.builtin) return false
  return group.weight < operatorMaxWeight.value
}

const activeMainTab = ref<'groups' | 'tracks' | 'inspector'>('groups')
const currentPage = ref(1)
const maxPage = ref(0)
const totalGroups = ref(0)
const search = ref('')
const statusFilter = ref<'all' | 'enabled' | 'disabled'>('all')
const originFilter = ref<'all' | 'builtin' | 'custom'>('all')
const loading = ref(false)
const loadError = ref('')

const groups = ref<PermissionGroupSummary[]>([])
const allGroupsCache = ref<PermissionGroupSummary[]>([])
const catalog = ref<PermissionCatalogItem[]>([])
const presets = ref<PermissionPreset[]>([])

const detailDrawerOpen = ref(false)
const detailRefreshKey = ref(0)
const detailGroup = ref<PermissionGroupSummary | null>(null)

const editorOpen = ref(false)
const editingGroupId = ref<number | null>(null)
const cloningGroupId = ref<number | null>(null)

const deleteDialogOpen = ref(false)
const deletingGroup = ref<PermissionGroupSummary | null>(null)
const deleting = ref(false)

let unmounted = false
let listSeq = 0
let allGroupsCacheSeq = 0
let isResettingFilters = false

const hasActiveFilters = computed(
  () => Boolean(String(search.value ?? '').trim()) || statusFilter.value !== 'all' || originFilter.value !== 'all',
)

const statusItems = computed(() => [
  { title: t('permissionManagement.extraFilters.allStatus'), value: 'all' },
  { title: t('permissionManagement.extraFilters.enabledOnly'), value: 'enabled' },
  { title: t('permissionManagement.extraFilters.disabledOnly'), value: 'disabled' },
])

const originItems = computed(() => [
  { title: t('permissionManagement.extraFilters.allOrigins'), value: 'all' },
  { title: t('permissionManagement.extraFilters.builtinOnly'), value: 'builtin' },
  { title: t('permissionManagement.extraFilters.customOnly'), value: 'custom' },
])

const tableColumns = computed(() => (
  isSimpleMode.value
    ? [{ key: 'name' }, { key: 'desc' }, { key: 'nodes' }, { key: 'members' }, { key: 'status' }, { key: 'actions' }]
    : [{ key: 'name' }, { key: 'weight' }, { key: 'parents' }, { key: 'nodes' }, { key: 'members' }, { key: 'status' }, { key: 'actions' }]
))

const groupByKey = computed(() => {
  const map = new Map<string, PermissionGroupSummary>()
  for (const g of allGroupsCache.value) map.set(g.key, g)
  for (const g of groups.value) map.set(g.key, g)
  return map
})

function resolveGroupTitle(group: Pick<PermissionGroupSummary, 'name' | 'nameKey'>): string {
  if (group.nameKey && te(group.nameKey)) return t(group.nameKey)
  return group.name
}

function resolveParentLabel(parentKey: string): string {
  const match = groupByKey.value.get(parentKey)
  if (match) return resolveGroupTitle(match)
  return parentKey
}

async function refreshAllGroupsCache(): Promise<void> {
  const seq = ++allGroupsCacheSeq
  try {
    const res = await permissionApi.listGroups('', 1, 100)
    if (unmounted || seq !== allGroupsCacheSeq) return
    allGroupsCache.value = res.list
  } catch {
    // 非阻塞：主列表已处理错误反馈
  }
}

async function loadGroups(searchVal = search.value, page = currentPage.value): Promise<void> {
  const seq = ++listSeq
  loading.value = true
  loadError.value = ''
  const normalizedSearch = String(searchVal ?? '')
  try {
    const res = await permissionApi.listGroups(normalizedSearch, page, 50, {
      status: statusFilter.value,
      builtin: originFilter.value,
    })
    if (unmounted || seq !== listSeq) return
    groups.value = res.list
    maxPage.value = res.maxPage
    currentPage.value = res.currentPage
    totalGroups.value = res.total
    if (!hasActiveFilters.value && page === 1) {
      if (res.total <= res.list.length) {
        allGroupsCacheSeq += 1
        allGroupsCache.value = res.list
      } else if (allGroupsCache.value.length === 0) {
        void refreshAllGroupsCache()
      }
    }
    if (detailGroup.value) {
      const updated = res.list.find((item) => item.id === detailGroup.value?.id)
      if (updated) detailGroup.value = updated
    }
  } catch (err) {
    if (unmounted || seq !== listSeq) return
    groups.value = []
    loadError.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    if (!unmounted && seq === listSeq) loading.value = false
  }
}

async function loadMetadata(): Promise<void> {
  try {
    const [cat, prs] = await Promise.all([
      permissionApi.getCatalog(),
      permissionApi.getPresets(),
    ])
    if (unmounted) return
    catalog.value = cat
    presets.value = prs
  } catch (err) {
    if (!unmounted) showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }
}

const debouncedSearch = debounce(() => {
  currentPage.value = 1
  void loadGroups(search.value, 1)
}, 300)

function onSearchInput(val: string | null): void {
  search.value = val ?? ''
}

function handlePageChange(page: number): void {
  currentPage.value = page
  void loadGroups(search.value, page)
}

function handleSearchKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter') return
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  debouncedSearch.cancel()
  currentPage.value = 1
  void loadGroups(search.value, 1)
}

function resetFilters(): void {
  debouncedSearch.cancel()
  isResettingFilters = true
  search.value = ''
  statusFilter.value = 'all'
  originFilter.value = 'all'
  currentPage.value = 1
  void loadGroups('', 1)
  void nextTick(() => {
    isResettingFilters = false
  })
}

async function handleGroupSaved(): Promise<void> {
  await loadGroups()
  if (hasActiveFilters.value || currentPage.value > 1 || totalGroups.value > groups.value.length) {
    void refreshAllGroupsCache()
  }
  if (detailDrawerOpen.value) {
    detailRefreshKey.value += 1
  }
}

function openDetail(group: PermissionGroupSummary): void {
  detailGroup.value = group
  detailDrawerOpen.value = true
}

function openCreateGroup(): void {
  editingGroupId.value = null
  cloningGroupId.value = null
  editorOpen.value = true
}

function openEditGroup(group: PermissionGroupSummary): void {
  editingGroupId.value = group.id
  cloningGroupId.value = null
  editorOpen.value = true
}

function openCloneGroup(group: PermissionGroupSummary): void {
  editingGroupId.value = null
  cloningGroupId.value = group.id
  editorOpen.value = true
}

function openDeleteGroup(group: PermissionGroupSummary): void {
  deletingGroup.value = group
  deleteDialogOpen.value = true
}

async function confirmDeleteGroup(): Promise<void> {
  if (!deletingGroup.value || deleting.value || deletingGroup.value.memberCount > 0) return
  const code = await collectOperationTwoFactorCode()
  if (code === null) return

  deleting.value = true
  try {
    await permissionApi.deleteGroup(deletingGroup.value.id, code)
    message.showSuccess(null, t('permissionManagement.messages.deleteSuccess'))
    if (detailGroup.value?.id === deletingGroup.value.id) {
      detailDrawerOpen.value = false
      detailGroup.value = null
    }
    deleteDialogOpen.value = false
    await loadGroups()
    if (hasActiveFilters.value || currentPage.value > 1 || totalGroups.value > groups.value.length) {
      void refreshAllGroupsCache()
    }
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    deleting.value = false
  }
}

onMounted(() => {
  void loadGroups()
  void loadMetadata()
})

watch(isSimpleMode, (simple) => {
  if (simple) {
    activeMainTab.value = 'groups'
  }
})

watch(search, () => {
  if (isResettingFilters) return
  listSeq += 1
  debouncedSearch()
})

watch([statusFilter, originFilter], () => {
  if (isResettingFilters) return
  currentPage.value = 1
  void loadGroups(search.value, 1)
})

onBeforeUnmount(() => {
  unmounted = true
  listSeq += 1
  allGroupsCacheSeq += 1
  debouncedSearch.cancel()
})
</script>

<template>
  <div class="permission-layout">
    <div class="permission-layout__top">
      <v-tabs v-if="!isSimpleMode" v-model="activeMainTab" color="primary" density="comfortable" show-arrows>
        <v-tab value="groups" prepend-icon="mdi-shield-account-outline">
          <span>{{ t('permissionManagement.tabs.groups') }}</span>
          <v-chip v-if="totalGroups > 0" size="x-small" variant="tonal" class="ml-2">
            {{ totalGroups }}
          </v-chip>
        </v-tab>
        <v-tab value="tracks" prepend-icon="mdi-stairs-up">
          {{ t('permissionManagement.tabs.tracks') }}
        </v-tab>
        <v-tab v-if="canInspect" value="inspector" prepend-icon="mdi-shield-search">
          {{ t('permissionManagement.tabs.inspector') }}
        </v-tab>
      </v-tabs>
      <div v-else class="d-flex align-center ga-2">
        <v-icon color="primary" size="20">mdi-shield-account-outline</v-icon>
        <span class="text-subtitle-1 font-weight-bold">{{ t('permissionManagement.tabs.groups') }}</span>
        <v-chip v-if="totalGroups > 0" size="x-small" variant="tonal">{{ totalGroups }}</v-chip>
      </div>

      <div class="d-flex flex-wrap align-center ga-2">
        <v-btn-toggle
          :model-value="editorMode"
          mandatory
          density="compact"
          variant="outlined"
          color="primary"
          divided
          @update:model-value="(val) => val && setEditorMode(val)"
        >
          <v-btn value="simple" size="small" prepend-icon="mdi-checkbox-marked-outline">
            {{ t('permissionManagement.mode.simple') }}
          </v-btn>
          <v-btn value="pro" size="small" prepend-icon="mdi-tune-variant">
            {{ t('permissionManagement.mode.pro') }}
          </v-btn>
        </v-btn-toggle>

        <v-btn
          v-if="activeMainTab === 'groups' && canManage"
          id="addGroup"
          color="primary"
          variant="flat"
          prepend-icon="mdi-plus"
          @click="openCreateGroup"
        >
          {{ t('permissionManagement.actions.addGroup') }}
        </v-btn>
      </div>
    </div>

    <v-window v-model="activeMainTab">
      <v-window-item value="groups">
        <div role="search" class="role-filter-bar" :aria-label="t('permissionManagement.placeholders.search')">
          <v-text-field
            id="searchGroup"
            :model-value="search"
            class="role-filter-bar__search"
            density="compact"
            :label="t('permissionManagement.placeholders.search')"
            :placeholder="t('permissionManagement.placeholders.searchGroup')"
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
            single-line
            hide-details
            clearable
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            @update:model-value="onSearchInput"
            @keydown="handleSearchKeydown"
          />

          <v-select
            v-model="statusFilter"
            :items="statusItems"
            class="role-filter-bar__select"
            density="compact"
            variant="outlined"
            hide-details
            :aria-label="t('common.fields.status')"
          />

          <v-select
            v-model="originFilter"
            :items="originItems"
            class="role-filter-bar__select"
            density="compact"
            variant="outlined"
            hide-details
            :aria-label="t('permissionManagement.extraFilters.allOrigins')"
          />

          <div class="role-filter-bar__tools">
            <v-btn
              v-if="hasActiveFilters"
              variant="text"
              size="small"
              prepend-icon="mdi-filter-off-outline"
              @click="resetFilters"
            >
              {{ t('permissionManagement.extraActions.resetFilters') }}
            </v-btn>
            <v-btn
              icon="mdi-refresh"
              variant="text"
              size="small"
              :loading="loading"
              :aria-label="t('common.actions.refresh')"
              @click="loadGroups()"
            />
          </div>
        </div>

        <AppErrorState
          v-if="loadError && groups.length === 0"
          :description="loadError"
          :retrying="loading"
          @retry="loadGroups()"
        />

        <div v-else class="sm-list-table--page-frame">
          <div class="sm-page-table__body">
            <v-progress-linear v-if="loading && groups.length > 0" indeterminate color="primary" />
            <div class="sm-list-table sm-list-table--pinned-actions">
              <v-table class="permission-groups-table" density="comfortable">
                <thead>
                  <tr>
                    <th scope="col">{{ t('permissionManagement.fields.groupName') }}</th>
                    <th v-if="!isSimpleMode" scope="col">{{ t('permissionManagement.fields.weight') }}</th>
                    <th v-if="!isSimpleMode" scope="col">{{ t('permissionManagement.fields.parentGroups') }}</th>
                    <th v-else scope="col">{{ t('permissionManagement.fields.description') }}</th>
                    <th scope="col">{{ t('permissionManagement.fields.nodeCount') }}</th>
                    <th scope="col">{{ t('permissionManagement.fields.memberCount') }}</th>
                    <th scope="col">{{ t('common.fields.status') }}</th>
                    <th scope="col" class="text-right">{{ t('common.fields.actions') }}</th>
                  </tr>
                </thead>

                <AppTableState
                  v-if="loading && groups.length === 0"
                  :columns="tableColumns"
                  :loading="true"
                  :empty="true"
                  :rows="5"
                />

                <tbody v-else-if="groups.length === 0">
                  <tr>
                    <td :colspan="tableColumns.length" class="pa-0 border-0">
                      <AppEmptyState
                        :illustration="hasActiveFilters ? 'no-search-results' : 'no-roles'"
                        :title="hasActiveFilters ? t('permissionManagement.extraEmpty.noFilteredGroupsTitle') : t('permissionManagement.extraEmpty.noGroupsTitle')"
                        :description="hasActiveFilters ? t('permissionManagement.extraEmpty.noFilteredGroupsDesc') : t('permissionManagement.extraEmpty.noGroupsDesc')"
                        :action-text="hasActiveFilters ? t('permissionManagement.extraActions.resetFilters') : (canManage ? t('permissionManagement.actions.addGroup') : '')"
                        :action-icon="hasActiveFilters ? 'mdi-filter-off-outline' : 'mdi-plus'"
                        @action="hasActiveFilters ? resetFilters() : openCreateGroup()"
                      />
                    </td>
                  </tr>
                </tbody>

                <tbody v-else>
                  <tr v-for="group in groups" :key="group.id" :class="{ 'role-row--disabled': group.disable }">
                    <td>
                      <button
                        type="button"
                        class="role-identity-btn"
                        :aria-label="`${t('permissionManagement.extraActions.viewDetail')}: ${resolveGroupTitle(group)}`"
                        @click="openDetail(group)"
                      >
                        <span
                          class="role-color-dot"
                          :class="`bg-${group.badgeColor || 'primary'}`"
                          aria-hidden="true"
                        />
                        <div class="min-w-0">
                          <div class="d-flex align-center ga-2 flex-nowrap">
                            <span class="font-weight-bold text-body-2 text-no-wrap">{{ resolveGroupTitle(group) }}</span>
                            <v-chip v-if="group.builtin" size="x-small" variant="tonal" class="flex-shrink-0">
                              {{ t('permissionManagement.builtin') }}
                            </v-chip>
                            <code v-if="!isSimpleMode" class="text-caption text-medium-emphasis text-no-wrap">{{ group.key }}</code>
                          </div>
                        </div>
                      </button>
                    </td>

                    <td v-if="!isSimpleMode">
                      <v-chip size="x-small" variant="tonal" color="primary">{{ group.weight }}</v-chip>
                    </td>

                    <td v-if="!isSimpleMode">
                      <div class="d-flex flex-wrap ga-1">
                        <v-chip
                          v-for="pkey in group.parents"
                          :key="pkey"
                          size="x-small"
                          color="secondary"
                          variant="tonal"
                          :title="pkey"
                        >
                          {{ resolveParentLabel(pkey) }}
                        </v-chip>
                        <span v-if="!group.parents.length" class="text-caption text-medium-emphasis">—</span>
                      </div>
                    </td>

                    <td v-else class="permission-group-description text-body-2 text-medium-emphasis">
                      {{ group.description || '—' }}
                    </td>

                    <td>
                      <v-chip size="x-small" variant="tonal">{{ group.nodeCount }}</v-chip>
                    </td>

                    <td>
                      <v-chip
                        size="x-small"
                        variant="tonal"
                        :color="group.memberCount > 0 ? 'info' : undefined"
                        class="cursor-pointer"
                        @click="openDetail(group)"
                      >
                        {{ group.memberCount }}
                      </v-chip>
                    </td>

                    <td>
                      <v-chip
                        size="small"
                        :color="group.disable ? 'error' : 'success'"
                        variant="tonal"
                        :prepend-icon="group.disable ? 'mdi-close-circle-outline' : 'mdi-check-circle-outline'"
                      >
                        {{ group.disable ? t('common.status.disabled') : t('common.status.enabled') }}
                      </v-chip>
                    </td>

                    <td class="text-right">
                      <div class="sm-row-actions">
                        <v-btn
                          size="small"
                          variant="text"
                          @click="openDetail(group)"
                        >
                          {{ t('permissionManagement.extraActions.viewDetail') }}
                        </v-btn>
                        <v-btn
                          v-if="canEditGroup(group)"
                          size="small"
                          variant="text"
                          color="primary"
                          @click="openEditGroup(group)"
                        >
                          {{ t('common.actions.edit') }}
                        </v-btn>
                        <v-btn
                          v-else
                          size="small"
                          variant="text"
                          @click="openEditGroup(group)"
                        >
                          {{ t('permissionManagement.extraActions.viewPermissions') }}
                        </v-btn>
                        <v-menu v-if="canManage && group.key !== 'super_admin'" location="bottom end">
                          <template #activator="{ props: menuProps }">
                            <v-btn
                              v-bind="menuProps"
                              icon="mdi-dots-vertical"
                              size="small"
                              variant="text"
                              :aria-label="`${t('userManagement.extraActions.moreActions')} ${resolveGroupTitle(group)}`"
                            />
                          </template>
                          <v-list density="compact" min-width="180">
                            <v-list-item
                              prepend-icon="mdi-content-copy"
                              :title="t('permissionManagement.extraActions.cloneGroup')"
                              @click="openCloneGroup(group)"
                            />
                            <template v-if="!group.builtin && canEditGroup(group)">
                              <v-divider class="my-1" />
                              <v-list-item
                                prepend-icon="mdi-delete-outline"
                                :title="t('common.actions.delete')"
                                base-color="error"
                                @click="openDeleteGroup(group)"
                              />
                            </template>
                          </v-list>
                        </v-menu>
                        <span v-else-if="canManage" class="role-actions-placeholder" aria-hidden="true" />
                      </div>
                    </td>
                  </tr>
                </tbody>
              </v-table>
            </div>
          </div>

          <div v-if="totalGroups > 0 || maxPage > 1" class="role-pagination-bar">
            <span class="text-caption text-medium-emphasis">
              {{ t('permissionManagement.extraFilters.totalGroups', { count: totalGroups }) }}
            </span>
            <v-pagination
              v-if="maxPage > 1"
              :model-value="currentPage"
              :length="maxPage"
              :total-visible="6"
              density="compact"
              rounded="circle"
              @update:model-value="handlePageChange"
            />
          </div>
        </div>
      </v-window-item>

      <v-window-item v-if="!isSimpleMode" value="tracks">
        <PermissionTrackPanel
          :all-groups="allGroupsCache.length ? allGroupsCache : groups"
          :can-manage-tracks="canManage"
          :can-move-users="canMoveTrackUsers"
        />
      </v-window-item>

      <v-window-item v-if="!isSimpleMode && canInspect" value="inspector">
        <PermissionInspectorPanel :catalog="catalog" :all-groups="allGroupsCache.length ? allGroupsCache : groups" />
      </v-window-item>
    </v-window>

    <PermissionGroupDetailDrawer
      v-model:open="detailDrawerOpen"
      :group="detailGroup"
      :refresh-key="detailRefreshKey"
      :catalog="catalog"
      :can-manage="canManage"
      :is-simple-mode="isSimpleMode"
      :is-operator-superuser="userStore.isSuperuser"
      :operator-max-weight="operatorMaxWeight"
      @edit="openEditGroup"
      @clone="openCloneGroup"
      @delete="openDeleteGroup"
    />

    <PermissionGroupEditorDialog
      v-model="editorOpen"
      :group-id="editingGroupId"
      :clone-from-group-id="cloningGroupId"
      :all-groups="allGroupsCache.length ? allGroupsCache : groups"
      :catalog="catalog"
      :presets="presets"
      :is-operator-superuser="userStore.isSuperuser"
      :operator-max-weight="operatorMaxWeight"
      @saved="handleGroupSaved()"
    />

    <v-dialog v-model="deleteDialogOpen" max-width="460" persistent>
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between">
          <div class="d-flex align-center ga-2">
            <v-icon icon="mdi-delete-alert-outline" color="error" size="20" />
            <span>{{ t('permissionManagement.actions.deleteGroup') }}</span>
          </div>
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            :aria-label="t('common.actions.close')"
            :disabled="deleting"
            @click="deleteDialogOpen = false"
          />
        </v-card-title>
        <v-divider />
        <v-card-text class="d-flex flex-column ga-3">
          <div v-if="deletingGroup" class="delete-role-banner">
            <span class="role-color-dot" :class="`bg-${deletingGroup.badgeColor || 'primary'}`" aria-hidden="true" />
            <div class="min-w-0">
              <div class="font-weight-bold text-body-2">{{ resolveGroupTitle(deletingGroup) }}</div>
              <div class="text-caption text-medium-emphasis">
                {{ deletingGroup.key }} · {{ t('permissionManagement.fields.nodeCount') }}: {{ deletingGroup.nodeCount }} · {{ t('permissionManagement.fields.memberCount') }}: {{ deletingGroup.memberCount }}
              </div>
            </div>
          </div>

          <v-alert
            v-if="deletingGroup && deletingGroup.memberCount > 0"
            type="warning"
            variant="tonal"
            density="compact"
          >
            {{ t('permissionManagement.detail.deleteBlockedInUse', { count: deletingGroup.memberCount }) }}
          </v-alert>
          <p v-else-if="deletingGroup" class="text-body-2 ma-0">
            {{ t('permissionManagement.detail.deleteConfirmBody', { name: resolveGroupTitle(deletingGroup) }) }}
          </p>
        </v-card-text>
        <v-divider />
        <v-card-actions>
          <v-spacer />
          <v-btn type="button" variant="text" :disabled="deleting" autofocus @click="deleteDialogOpen = false">
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            type="button"
            color="error"
            variant="flat"
            :loading="deleting"
            :disabled="deleting || !deletingGroup || deletingGroup.memberCount > 0"
            @click="confirmDeleteGroup"
          >
            {{ t('common.actions.delete') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.permission-layout {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.permission-layout__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), calc(var(--sm-card-border-opacity, 0.12) * 0.9));
  padding-bottom: 10px;
}

.role-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.role-filter-bar__search {
  flex: 1 1 240px;
  min-width: 200px;
}

.role-filter-bar__select {
  flex: 0 1 160px;
  min-width: 136px;
}

.role-filter-bar__tools {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-inline-start: auto;
}

.role-row--disabled {
  opacity: 0.72;
}

.role-identity-btn {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 4px 6px;
  margin: -4px -6px;
  border: 0;
  border-radius: var(--sm-radius, 8px);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.role-identity-btn:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.role-identity-btn:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.role-color-dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  flex-shrink: 0;
}

.permission-group-description {
  min-inline-size: 18ch;
  max-inline-size: 40ch;
  overflow-wrap: anywhere;
}

.permission-groups-table :deep(table) {
  min-width: 680px;
}

.role-actions-placeholder {
  display: inline-block;
  width: var(--sm-control-hit-size, 32px);
  flex-shrink: 0;
}

.role-pagination-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-inline-end: 64px;
  padding-top: 12px;
  border-top: 1px solid rgba(var(--v-border-color), calc(var(--sm-card-border-opacity, 0.12) * 0.9));
}

.delete-role-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.5);
}

@media (max-width: 760px) {
  .role-filter-bar__search {
    flex: 1 1 180px;
    min-width: 0;
    order: 1;
  }

  .role-filter-bar__tools {
    flex: 0 0 auto;
    margin-inline-start: 0;
    order: 2;
  }

  .role-filter-bar__select {
    flex: 1 1 100%;
    min-width: 0;
    order: 3;
  }
}
</style>
