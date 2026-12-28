<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getUserInfoByIdApi } from '@/shared/api/users'
import permissionApi from '@/shared/api/permission'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { isNodeExpired } from '@/shared/auth/permissionEditor'
import { usePermissionContextLookup } from '@/composables/usePermissionContextLookup'
import { useUserStore } from '@/store/userInfo'
import UserAvatar from '@/components/users/UserAvatar.vue'
import type { UserListItem } from '@/types/user'
import type { UserPermissionDetail } from '@/types/permission'

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  user: UserListItem | null
  refreshKey?: number
  canManage?: boolean
  canSecurityManage?: boolean
  canManagePermissions?: boolean
}>(), {
  refreshKey: 0,
  canManage: false,
  canSecurityManage: false,
  canManagePermissions: false,
})

const emit = defineEmits<{
  edit: [user: UserListItem]
  editPermissions: [user: UserListItem]
  resetPassword: [user: UserListItem]
  reset2FA: [user: UserListItem]
  toggleStatus: [user: UserListItem]
  delete: [user: UserListItem]
}>()

const { t, te } = useI18n()
const userStore = useUserStore()
const { warmContextLabels, formatContextBadge } = usePermissionContextLookup()

const loading = ref(false)
const freshUser = ref<UserListItem | null>(null)
const permDetail = ref<UserPermissionDetail | null>(null)
let fetchSeq = 0

const activeUser = computed<UserListItem | null>(() => {
  if (!props.user) return null
  return freshUser.value && Number(freshUser.value.id) === Number(props.user.id)
    ? { ...props.user, ...freshUser.value }
    : props.user
})

const isBuiltin = computed(() => Number(activeUser.value?.id) === 1)
const isSelf = computed(() => activeUser.value !== null && Number(activeUser.value.id) === Number(userStore.id))
const protectedReason = computed(() => {
  if (isBuiltin.value) return t('userManagement.hints.cannotModifyBuiltin')
  if (isSelf.value) return t('userManagement.hints.cannotModifySelf')
  return ''
})

const effectiveCount = computed(() => {
  const map = permDetail.value?.effectivePermissions || {}
  return Object.values(map).filter((entry) => entry.allowed).length
})

const uniqueFallbackGroups = computed(() => {
  const seen = new Set<number>()
  const out = []
  for (const group of activeUser.value?.groups || []) {
    const gid = Number(group.id)
    if (Number.isSafeInteger(gid) && seen.has(gid)) continue
    if (Number.isSafeInteger(gid)) seen.add(gid)
    out.push(group)
  }
  return out
})

function resolveGroupName(name?: string, nameKey?: string, groupId?: number): string {
  if (nameKey && te(nameKey)) return t(nameKey)
  return name || (groupId ? `#${groupId}` : '—')
}

async function loadDetails(): Promise<void> {
  if (!props.user?.id) return
  const seq = ++fetchSeq
  const uid = Number(props.user.id)
  loading.value = true
  try {
    const [infoRes, permRes] = await Promise.allSettled([
      getUserInfoByIdApi(uid),
      permissionApi.getUserPermissions(uid),
    ])
    if (seq !== fetchSeq) return
    if (infoRes.status === 'fulfilled' && infoRes.value?.data) {
      freshUser.value = infoRes.value.data as UserListItem
    }
    if (permRes.status === 'fulfilled') {
      permDetail.value = permRes.value
      warmContextLabels([
        ...(permRes.value.groups || []).map((g) => g.contexts),
        ...(permRes.value.nodes || []).map((n) => n.contexts),
      ])
    } else {
      permDetail.value = null
    }
  } finally {
    if (seq === fetchSeq) loading.value = false
  }
}

watch(
  () => [open.value, props.user?.id, props.refreshKey] as const,
  ([isOpen, uid]) => {
    if (isOpen && uid) {
      void loadDetails()
    } else if (!isOpen) {
      fetchSeq += 1
      freshUser.value = null
      permDetail.value = null
    }
  },
  { immediate: true },
)
</script>

