<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppErrorState from '@/components/common/AppErrorState.vue'
import UserList from '@/components/tables/users/userList.vue'
import UserAvatar from '@/components/users/UserAvatar.vue'
import UserDetailDrawer from '@/components/users/UserDetailDrawer.vue'
import EditUserPermission from '@/components/dialogs/users/editUserPermission.vue'
import NewUser from '@/components/dialogs/users/newUser.vue'
import EditUserDialog from '@/components/dialogs/users/EditUserDialog.vue'
import ResetPasswordDialog from '@/components/dialogs/users/ResetPasswordDialog.vue'
import DisableUserDialog from '@/components/dialogs/users/DisableUserDialog.vue'
import DeleteUserDialog from '@/components/dialogs/users/DeleteUserDialog.vue'
import userApi, {
  approvePasswordResetRequestApi,
  getPasswordResetRequestsApi,
  rejectPasswordResetRequestApi,
  resetUserTwoFactorApi,
  updateUserInfoApi,
} from '@/shared/api/users'
import permissionApi from '@/shared/api/permission'
import { collectOperationTwoFactorCode } from '@/shared/two-factor/operationGate'
import { usePermission } from '@/composables/usePermission'
import { useUserStore } from '@/store/userInfo'
import confirmDialog from '@/scripts/utils/confirmDialog'
import message from '@/scripts/utils/message'
import { getApiErrorMessage, showRequestError } from '@/scripts/utils/apiError'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { debounce } from '@/scripts/utils/debounce'
import type { PermissionGroupSummary } from '@/types/permission'
import type { PasswordResetRequestId, PasswordResetRequestListItem, UserListItem } from '@/types/user'

interface ApiListResponse<T> {
  data?: {
    total?: number
    list?: T[]
    maxPage?: number
    currentPage?: number
  }
}

const { t, te } = useI18n()
const { can, canAny } = usePermission()
const userStore = useUserStore()

const canManageUsers = computed(() => can('user.manage'))
const canSecurityManage = computed(() => can('user.security.manage'))
const canManagePermissions = computed(() => canAny(['permission.manage', 'user.manage']))
const canManageOverrides = computed(() => can('permission.manage'))

const activeTab = ref<'users' | 'passwordReset'>('users')

// Users list state
const search = ref('')
const statusFilter = ref<'all' | 'enabled' | 'disabled'>('all')
const groupFilter = ref<number | null>(null)
const sortOption = ref<'id_asc' | 'created_desc' | 'lastLogin_desc' | 'userName_asc'>('id_asc')
const pageSize = ref<number>(20)
const currentPage = ref<number>(1)
const maxPage = ref<number>(0)
const totalUsers = ref<number>(0)
const usersLoading = ref<boolean>(false)
const usersError = ref<string>('')
const userListData = ref<UserListItem[]>([])
const roleFilterOptions = ref<PermissionGroupSummary[]>([])

// Dialog & Drawer state
const newUserOpen = ref(false)
const detailDrawerOpen = ref(false)
const detailRefreshKey = ref(0)
const activeUser = ref<UserListItem | null>(null)
const editProfileOpen = ref(false)
const resetPasswordOpen = ref(false)
const disableDialogOpen = ref(false)
const deleteDialogOpen = ref(false)
const editUserPermission = ref<{ flag: boolean; uid: number }>({ flag: false, uid: 0 })

// Password reset requests state
const passwordResetRequests = ref<PasswordResetRequestListItem[]>([])
const passwordResetLoading = ref(false)
const passwordResetError = ref('')
const passwordResetPage = ref(1)
const passwordResetMaxPage = ref(0)
const passwordResetTotal = ref(0)

let unmounted = false
let userListRequestSeq = 0
let passwordResetRequestSeq = 0
let isResettingFilters = false

const hasActiveFilters = computed(
  () => Boolean(String(search.value ?? '').trim()) || statusFilter.value !== 'all' || groupFilter.value !== null,
)

const statusItems = computed(() => [
  { title: t('userManagement.filters.allStatus'), value: 'all' },
  { title: t('userManagement.filters.enabledOnly'), value: 'enabled' },
  { title: t('userManagement.filters.disabledOnly'), value: 'disabled' },
])

const sortItems = computed(() => [
  { title: t('userManagement.filters.sortOldest'), value: 'id_asc' },
  { title: t('userManagement.filters.sortNewest'), value: 'created_desc' },
  { title: t('userManagement.filters.sortLastLogin'), value: 'lastLogin_desc' },
  { title: t('userManagement.filters.sortUsername'), value: 'userName_asc' },
])

