<script setup lang="ts">
import { computed, getCurrentInstance } from 'vue'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppErrorState from '@/components/common/AppErrorState.vue'
import AppTableState from '@/components/common/AppTableState.vue'
import UserAvatar from '@/components/users/UserAvatar.vue'
import type { UserGroupBrief, UserListItem } from '@/types/user'

const props = withDefaults(defineProps<{
  userList: UserListItem[]
  filtered?: boolean
  loading?: boolean
  error?: string
  currentUserId?: number | string | null
  canManage?: boolean
  canSecurityManage?: boolean
  canManagePermissions?: boolean
}>(), {
  filtered: false,
  loading: false,
  error: '',
  currentUserId: null,
  canManage: true,
  canSecurityManage: true,
  canManagePermissions: true,
})

const emit = defineEmits<{
  detail: [user: UserListItem]
  edit: [user: UserListItem]
  editPermissions: [user: UserListItem]
  resetPassword: [user: UserListItem]
  reset2FA: [user: UserListItem]
  toggleStatus: [user: UserListItem]
  delete: [user: UserListItem]
  retry: []
  resetFilters: []
  addUser: []
  action: [uid: number, action: string, currentValue?: unknown]
  update: []
}>()

const instance = getCurrentInstance()

function translate(key: string, params?: Record<string, unknown>): string {
  const proxy = instance?.proxy as { $t?: (k: string, p?: Record<string, unknown>) => string } | null
  if (typeof proxy?.$t === 'function') {
    return params ? proxy.$t(key, params) : proxy.$t(key)
  }
  return key
}

function hasTranslation(key: string): boolean {
  const proxy = instance?.proxy as { $te?: (k: string) => boolean } | null
  return typeof proxy?.$te === 'function' ? proxy.$te(key) : false
}

const tableColumns = [
  { key: 'user' },
  { key: 'contact' },
  { key: 'roles' },
  { key: 'status' },
  { key: 'security' },
  { key: 'lastLogin' },
  { key: 'actions' },
] as const

const isEmpty = computed(() => !props.error && props.userList.length === 0)

function isBuiltin(item: UserListItem): boolean {
  return Number(item.id) === 1
}

function isSelf(item: UserListItem): boolean {
  return props.currentUserId !== null
    && props.currentUserId !== undefined
    && Number(item.id) === Number(props.currentUserId)
}

function resolveGroupTitle(group: UserGroupBrief): string {
  if (group.nameKey && hasTranslation(group.nameKey)) {
    return translate(group.nameKey)
  }
  return String(group.name || '').trim()
}

interface RoleBadge {
  key: string
  label: string
  color: string
}

function roleBadges(item: UserListItem): RoleBadge[] {
  if (Array.isArray(item.groups) && item.groups.length > 0) {
    const badges: RoleBadge[] = []
    const seenIds = new Set<number>()
    for (const group of item.groups) {
      const gid = Number(group.id)
      if (Number.isSafeInteger(gid) && seenIds.has(gid)) continue
      const label = resolveGroupTitle(group)
      if (!label) continue
      if (Number.isSafeInteger(gid)) seenIds.add(gid)
      badges.push({
        key: `${group.id}-${group.key || label}`,
        label,
        color: group.badgeColor || 'primary',
      })
    }
    if (badges.length > 0) return badges
  }
  const fallback = String(item.primaryGroupName || item.roleName || '').trim()
  if (fallback) {
    return [{ key: fallback, label: fallback, color: 'primary' }]
  }
  return []
}

function allRolesText(item: UserListItem): string {
  const badges = roleBadges(item)
  return badges.length > 0
    ? badges.map((b) => b.label).join(' / ')
    : translate('userManagement.empty.noPermission')
}

function formatDateTime(value: string | null | undefined): string {
  return displayBrowserDateTime(value)
}

function protectedTooltip(item: UserListItem): string {
  if (isBuiltin(item)) return translate('userManagement.hints.cannotModifyBuiltin')
  if (isSelf(item)) return translate('userManagement.hints.cannotModifySelf')
  return ''
}

function hasMoreActions(item: UserListItem): boolean {
  return Boolean(
    props.canManage
    || props.canManagePermissions
    || (props.canSecurityManage && item.enable2FA),
  )
}
</script>