<template>
  <v-navigation-drawer
    v-model="open"
    location="right"
    temporary
    width="520"
    :inert="!open"
    class="user-detail-drawer"
  >
    <div v-if="open && activeUser" class="sm-detail-panel sm-detail-panel--scrollable">
      <header class="sm-detail-panel__header">
        <div class="sm-detail-panel__heading">
          <UserAvatar
            :name="activeUser.userName"
            :real-name="activeUser.realName"
            :disabled="Boolean(activeUser.disable)"
            :size="44"
          />
          <div class="min-w-0">
            <h2 class="sm-detail-panel__title text-h6 font-weight-bold">{{ activeUser.userName }}</h2>
            <p class="text-caption text-medium-emphasis ma-0 text-truncate">
              {{ activeUser.realName || t('userManagement.empty.notSet') }}
              <span v-if="activeUser.email"> · {{ activeUser.email }}</span>
            </p>
            <div class="d-flex flex-wrap ga-1 mt-2">
              <v-chip
                size="x-small"
                :color="activeUser.disable ? 'error' : 'success'"
                variant="tonal"
              >
                {{ activeUser.disable ? t('common.status.disabled') : t('common.status.enabled') }}
              </v-chip>
              <v-chip v-if="isBuiltin" size="x-small" color="primary" variant="tonal">
                {{ t('userManagement.badges.builtin') }}
              </v-chip>
              <v-chip v-if="isSelf" size="x-small" color="info" variant="tonal">
                {{ t('userManagement.badges.currentUser') }}
              </v-chip>
              <v-chip v-if="permDetail?.isSuperuser" size="x-small" color="warning" variant="tonal">
                {{ t('userManagement.badges.superuser') }}
              </v-chip>
              <v-chip v-if="activeUser.isNewUser" size="x-small" color="warning" variant="outlined">
                {{ t('userManagement.badges.pendingInit') }}
              </v-chip>
            </div>
          </div>
        </div>
        <div class="sm-detail-panel__tools">
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            :aria-label="t('common.actions.close')"
            @click="open = false"
          />
        </div>
      </header>

      <v-progress-linear v-if="loading" indeterminate color="primary" />

      <div class="sm-detail-panel__body d-flex flex-column ga-5">
        <!-- Quick Actions -->
        <div v-if="canManage || canManagePermissions" class="d-flex flex-wrap ga-2">
          <v-btn
            v-if="canManage"
            size="small"
            variant="tonal"
            color="primary"
            prepend-icon="mdi-account-edit-outline"
            @click="emit('edit', activeUser)"
          >
            {{ t('userManagement.extraActions.editProfile') }}
          </v-btn>
          <v-btn
            v-if="canManage || canManagePermissions"
            size="small"
            variant="tonal"
            prepend-icon="mdi-shield-account-outline"
            @click="emit('editPermissions', activeUser)"
          >
            {{ t('userManagement.extraActions.managePermissions') }}
          </v-btn>
          <v-btn
            v-if="canManage"
            size="small"
            variant="outlined"
            prepend-icon="mdi-lock-reset"
            @click="emit('resetPassword', activeUser)"
          >
            {{ t('userManagement.actions.resetPassword') }}
          </v-btn>
        </div>

        <!-- Account Overview -->
        <section>
          <h3 class="user-drawer__section-title">{{ t('userManagement.sections.accountOverview') }}</h3>
          <div class="user-drawer__facts">
            <div>
              <span>{{ t('common.fields.email') }}</span>
              <strong :title="activeUser.email || ''">{{ activeUser.email || t('userManagement.empty.notSet') }}</strong>
            </div>
            <div>
              <span>{{ t('messages.fields.phone') }}</span>
              <strong :title="activeUser.phone || ''">{{ activeUser.phone || t('userManagement.empty.notSet') }}</strong>
            </div>
            <div>
              <span>{{ t('userManagement.fields.maxLoginDevices') }}</span>
              <strong>{{ activeUser.maxLoginDevices ?? 3 }}</strong>
            </div>
            <div>
              <span>{{ t('common.fields.createdAt') }}</span>
              <strong>{{ displayBrowserDateTime(activeUser.createdAt, t('common.fields.unknown')) }}</strong>
            </div>
            <div>
              <span>{{ t('userManagement.fields.lastLogin') }}</span>
              <strong>{{ activeUser.lastLoginTime ? displayBrowserDateTime(activeUser.lastLoginTime) : t('userManagement.empty.neverLogin') }}</strong>
            </div>
            <div>
              <span>{{ t('userManagement.extraFields.lastLoginIp') }}</span>
              <strong class="font-mono">{{ activeUser.lastLoginIP || '—' }}</strong>
            </div>
          </div>
        </section>

        <!-- Security Overview -->
        <section>
          <h3 class="user-drawer__section-title">{{ t('userManagement.sections.securityOverview') }}</h3>
          <div class="user-drawer__security-box">
            <div class="d-flex align-center justify-space-between flex-wrap ga-2">
              <div class="d-flex align-center ga-2">
                <v-icon
                  :icon="activeUser.enable2FA ? 'mdi-shield-check-outline' : 'mdi-shield-alert-outline'"
                  :color="activeUser.enable2FA ? 'success' : 'medium-emphasis'"
                  size="20"
                />
                <div>
                  <div class="text-body-2 font-weight-medium">{{ t('userManagement.extraFields.twoFactor') }}</div>
                  <div class="text-caption text-medium-emphasis">
                    {{ activeUser.enable2FA
                      ? (activeUser.twoFactorMethodNames?.join(', ') || t('twoFactor.status.bound'))
                      : t('twoFactor.status.notBound') }}
                  </div>
                </div>
              </div>
              <v-btn
                v-if="activeUser.enable2FA && canSecurityManage"
                size="small"
                variant="tonal"
                color="warning"
                prepend-icon="mdi-shield-off-outline"
                @click="emit('reset2FA', activeUser)"
              >
                {{ t('userManagement.actions.reset2FA') }}
              </v-btn>
            </div>
          </div>
        </section>

        <!-- Roles & Direct Overrides -->
        <section>
          <div class="d-flex align-center justify-space-between mb-2">
            <h3 class="user-drawer__section-title mb-0">{{ t('userManagement.sections.rolesAndOverrides') }}</h3>
            <v-chip v-if="permDetail" size="x-small" color="primary" variant="tonal">
              {{ t('permissionManagement.detail.effectiveCount', { count: effectiveCount }) }}
            </v-chip>
          </div>

          <div v-if="permDetail && permDetail.groups.length > 0" class="d-flex flex-column ga-2 mb-3">
            <div
              v-for="(item, idx) in permDetail.groups"
              :key="`${item.groupId}-${idx}`"
              class="user-drawer__role-row"
            >
              <div class="d-flex align-center ga-2 min-w-0">
                <v-chip :color="item.badgeColor || 'primary'" size="small" variant="tonal">
                  {{ resolveGroupName(item.groupName, item.groupNameKey, item.groupId) }}
                </v-chip>
                <v-chip
                  v-for="(val, key) in item.contexts"
                  :key="key"
                  size="x-small"
                  color="secondary"
                  variant="tonal"
                  :title="`${key}=${val}`"
                >
                  {{ formatContextBadge(String(key), String(val), t) }}
                </v-chip>
              </div>
              <div class="text-caption text-medium-emphasis text-no-wrap">
                <template v-if="item.expiresAt">
                  {{ displayBrowserDateTime(item.expiresAt, item.expiresAt) }}
                  <v-chip v-if="isNodeExpired(item.expiresAt)" size="x-small" color="warning" variant="tonal" class="ml-1">
                    {{ t('permissionManagement.mode.expiredRuleIgnored') }}
                  </v-chip>
                </template>
                <span v-else>{{ t('permissionManagement.permanent') }}</span>
              </div>
            </div>
          </div>
          <div v-else-if="uniqueFallbackGroups.length" class="d-flex flex-wrap ga-1 mb-3">
            <v-chip
              v-for="group in uniqueFallbackGroups"
              :key="group.id"
              :color="group.badgeColor || 'primary'"
              size="small"
              variant="tonal"
            >
              {{ resolveGroupName(group.name, group.nameKey, group.id) }}
            </v-chip>
          </div>
          <p v-else class="text-caption text-medium-emphasis mb-3">
            {{ t('userManagement.empty.noPermission') }}
          </p>

          <div v-if="permDetail && permDetail.nodes.length > 0" class="d-flex flex-column ga-1">
            <div class="text-caption text-medium-emphasis mb-1">
              {{ t('permissionManagement.tabs.userOverrides') }} ({{ permDetail.nodes.length }})
            </div>
            <div
              v-for="(rule, idx) in permDetail.nodes.slice(0, 8)"
              :key="`${rule.node}-${idx}`"
              class="user-drawer__rule-row"
            >
              <div class="d-flex flex-wrap align-center ga-1 min-w-0">
                <code class="text-caption">{{ rule.node }}</code>
                <v-chip
                  v-for="(val, key) in rule.contexts"
                  :key="key"
                  size="x-small"
                  color="secondary"
                  variant="tonal"
                  :title="`${key}=${val}`"
                >
                  {{ formatContextBadge(String(key), String(val), t) }}
                </v-chip>
                <v-chip
                  v-if="rule.expiresAt"
                  size="x-small"
                  :color="isNodeExpired(rule.expiresAt) ? 'warning' : undefined"
                  variant="tonal"
                >
                  {{ isNodeExpired(rule.expiresAt) ? t('permissionManagement.mode.expiredRuleIgnored') : displayBrowserDateTime(rule.expiresAt, rule.expiresAt) }}
                </v-chip>
              </div>
              <v-chip size="x-small" :color="rule.value ? 'success' : 'error'" variant="tonal" class="flex-shrink-0">
                {{ rule.value ? t('permissionManagement.triState.allow') : t('permissionManagement.triState.deny') }}
              </v-chip>
            </div>
            <div
              v-if="permDetail.nodes.length > 8"
              class="text-caption text-medium-emphasis mt-1"
            >
              {{ t('permissionManagement.detail.overridesMore', { shown: 8, total: permDetail.nodes.length }) }}
            </div>
          </div>
          <div v-else class="text-caption text-medium-emphasis">
            {{ t('userManagement.extraEmpty.noOverrides') }}
          </div>
        </section>

        <!-- Danger Zone -->
        <section v-if="canManage" class="user-drawer__danger mt-auto">
          <h3 class="user-drawer__section-title text-error">{{ t('userManagement.sections.dangerZone') }}</h3>
          <v-alert v-if="protectedReason" type="info" variant="tonal" density="compact" class="mb-2">
            {{ protectedReason }}
          </v-alert>
          <div class="d-flex flex-wrap ga-2">
            <v-btn
              size="small"
              variant="tonal"
              :color="activeUser.disable ? 'success' : 'warning'"
              :prepend-icon="activeUser.disable ? 'mdi-account-check-outline' : 'mdi-account-cancel-outline'"
              :disabled="isBuiltin || isSelf"
              @click="emit('toggleStatus', activeUser)"
            >
              {{ activeUser.disable ? t('userManagement.extraActions.enableUser') : t('userManagement.extraActions.disableUser') }}
            </v-btn>
            <v-btn
              size="small"
              variant="tonal"
              color="error"
              prepend-icon="mdi-delete-outline"
              :disabled="isBuiltin || isSelf"
              @click="emit('delete', activeUser)"
            >
              {{ t('userManagement.extraActions.deleteUser') }}
            </v-btn>
          </div>
        </section>
      </div>
    </div>
  </v-navigation-drawer>
</template>

<style scoped>
.user-detail-drawer {
  max-width: calc(100vw - 16px);
}

.user-drawer__section-title {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 700;
  color: var(--sm-muted);
  letter-spacing: 0.02em;
}

.user-drawer__facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.user-drawer__facts > div {
  display: grid;
  min-width: 0;
  gap: 4px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.48);
}

.user-drawer__facts span {
  font-size: 11px;
  color: var(--sm-muted);
}

.user-drawer__facts strong {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.user-drawer__security-box {
  padding: 12px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
}

.user-drawer__role-row,
.user-drawer__rule-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.36);
}

.user-drawer__danger {
  padding-top: 14px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
}

.font-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

@media (max-width: 520px) {
  .user-drawer__facts {
    grid-template-columns: 1fr;
  }
}
</style>