const pageSizeItems = [10, 20, 50]

function resolveSortParams(): { sortBy: 'id' | 'userName' | 'createdAt' | 'lastLoginTime'; sortOrder: 'asc' | 'desc' } {
  switch (sortOption.value) {
    case 'created_desc':
      return { sortBy: 'createdAt', sortOrder: 'desc' }
    case 'lastLogin_desc':
      return { sortBy: 'lastLoginTime', sortOrder: 'desc' }
    case 'userName_asc':
      return { sortBy: 'userName', sortOrder: 'asc' }
    default:
      return { sortBy: 'id', sortOrder: 'asc' }
  }
}

function groupOptionTitle(group: PermissionGroupSummary): string {
  if (group.nameKey && te(group.nameKey)) return t(group.nameKey)
  return group.name
}

const displayDateTime = (value: string | null | undefined) => displayBrowserDateTime(value, value || '-')

function isExpiredTime(value: string | null | undefined): boolean {
  if (!value) return false
  const ts = Date.parse(value)
  return !Number.isNaN(ts) && ts <= Date.now()
}

function getUserList(searchVal = search.value, page = currentPage.value, size = pageSize.value): void {
  const requestSeq = ++userListRequestSeq
  usersLoading.value = true
  usersError.value = ''
  const { sortBy, sortOrder } = resolveSortParams()
  const normalizedSearch = String(searchVal ?? '')
  userApi.getUserList(null, normalizedSearch, page, size, {
    status: statusFilter.value,
    groupId: groupFilter.value,
    sortBy,
    sortOrder,
  }).then((res: ApiListResponse<UserListItem>) => {
    if (unmounted || requestSeq !== userListRequestSeq) return
    const data = res?.data
    const items = Array.isArray(data?.list) ? data.list : []
    userListData.value = items
    maxPage.value = Number(data?.maxPage ?? 0)
    currentPage.value = Number(data?.currentPage ?? page)
    totalUsers.value = typeof data?.total === 'number' ? data.total : items.length
    if (activeUser.value) {
      const updated = items.find((u) => Number(u.id) === Number(activeUser.value?.id))
      if (updated) activeUser.value = updated
    }
  }).catch((err: unknown) => {
    if (unmounted || requestSeq !== userListRequestSeq) return
    usersError.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => {
    if (!unmounted && requestSeq === userListRequestSeq) {
      usersLoading.value = false
    }
  })
}

async function loadRoleFilters(): Promise<void> {
  try {
    const res = await permissionApi.listGroups('', 1, 100, { status: 'enabled' })
    if (!unmounted) roleFilterOptions.value = res.list
  } catch {
    // 非阻塞：权限不足或加载失败时隐藏角色筛选选项
  }
}

function loadPasswordResetRequests(page = passwordResetPage.value, size = 20): void {
  const requestSeq = ++passwordResetRequestSeq
  passwordResetLoading.value = true
  passwordResetError.value = ''
  getPasswordResetRequestsApi({ page, pageSize: size }).then((res: ApiListResponse<PasswordResetRequestListItem>) => {
    if (unmounted || requestSeq !== passwordResetRequestSeq) return
    const data = res?.data
    const items = Array.isArray(data?.list) ? data.list : []
    passwordResetRequests.value = items
    passwordResetMaxPage.value = Number(data?.maxPage ?? 0)
    passwordResetPage.value = Number(data?.currentPage ?? page)
    passwordResetTotal.value = typeof data?.total === 'number' ? data.total : items.length
  }).catch((err: unknown) => {
    if (unmounted || requestSeq !== passwordResetRequestSeq) return
    passwordResetError.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }).finally(() => {
    if (!unmounted && requestSeq === passwordResetRequestSeq) {
      passwordResetLoading.value = false
    }
  })
}

const debouncedUserSearch = debounce(() => {
  currentPage.value = 1
  getUserList(search.value, 1, pageSize.value)
}, 300)

function onSearchInput(val: string | null): void {
  search.value = val ?? ''
}

function handleUserPageChange(page: number): void {
  currentPage.value = page
  getUserList(search.value, page, pageSize.value)
}

function handlePasswordResetPageChange(page: number): void {
  passwordResetPage.value = page
  if (activeTab.value === 'passwordReset') {
    loadPasswordResetRequests(page)
  }
}

function resetFilters(): void {
  debouncedUserSearch.cancel()
  isResettingFilters = true
  search.value = ''
  statusFilter.value = 'all'
  groupFilter.value = null
  sortOption.value = 'id_asc'
  currentPage.value = 1
  getUserList('', 1, pageSize.value)
  void nextTick(() => {
    isResettingFilters = false
  })
}

function refreshUsersAndDetail(): void {
  getUserList()
  if (detailDrawerOpen.value) {
    detailRefreshKey.value += 1
  }
}

function handleSearchKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter') return
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  debouncedUserSearch.cancel()
  currentPage.value = 1
  getUserList(search.value, 1, pageSize.value)
}