<template>
  <AppErrorState
    v-if="error && userList.length === 0"
    :description="error"
    :retrying="loading"
    @retry="emit('retry')"
  />

  <div v-else class="user-table-wrap">
    <v-progress-linear v-if="loading && userList.length > 0" indeterminate color="primary" />

    <div class="sm-list-table sm-list-table--pinned-actions">
      <v-table class="user-list-table" density="comfortable">
        <thead>
          <tr>
            <th scope="col">{{ $t('userManagement.extraFields.user') }}</th>
            <th scope="col">{{ $t('userManagement.extraFields.contact') }}</th>
            <th scope="col">{{ $t('userManagement.fields.permission') }}</th>
            <th scope="col">{{ $t('userManagement.extraFields.status') }}</th>
            <th scope="col">{{ $t('userManagement.extraFields.security') }}</th>
            <th scope="col">{{ $t('userManagement.fields.lastLogin') }}</th>
            <th scope="col" class="text-right">{{ $t('common.fields.actions') }}</th>
          </tr>
        </thead>

        <AppTableState
          v-if="isEmpty && loading"
          :columns="tableColumns"
          :loading="true"
          :empty="true"
          :rows="6"
        />

        <tbody v-else-if="isEmpty">
          <tr>
            <td :colspan="tableColumns.length" class="pa-0 border-0">
              <AppEmptyState
                :illustration="filtered ? 'no-search-results' : 'no-users'"
                :title="filtered ? $t('userManagement.extraEmpty.noFilteredUsersTitle') : $t('userManagement.extraEmpty.noUsersTitle')"
                :description="filtered ? $t('userManagement.extraEmpty.noFilteredUsersDesc') : $t('userManagement.extraEmpty.noUsersDesc')"
                :action-text="filtered ? $t('userManagement.extraActions.resetFilters') : (canManage ? $t('userManagement.actions.add') : '')"
                :action-icon="filtered ? 'mdi-filter-off-outline' : 'mdi-account-plus-outline'"
                @action="filtered ? emit('resetFilters') : emit('addUser')"
              />
            </td>
          </tr>
        </tbody>

        <tbody v-else>
          <tr v-for="item in userList" :key="item.id" :class="{ 'user-row--disabled': item.disable }">
            <!-- User Identity -->
            <td>
              <button
                type="button"
                class="user-identity-btn"
                :aria-label="`${$t('userManagement.extraActions.viewDetail')}: ${item.userName}`"
                @click="emit('detail', item)"
              >
                <UserAvatar :name="item.userName" :real-name="item.realName" :disabled="Boolean(item.disable)" :size="34" />
                <div class="user-identity-btn__meta">
                  <div class="user-identity-btn__top">
                    <span class="user-identity-btn__name" :title="item.userName">{{ item.userName }}</span>
                    <v-chip v-if="isBuiltin(item)" size="x-small" color="primary" variant="tonal">
                      {{ $t('userManagement.badges.builtin') }}
                    </v-chip>
                    <v-chip v-if="isSelf(item)" size="x-small" color="info" variant="tonal">
                      {{ $t('userManagement.badges.currentUser') }}
                    </v-chip>
                    <v-chip v-if="item.isNewUser" size="x-small" color="warning" variant="outlined">
                      {{ $t('userManagement.badges.pendingInit') }}
                    </v-chip>
                  </div>
                  <span class="user-identity-btn__sub" :title="item.realName || $t('userManagement.empty.notSet')">
                    {{ item.realName || $t('userManagement.empty.notSet') }}
                  </span>
                </div>
              </button>
            </td>

            <!-- Contact -->
            <td>
              <div class="user-contact-cell">
                <div v-if="item.email" class="user-contact-cell__line" :title="item.email">
                  <v-icon icon="mdi-email-outline" size="14" class="text-medium-emphasis flex-shrink-0" />
                  <span class="sm-cell-ellipsis">{{ item.email }}</span>
                </div>
                <div v-if="item.phone" class="user-contact-cell__line text-caption text-medium-emphasis" :title="item.phone">
                  <v-icon icon="mdi-phone-outline" size="14" class="flex-shrink-0" />
                  <span class="sm-cell-ellipsis">{{ item.phone }}</span>
                </div>
                <span v-if="!item.email && !item.phone" class="text-caption text-medium-emphasis">—</span>
              </div>
            </td>

            <!-- Roles -->
            <td>
              <div class="user-roles-cell" :title="allRolesText(item)">
                <template v-if="roleBadges(item).length > 0">
                  <v-chip
                    v-for="badge in roleBadges(item).slice(0, 2)"
                    :key="badge.key"
                    size="small"
                    :color="badge.color"
                    variant="tonal"
                    :class="{ 'cursor-pointer': canManage || canManagePermissions }"
                    @click="(canManage || canManagePermissions) && emit('editPermissions', item)"
                  >
                    {{ badge.label }}
                  </v-chip>
                  <v-chip
                    v-if="roleBadges(item).length > 2"
                    size="x-small"
                    variant="outlined"
                    :title="allRolesText(item)"
                  >
                    +{{ roleBadges(item).length - 2 }}
                  </v-chip>
                </template>
                <v-chip
                  v-else
                  size="small"
                  variant="outlined"
                  class="text-medium-emphasis"
                  :class="{ 'cursor-pointer': canManage || canManagePermissions }"
                  @click="(canManage || canManagePermissions) && emit('editPermissions', item)"
                >
                  {{ $t('userManagement.empty.noPermission') }}
                </v-chip>
              </div>
            </td>

            <!-- Status -->
            <td>
              <v-chip
                size="small"
                :color="item.disable ? 'error' : 'success'"
                variant="tonal"
                :prepend-icon="item.disable ? 'mdi-close-circle-outline' : 'mdi-check-circle-outline'"
              >
                {{ item.disable ? $t('common.status.disabled') : $t('common.status.enabled') }}
              </v-chip>
            </td>

            <!-- Security -->
            <td>
              <div class="user-security-cell">
                <v-chip
                  :color="item.enable2FA ? 'success' : 'default'"
                  size="x-small"
                  variant="tonal"
                  :prepend-icon="item.enable2FA ? 'mdi-shield-check-outline' : 'mdi-shield-outline'"
                  :title="item.enable2FA ? (item.twoFactorMethodNames?.join(', ') || $t('twoFactor.status.bound')) : $t('twoFactor.status.notBound')"
                >
                  {{ item.enable2FA ? (item.twoFactorMethodNames?.join(', ') || $t('twoFactor.status.bound')) : $t('twoFactor.status.notBound') }}
                </v-chip>
                <span class="text-caption text-medium-emphasis text-no-wrap">
                  {{ $t('userManagement.badges.devicesLimit', { count: item.maxLoginDevices ?? 3 }) }}
                </span>
              </div>
            </td>

            <!-- Last Login -->
            <td>
              <template v-if="item.lastLoginTime">
                <div class="user-list-table__datetime">{{ formatDateTime(item.lastLoginTime) }}</div>
                <div v-if="item.lastLoginIP" class="user-list-table__ip text-caption text-medium-emphasis">
                  {{ item.lastLoginIP }}
                </div>
              </template>
              <span v-else class="text-caption text-medium-emphasis">{{ $t('userManagement.empty.neverLogin') }}</span>
            </td>

            <!-- Actions -->
            <td class="text-right">
              <div class="sm-row-actions">
                <v-btn
                  size="small"
                  variant="text"
                  :aria-label="`${$t('userManagement.extraActions.viewDetail')} ${item.userName}`"
                  @click="emit('detail', item)"
                >
                  {{ $t('userManagement.extraActions.viewDetail') }}
                </v-btn>
                <v-btn
                  v-if="canManage"
                  size="small"
                  variant="text"
                  color="primary"
                  :aria-label="`${$t('common.actions.edit')} ${item.userName}`"
                  @click="emit('edit', item)"
                >
                  {{ $t('common.actions.edit') }}
                </v-btn>
                <v-menu v-if="hasMoreActions(item)" location="bottom end">
                  <template #activator="{ props: menuProps }">
                    <v-btn
                      v-bind="menuProps"
                      icon="mdi-dots-vertical"
                      size="small"
                      variant="text"
                      :aria-label="`${$t('userManagement.extraActions.moreActions')} ${item.userName}`"
                    />
                  </template>
                  <v-list density="compact" min-width="196">
                    <v-list-item
                      v-if="canManage || canManagePermissions"
                      prepend-icon="mdi-shield-account-outline"
                      :title="$t('userManagement.extraActions.managePermissions')"
                      @click="emit('editPermissions', item)"
                    />
                    <v-list-item
                      v-if="canManage"
                      prepend-icon="mdi-lock-reset"
                      :title="$t('userManagement.actions.resetPassword')"
                      @click="emit('resetPassword', item)"
                    />
                    <v-list-item
                      v-if="canSecurityManage && item.enable2FA"
                      prepend-icon="mdi-shield-off-outline"
                      :title="$t('userManagement.actions.reset2FA')"
                      @click="emit('reset2FA', item)"
                    />
                    <template v-if="canManage">
                      <v-divider class="my-1" />
                      <v-list-item
                        :prepend-icon="item.disable ? 'mdi-account-check-outline' : 'mdi-account-cancel-outline'"
                        :title="item.disable ? $t('userManagement.extraActions.enableUser') : $t('userManagement.extraActions.disableUser')"
                        :subtitle="protectedTooltip(item) || undefined"
                        :disabled="isBuiltin(item) || isSelf(item)"
                        :base-color="item.disable ? 'success' : 'warning'"
                        @click="emit('toggleStatus', item)"
                      />
                      <v-list-item
                        prepend-icon="mdi-delete-outline"
                        :title="$t('userManagement.extraActions.deleteUser')"
                        :subtitle="protectedTooltip(item) || undefined"
                        :disabled="isBuiltin(item) || isSelf(item)"
                        base-color="error"
                        @click="emit('delete', item)"
                      />
                    </template>
                  </v-list>
                </v-menu>
              </div>
            </td>
          </tr>
        </tbody>
      </v-table>
    </div>
  </div>
</template>

<style scoped>
.user-table-wrap {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.user-row--disabled {
  opacity: 0.72;
}

.user-identity-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 260px;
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

.user-identity-btn:hover {
  background: rgba(var(--v-theme-on-surface), 0.05);
}

.user-identity-btn:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

.user-identity-btn__meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 2px;
}

.user-identity-btn__top {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.user-identity-btn__name {
  font-weight: 600;
  font-size: 13.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 160px;
}

.user-identity-btn__sub {
  font-size: 12px;
  color: var(--sm-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-contact-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-width: 220px;
  min-width: 0;
}

.user-contact-cell__line {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.user-roles-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  max-width: 240px;
}

.user-security-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.user-list-table__datetime {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.user-list-table__ip {
  margin-top: 2px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
</style>