function openUserDetail(target: UserListItem): void {
  activeUser.value = target
  detailDrawerOpen.value = true
}

function openEditProfile(target: UserListItem): void {
  activeUser.value = target
  editProfileOpen.value = true
}

function openEditPermissions(target: UserListItem): void {
  activeUser.value = target
  editUserPermission.value = { flag: true, uid: Number(target.id) }
}

function openResetPassword(target: UserListItem): void {
  activeUser.value = target
  resetPasswordOpen.value = true
}

function handleToggleStatus(target: UserListItem): void {
  activeUser.value = target
  if (!target.disable) {
    disableDialogOpen.value = true
    return
  }
  confirmDialog(
    t('userManagement.messages.enableConfirm'),
    t('userManagement.extraMessages.enableConfirmTarget', { name: target.userName }),
    async () => {
      try {
        await updateUserInfoApi(target.id, { disable: false })
        message.showSuccess(null, t('userManagement.extraMessages.userEnabled', { name: target.userName }))
        refreshUsersAndDetail()
      } catch (err) {
        showRequestError(message, null, err, t('common.feedback.operationFailed'))
      }
    },
  )
}

function handleReset2FA(target: UserListItem): void {
  confirmDialog(
    t('userManagement.messages.reset2FAConfirmTitle'),
    t('userManagement.extraMessages.reset2FAConfirmTarget', { name: target.userName }),
    async () => {
      const code = await collectOperationTwoFactorCode()
      if (code === null) return
      try {
        await resetUserTwoFactorApi(target.id, code || undefined)
        message.showSuccess(null, t('userManagement.messages.reset2FASuccess'))
        refreshUsersAndDetail()
      } catch (err) {
        showRequestError(message, null, err, t('common.feedback.operationFailed'))
      }
    },
  )
}

function openDeleteUser(target: UserListItem): void {
  activeUser.value = target
  deleteDialogOpen.value = true
}

function handleUserDeleted(): void {
  detailDrawerOpen.value = false
  activeUser.value = null
  getUserList()
}

function closeEditUserPermissionWindow(): void {
  editUserPermission.value = { flag: false, uid: 0 }
  refreshUsersAndDetail()
}

function closeNewUserWindow(): void {
  newUserOpen.value = false
}

function handleApproveRequest(item: PasswordResetRequestListItem): void {
  const displayName = item.userName || item.realName || item.email || item.id
  confirmDialog(
    t('passwordReset.admin.messages.approveConfirmTitle'),
    t('userManagement.extraMessages.approveResetTarget', { name: displayName }),
    async () => {
      try {
        await approvePasswordResetRequestApi(item.id as PasswordResetRequestId)
        message.showSuccess(null, t('passwordReset.admin.messages.approved'))
        loadPasswordResetRequests(passwordResetPage.value)
      } catch (err: unknown) {
        showRequestError(message, null, err, t('common.feedback.operationFailed'))
      }
    },
  )
}

function handleRejectRequest(item: PasswordResetRequestListItem): void {
  const displayName = item.userName || item.realName || item.email || item.id
  confirmDialog(
    t('passwordReset.admin.messages.rejectConfirmTitle'),
    t('userManagement.extraMessages.rejectResetTarget', { name: displayName }),
    async () => {
      try {
        await rejectPasswordResetRequestApi(item.id as PasswordResetRequestId)
        message.showSuccess(null, t('passwordReset.admin.messages.rejected'))
        loadPasswordResetRequests(passwordResetPage.value)
      } catch (err: unknown) {
        showRequestError(message, null, err, t('common.feedback.operationFailed'))
      }
    },
  )
}

onMounted(() => {
  getUserList()
  void loadRoleFilters()
  if (canManageUsers.value) {
    loadPasswordResetRequests(1, 20)
  }
})

watch(search, () => {
  if (isResettingFilters) return
  userListRequestSeq += 1
  debouncedUserSearch()
})

watch([statusFilter, groupFilter, sortOption, pageSize], () => {
  if (isResettingFilters) return
  currentPage.value = 1
  getUserList(search.value, 1, pageSize.value)
})

watch(activeTab, (tab) => {
  if (tab === 'passwordReset') {
    loadPasswordResetRequests(passwordResetPage.value)
  }
})

onBeforeUnmount(() => {
  unmounted = true
  userListRequestSeq += 1
  passwordResetRequestSeq += 1
  debouncedUserSearch.cancel()
})

defineExpose({
  getUserList,
  loadPasswordResetRequests,
})
</script>

<template>
  <div class="user-manager-layout">
    <div class="user-manager-layout__top">
      <v-tabs v-model="activeTab" density="comfortable" color="primary">
        <v-tab value="users" prepend-icon="mdi-account-group-outline">
          <span>{{ t('passwordReset.admin.tabs.userList') }}</span>
          <v-chip v-if="totalUsers > 0" size="x-small" variant="tonal" class="ml-2">
            {{ totalUsers }}
          </v-chip>
        </v-tab>
        <v-tab v-if="canManageUsers" value="passwordReset" prepend-icon="mdi-lock-question">
          <span>{{ t('passwordReset.admin.tabs.pendingRequests') }}</span>
          <v-chip
            v-if="passwordResetTotal > 0"
            size="x-small"
            color="warning"
            variant="flat"
            class="ml-2"
          >
            {{ passwordResetTotal }}
          </v-chip>
        </v-tab>
      </v-tabs>

      <v-btn
        v-if="activeTab === 'users' && canManageUsers"
        id="addUser"
        color="primary"
        variant="flat"
        prepend-icon="mdi-account-plus-outline"
        @click="newUserOpen = true"
      >
        {{ t('userManagement.actions.add') }}
      </v-btn>
      <v-btn
        v-else-if="activeTab === 'passwordReset'"
        variant="outlined"
        size="small"
        prepend-icon="mdi-refresh"
        :loading="passwordResetLoading"
        @click="loadPasswordResetRequests(passwordResetPage)"
      >
        {{ t('common.actions.refresh') }}
      </v-btn>
    </div>

    <v-tabs-window v-model="activeTab">
      <v-tabs-window-item value="users">
        <div role="search" class="user-filter-bar" :aria-label="t('userManagement.placeholders.search')">
          <v-text-field
            id="searchUser"
            :model-value="search"
            class="user-filter-bar__search"
            density="compact"
            variant="outlined"
            :label="t('userManagement.placeholders.search')"
            :placeholder="t('userManagement.filters.searchPlaceholder')"
            prepend-inner-icon="mdi-magnify"
            clearable
            single-line
            hide-details
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            @update:model-value="onSearchInput"
            @keydown="handleSearchKeydown"
          />

          <v-select
            v-model="statusFilter"
            :items="statusItems"
            class="user-filter-bar__select"
            density="compact"
            variant="outlined"
            hide-details
            :aria-label="t('userManagement.extraFields.status')"
          />

          <v-autocomplete
            v-if="roleFilterOptions.length > 0"
            v-model="groupFilter"
            :items="roleFilterOptions"
            :item-title="groupOptionTitle"
            item-value="id"
            :placeholder="t('userManagement.filters.allRoles')"
            :aria-label="t('userManagement.fields.permission')"
            class="user-filter-bar__role"
            density="compact"
            variant="outlined"
            clearable
            hide-details
          />

          <v-select
            v-model="sortOption"
            :items="sortItems"
            class="user-filter-bar__select"
            density="compact"
            variant="outlined"
            prepend-inner-icon="mdi-sort"
            hide-details
            :aria-label="t('userManagement.filters.sortBy')"
          />

          <div class="user-filter-bar__tools">
            <v-btn
              v-if="hasActiveFilters"
              variant="text"
              size="small"
              prepend-icon="mdi-filter-off-outline"
              @click="resetFilters"
            >
              {{ t('userManagement.extraActions.resetFilters') }}
            </v-btn>
            <v-btn
              icon="mdi-refresh"
              variant="text"
              size="small"
              :loading="usersLoading"
              :aria-label="t('common.actions.refresh')"
              @click="getUserList()"
            />
          </div>
        </div>

        <div class="sm-list-table--page-frame user-manager-layout__table">
          <div class="sm-page-table__body">
            <UserList
              :user-list="userListData"
              :loading="usersLoading"
              :error="usersError"
              :filtered="hasActiveFilters"
              :current-user-id="userStore.id"
              :can-manage="canManageUsers"
              :can-security-manage="canSecurityManage"
              :can-manage-permissions="canManagePermissions"
              @detail="openUserDetail"
              @edit="openEditProfile"
              @edit-permissions="openEditPermissions"
              @reset-password="openResetPassword"
              @reset2-f-a="handleReset2FA"
              @toggle-status="handleToggleStatus"
              @delete="openDeleteUser"
              @retry="getUserList()"
              @reset-filters="resetFilters"
              @add-user="newUserOpen = true"
              @update="getUserList()"
            />
          </div>

          <div v-if="totalUsers > 0 || maxPage > 1" class="user-pagination-bar">
            <div class="d-flex flex-wrap align-center ga-3">
              <span class="text-caption text-medium-emphasis">
                {{ t('userManagement.filters.totalUsers', { count: totalUsers }) }}
              </span>
              <div class="d-flex align-center ga-2">
                <span class="text-caption text-medium-emphasis text-no-wrap">{{ t('userManagement.filters.pageSize') }}</span>
                <v-select
                  v-model="pageSize"
                  :items="pageSizeItems"
                  density="compact"
                  variant="outlined"
                  hide-details
                  class="user-pagination-bar__size"
                  :aria-label="t('userManagement.filters.pageSize')"
                />
              </div>
            </div>
            <v-pagination
              v-if="maxPage > 1"
              :model-value="currentPage"
              :length="maxPage"
              :total-visible="6"
              density="compact"
              rounded="circle"
              @update:model-value="handleUserPageChange"
            />
          </div>
        </div>
      </v-tabs-window-item>

      <v-tabs-window-item v-if="canManageUsers" value="passwordReset">
        <div class="password-reset-panel sm-list-table--page-frame user-manager-layout__table">
          <v-progress-linear v-if="passwordResetLoading" indeterminate color="primary" />

          <AppErrorState
            v-if="passwordResetError && passwordResetRequests.length === 0"
            :description="passwordResetError"
            :retrying="passwordResetLoading"
            @retry="loadPasswordResetRequests(passwordResetPage)"
          />

          <v-table v-else-if="passwordResetRequests.length > 0" class="sm-page-table__body" density="comfortable">
            <thead>
              <tr>
                <th scope="col">{{ t('userManagement.extraFields.user') }}</th>
                <th scope="col">{{ t('passwordReset.admin.fields.email') }}</th>
                <th scope="col">{{ t('passwordReset.admin.fields.requestIp') }}</th>
                <th scope="col">{{ t('passwordReset.admin.fields.status') }}</th>
                <th scope="col">{{ t('passwordReset.admin.fields.requestedAt') }}</th>
                <th scope="col">{{ t('userManagement.extraFields.expiresAt') }}</th>
                <th scope="col" class="text-right">{{ t('common.fields.actions') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in passwordResetRequests" :key="item.id">
                <td>
                  <div class="d-flex align-center ga-2">
                    <UserAvatar :name="item.userName" :real-name="item.realName" :size="30" />
                    <div class="min-w-0">
                      <div class="font-weight-medium text-body-2">{{ item.userName || '-' }}</div>
                      <div v-if="item.realName" class="text-caption text-medium-emphasis">{{ item.realName }}</div>
                    </div>
                  </div>
                </td>
                <td>{{ item.email || '-' }}</td>
                <td class="font-mono text-caption">{{ item.requestIp || '-' }}</td>
                <td>
                  <v-chip
                    size="small"
                    variant="tonal"
                    :color="item.status === 'pending' ? 'warning' : item.status === 'approved' ? 'success' : 'error'"
                  >
                    {{ t(`passwordReset.admin.status.${item.status || 'pending'}`) }}
                  </v-chip>
                </td>
                <td class="text-no-wrap">{{ displayDateTime(item.createdAt) }}</td>
                <td class="text-no-wrap">
                  <span :class="{ 'text-error': isExpiredTime(item.expiresAt) }">
                    {{ displayDateTime(item.expiresAt) }}
                  </span>
                </td>
                <td class="text-right">
                  <div class="sm-row-actions">
                    <v-btn
                      v-if="item.status === 'pending'"
                      variant="tonal"
                      size="small"
                      color="success"
                      prepend-icon="mdi-check"
                      @click="handleApproveRequest(item)"
                    >
                      {{ t('passwordReset.admin.actions.approve') }}
                    </v-btn>
                    <v-btn
                      v-if="item.status === 'pending'"
                      variant="text"
                      size="small"
                      color="error"
                      prepend-icon="mdi-close"
                      @click="handleRejectRequest(item)"
                    >
                      {{ t('passwordReset.admin.actions.reject') }}
                    </v-btn>
                  </div>
                </td>
              </tr>
            </tbody>
          </v-table>

          <div v-else-if="!passwordResetLoading" class="sm-page-table__body">
            <AppEmptyState
              illustration="no-approvals"
              :title="t('passwordReset.admin.empty')"
            />
          </div>

          <v-pagination
            v-if="passwordResetMaxPage > 1"
            :model-value="passwordResetPage"
            :length="passwordResetMaxPage"
            :total-visible="6"
            density="compact"
            rounded="circle"
            class="mt-3"
            @update:model-value="handlePasswordResetPageChange"
          />
        </div>
      </v-tabs-window-item>
    </v-tabs-window>

    <UserDetailDrawer
      v-model:open="detailDrawerOpen"
      :user="activeUser"
      :refresh-key="detailRefreshKey"
      :can-manage="canManageUsers"
      :can-security-manage="canSecurityManage"
      :can-manage-permissions="canManagePermissions"
      @edit="openEditProfile"
      @edit-permissions="openEditPermissions"
      @reset-password="openResetPassword"
      @reset2-f-a="handleReset2FA"
      @toggle-status="handleToggleStatus"
      @delete="openDeleteUser"
    />

    <NewUser
      :flag="newUserOpen"
      @created="getUserList()"
      @close="closeNewUserWindow"
    />

    <EditUserDialog
      v-model="editProfileOpen"
      :user="activeUser"
      @saved="refreshUsersAndDetail()"
    />

    <ResetPasswordDialog
      v-model="resetPasswordOpen"
      :user="activeUser"
      @saved="refreshUsersAndDetail()"
    />

    <EditUserPermission
      :uid="editUserPermission.uid"
      :flag="editUserPermission.flag"
      :can-manage-overrides="canManageOverrides"
      @close="closeEditUserPermissionWindow"
    />

    <DisableUserDialog
      v-model="disableDialogOpen"
      :user="activeUser"
      @disabled="refreshUsersAndDetail()"
    />

    <DeleteUserDialog
      v-model="deleteDialogOpen"
      :user="activeUser"
      @deleted="handleUserDeleted"
    />
  </div>
</template>

<style scoped>
.user-manager-layout {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

/* Keep pagination adjacent to short lists, while long lists scroll. */
.user-manager-layout__table {
  block-size: auto;
  max-block-size: var(--sm-page-table-height, max(280px, calc(100dvh - 280px)));
}

.user-manager-layout__table > .sm-page-table__body { flex: 1 1 auto; }

.user-manager-layout__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), calc(var(--sm-card-border-opacity, 0.12) * 0.9));
  padding-bottom: 8px;
}

.user-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.user-filter-bar__search {
  flex: 1 1 240px;
  min-width: 200px;
}

.user-filter-bar__select {
  flex: 0 1 160px;
  min-width: 136px;
}

.user-filter-bar__role {
  flex: 0 1 200px;
  min-width: 160px;
}

.user-filter-bar__tools {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-inline-start: auto;
}

.user-pagination-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 12px;
  padding-inline-end: 64px;
  border-top: 1px solid rgba(var(--v-border-color), calc(var(--sm-card-border-opacity, 0.12) * 0.9));
}

.user-pagination-bar__size {
  width: 104px;
  min-width: 104px;
}

.font-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

@media (max-width: 760px) {
  .user-filter-bar__search {
    flex: 1 1 180px;
    min-width: 0;
    order: 1;
  }

  .user-filter-bar__tools {
    flex: 0 0 auto;
    margin-inline-start: 0;
    order: 2;
  }

  .user-filter-bar__select,
  .user-filter-bar__role {
    flex: 1 1 100%;
    min-width: 0;
    order: 3;
  }
}
</style>
