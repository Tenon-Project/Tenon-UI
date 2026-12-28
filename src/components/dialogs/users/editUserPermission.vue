<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { usePermissionEditorMode } from '@/composables/usePermissionEditorMode'
import { usePermissionContextLookup } from '@/composables/usePermissionContextLookup'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { buildNodeDelta, contextKey, isNodeDeltaEmpty, isNodeExpired, nodeRuleKey } from '@/shared/auth/permissionEditor'
import UserAvatar from '@/components/users/UserAvatar.vue'
import PermissionContextPicker from '@/components/permission/PermissionContextPicker.vue'
import ExpiryPresetInput from '@/components/permission/ExpiryPresetInput.vue'
import type {
  EffectivePermissionEntry,
  PermissionCatalogItem,
  PermissionContexts,
  PermissionGroupSummary,
  PermissionNodeItem,
  UserBundleUpdatePayload,
  UserGroupMembershipItem,
} from '@/types/permission'

const props = withDefaults(defineProps<{
  uid: number
  flag: boolean
  canManageOverrides?: boolean
}>(), {
  canManageOverrides: true,
})

const emit = defineEmits<{
  close: []
}>()

const { locale, t, te } = useI18n()
const { mode: editorMode, setMode: setEditorMode } = usePermissionEditorMode()
const { warmContextLabels, formatContextBadge } = usePermissionContextLookup()
const isSimpleMode = computed(() => editorMode.value === 'simple')

const tab = ref<'groups' | 'nodes'>('groups')
const loading = ref(false)
const saving = ref(false)
const loadedRevision = ref<number | null>(null)
const loadedUserId = ref<number | null>(null)
const loadedUserName = ref('')
const loadedRealName = ref('')
const loadedIsSuperuser = ref(false)
const effectivePermissions = ref<Record<string, EffectivePermissionEntry>>({})
const showEffectivePreview = ref(false)
const loadSucceeded = ref(false)
const loadError = ref(false)
let loadSeq = 0

const canSubmit = computed(() => !loading.value && !loadError.value && loadSucceeded.value && loadedUserId.value === props.uid)

const allGroups = ref<PermissionGroupSummary[]>([])
const catalog = ref<PermissionCatalogItem[]>([])

/** 完整成员关系（含作用域与临时授权） */
const memberships = ref<UserGroupMembershipItem[]>([])
const initialMemberships = ref<UserGroupMembershipItem[]>([])

const userNodes = ref<PermissionNodeItem[]>([])
const initialUserNodes = ref<PermissionNodeItem[]>([])

const newNodeExpr = ref<string | { code: string; label: string }>('')
const newNodeValue = ref(true)
const newNodeCtxKey = ref('')
const newNodeCtxVal = ref('')
const newNodeExpiry = ref('')

const newMemberGroupId = ref<number | null>(null)
const newMemberCtxKey = ref('')
const newMemberCtxVal = ref('')
const newMemberExpiry = ref('')

function resolveGroupTitle(group: Pick<PermissionGroupSummary, 'name' | 'nameKey'>): string {
  if (group.nameKey && te(group.nameKey)) return t(group.nameKey)
  return group.name
}

function resolveCatalogLabel(item: PermissionCatalogItem): string {
  const loc = String(locale.value)
  if (item.source === 'plugin' && item.labelI18n) {
    return item.labelI18n[loc] || item.labelI18n['zh-CN'] || item.labelI18n.en || Object.values(item.labelI18n)[0] || item.code
  }
  if (item.labelKey && te(item.labelKey)) return t(item.labelKey)
  return item.labelKey || item.code
}

const catalogComboboxItems = computed(() => catalog.value.map((item) => ({
  code: item.code,
  label: `${resolveCatalogLabel(item)} (${item.code})`,
})))

const effectiveAllowedEntries = computed(() =>
  Object.entries(effectivePermissions.value)
    .filter(([, entry]) => entry.allowed)
    .map(([code, entry]) => ({ code, ...entry })),
)

/** 判断是否为"全局永久"成员关系：仅这类条目由简易模式直接增删。 */
function isGlobalPermanent(membership: UserGroupMembershipItem): boolean {
  return Object.keys(membership.contexts || {}).length === 0 && !membership.expiresAt
}

/** 判断是否为"全局临时"成员关系（空上下文但带有过期时间）。 */
function isGlobalTempMembership(membership: UserGroupMembershipItem): boolean {
  return Object.keys(membership.contexts || {}).length === 0 && Boolean(membership.expiresAt)
}

const scopedMembershipCount = computed(() => memberships.value.filter((m) => !isGlobalPermanent(m)).length)
const globalTempMembershipCount = computed(() => memberships.value.filter(isGlobalTempMembership).length)

const simpleSelectedGroupIds = computed<number[]>({
  get: () => Array.from(new Set(memberships.value.filter(isGlobalPermanent).map((m) => m.groupId))),
  set: (ids: number[]) => {
    const wanted = new Set(ids)
    const kept = memberships.value.filter((m) => {
      if (isGlobalPermanent(m)) return wanted.has(m.groupId)
      if (isGlobalTempMembership(m) && wanted.has(m.groupId)) return false
      return true
    })
    const present = new Set(kept.filter(isGlobalPermanent).map((m) => m.groupId))
    const added: UserGroupMembershipItem[] = []
    for (const id of wanted) {
      if (present.has(id)) continue
      const group = allGroups.value.find((g) => g.id === id)
      added.push({
        groupId: id,
        groupKey: group?.key,
        groupName: group?.name,
        contexts: {},
        expiresAt: null,
      })
    }
    memberships.value = [...kept, ...added]
  },
})

function addMembership(): void {
  const groupId = newMemberGroupId.value
  if (!groupId) return
  if (newMemberCtxKey.value && !newMemberCtxVal.value.trim()) {
    message.showWarning(null, t('permissionManagement.validation.contextValueRequired'))
    return
  }
  const contexts: PermissionContexts = {}
  if (newMemberCtxKey.value && newMemberCtxVal.value.trim()) {
    contexts[newMemberCtxKey.value] = newMemberCtxVal.value.trim()
  }
  const targetIdentity = `${groupId}\u0000${contextKey(contexts)}`
  const existingIdx = memberships.value.findIndex(
    (m) => `${m.groupId}\u0000${contextKey(m.contexts)}` === targetIdentity,
  )
  const group = allGroups.value.find((g) => g.id === groupId)
  const entry: UserGroupMembershipItem = {
    groupId,
    groupKey: group?.key,
    groupName: group?.name,
    contexts,
    expiresAt: newMemberExpiry.value ? new Date(newMemberExpiry.value).toISOString() : null,
  }
  if (existingIdx >= 0) {
    memberships.value[existingIdx] = entry
    message.showInfo(
      null,
      t('permissionManagement.messages.duplicateMembershipReplaced', { group: membershipGroupName(entry) }),
    )
  } else {
    memberships.value.push(entry)
  }
  newMemberGroupId.value = null
  newMemberCtxKey.value = ''
  newMemberCtxVal.value = ''
  newMemberExpiry.value = ''
}

function removeMembership(index: number): void {
  memberships.value.splice(index, 1)
}

function membershipGroupName(membership: UserGroupMembershipItem): string {
  const group = allGroups.value.find((g) => g.id === membership.groupId)
  if (group) return resolveGroupTitle(group)
  if (membership.groupNameKey && te(membership.groupNameKey)) return t(membership.groupNameKey)
  return membership.groupName || `#${membership.groupId}`
}

function membershipContextLabel(membership: UserGroupMembershipItem): string {
  const entries = Object.entries(membership.contexts || {})
  if (entries.length === 0) return ''
  return entries.map(([k, v]) => `${k}=${v}`).join(', ')
}

function resetDialogState(): void {
  saving.value = false
  loadedRevision.value = null
  loadedUserId.value = null
  loadedUserName.value = ''
  loadedRealName.value = ''
  loadedIsSuperuser.value = false
  effectivePermissions.value = {}
  showEffectivePreview.value = false
  loadSucceeded.value = false
  loadError.value = false
  memberships.value = []
  initialMemberships.value = []
  userNodes.value = []
  initialUserNodes.value = []
  newNodeExpr.value = ''
  newNodeValue.value = true
  newNodeCtxKey.value = ''
  newNodeCtxVal.value = ''
  newNodeExpiry.value = ''
  newMemberGroupId.value = null
  newMemberCtxKey.value = ''
  newMemberCtxVal.value = ''
  newMemberExpiry.value = ''
}

async function ensureCatalogLoaded(): Promise<void> {
  if (catalog.value.length > 0 || typeof permissionApi.getCatalog !== 'function') return
  try {
    catalog.value = await permissionApi.getCatalog()
  } catch {
    // non-blocking catalog autocomplete
  }
}

async function loadData(): Promise<void> {
  const seq = ++loadSeq
  const targetUid = props.uid
  resetDialogState()
  if (!targetUid) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    const [groupList, detail] = await Promise.all([
      permissionApi.listGroups('', 1, 100),
      permissionApi.getUserPermissions(targetUid),
    ])
    if (seq !== loadSeq || !props.flag || props.uid !== targetUid || detail.userId !== targetUid) {
      return
    }
    allGroups.value = groupList.list
    loadedRevision.value = typeof detail.revision === 'number' ? detail.revision : null
    loadedUserId.value = detail.userId
    loadedUserName.value = detail.userName || ''
    loadedRealName.value = detail.realName || ''
    loadedIsSuperuser.value = Boolean(detail.isSuperuser)
    effectivePermissions.value = detail.effectivePermissions || {}
    loadSucceeded.value = true
    memberships.value = (detail.groups || []).map((m) => ({ ...m, contexts: { ...(m.contexts || {}) } }))
    initialMemberships.value = (detail.groups || []).map((m) => ({ ...m, contexts: { ...(m.contexts || {}) } }))
    userNodes.value = (detail.nodes || []).map((n) => ({ ...n }))
    initialUserNodes.value = (detail.nodes || []).map((n) => ({ ...n }))
    warmContextLabels([
      ...memberships.value.map((m) => m.contexts),
      ...userNodes.value.map((n) => n.contexts),
    ])
  } catch (err) {
    if (seq === loadSeq) {
      resetDialogState()
      loadError.value = true
      showRequestError(message, null, err, t('common.feedback.operationFailed'))
    }
  } finally {
    if (seq === loadSeq) {
      loading.value = false
    }
  }
}

function addOverrideNode(): void {
  const raw = newNodeExpr.value
  const expr = (typeof raw === 'string' ? raw : raw?.code || '').trim()
  if (!expr) return
  if (newNodeCtxKey.value && !newNodeCtxVal.value.trim()) {
    message.showWarning(null, t('permissionManagement.validation.contextValueRequired'))
    return
  }
  const contexts: PermissionContexts = {}
  if (newNodeCtxKey.value && newNodeCtxVal.value.trim()) {
    contexts[newNodeCtxKey.value] = newNodeCtxVal.value.trim()
  }
  const targetRuleKey = nodeRuleKey(expr, contexts)
  const existingIdx = userNodes.value.findIndex((n) => nodeRuleKey(n.node, n.contexts) === targetRuleKey)
  const entry: PermissionNodeItem = {
    node: expr,
    value: newNodeValue.value,
    contexts,
    expiresAt: newNodeExpiry.value ? new Date(newNodeExpiry.value).toISOString() : null,
    remark: '',
  }
  if (existingIdx >= 0) {
    userNodes.value[existingIdx] = entry
    message.showInfo(null, t('permissionManagement.messages.duplicateNodeReplaced', { node: expr }))
  } else {
    userNodes.value.push(entry)
  }
  newNodeExpr.value = ''
  newNodeValue.value = true
  newNodeCtxKey.value = ''
  newNodeCtxVal.value = ''
  newNodeExpiry.value = ''
}

function removeNode(index: number): void {
  userNodes.value.splice(index, 1)
}

function membershipPayload(source: UserGroupMembershipItem[]): Array<Pick<UserGroupMembershipItem, 'groupId' | 'contexts' | 'expiresAt'>> {
  return source.map((m) => ({
    groupId: m.groupId,
    contexts: m.contexts || {},
    expiresAt: m.expiresAt || null,
  }))
}

function membershipPayloadKey(entry: Pick<UserGroupMembershipItem, 'groupId' | 'contexts' | 'expiresAt'>): string {
  const ctx = Object.entries(entry.contexts || {}).sort(([a], [b]) => a.localeCompare(b))
  return `${entry.groupId}|${JSON.stringify(ctx)}|${entry.expiresAt || ''}`
}

function membershipsChanged(): boolean {
  const before = new Set(membershipPayload(initialMemberships.value).map(membershipPayloadKey))
  const after = membershipPayload(memberships.value)
  if (before.size !== after.length) return true
  return after.some((entry) => !before.has(membershipPayloadKey(entry)))
}

async function submit(): Promise<void> {
  if (saving.value || !canSubmit.value || !props.uid || loadedUserId.value !== props.uid) return
  const sessionSeq = loadSeq
  const savingUid = props.uid
  const isStaleSession = (): boolean =>
    sessionSeq !== loadSeq || !props.flag || props.uid !== savingUid

  saving.value = true
  try {
    const initialMembershipSet = new Set(membershipPayload(initialMemberships.value).map(membershipPayloadKey))
    const newExpiredMembership = memberships.value.find(
      (m) => isNodeExpired(m.expiresAt) && !initialMembershipSet.has(membershipPayloadKey({
        groupId: m.groupId,
        contexts: m.contexts || {},
        expiresAt: m.expiresAt || null,
      })),
    )
    if (newExpiredMembership) {
      message.showWarning(
        null,
        t('permissionManagement.validation.expiredNodeReadOnly', { node: membershipGroupName(newExpiredMembership) }),
      )
      return
    }

    const delta = buildNodeDelta(initialUserNodes.value, userNodes.value)
    if (delta.blocked.length > 0) {
      message.showWarning(
        null,
        t('permissionManagement.validation.expiredNodeReadOnly', { node: delta.blocked[0].node }),
      )
      return
    }

    const bundlePayload: UserBundleUpdatePayload = {}
    if (membershipsChanged()) {
      bundlePayload.groups = membershipPayload(memberships.value)
    }
    if (!isNodeDeltaEmpty(delta)) {
      bundlePayload.nodes = userNodes.value.map((n) => ({
        node: n.node,
        value: n.value,
        contexts: n.contexts || {},
        expiresAt: n.expiresAt || null,
        remark: n.remark || '',
      }))
    }

    if (bundlePayload.groups !== undefined || bundlePayload.nodes !== undefined) {
      if (loadedRevision.value !== null) {
        bundlePayload.expectedRevision = loadedRevision.value
      }
      await permissionApi.updateUserBundle(savingUid, bundlePayload)
      if (isStaleSession()) return
    }

    if (isStaleSession()) return
    message.showSuccess(null, t('common.feedback.operationSuccess'))
    emit('close')
  } catch (err) {
    if (isStaleSession()) return
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
    if ((err as { response?: { status?: number } })?.response?.status === 409) {
      message.showWarning(null, t('permissionManagement.messages.conflictReloading'))
      void loadData()
    }
  } finally {
    if (sessionSeq === loadSeq) {
      saving.value = false
    }
  }
}

watch(isSimpleMode, (simple) => {
  if (simple) {
    tab.value = 'groups'
  } else {
    void ensureCatalogLoaded()
  }
})

watch(tab, (nextTab) => {
  if (nextTab === 'nodes') {
    void ensureCatalogLoaded()
  }
})

watch(
  () => [props.flag, props.uid],
  ([open]) => {
    if (open) {
      tab.value = 'groups'
      void loadData()
      if (!isSimpleMode.value) void ensureCatalogLoaded()
    } else {
      loadSeq += 1
      resetDialogState()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  loadSeq += 1
})
</script>

<template>
  <v-dialog :model-value="flag" max-width="760" scrollable persistent>
    <v-card :loading="loading">
      <v-card-title class="d-flex flex-wrap align-center justify-space-between ga-2">
        <div class="d-flex align-center ga-2">
          <v-icon icon="mdi-shield-account-outline" color="primary" size="20" />
          <span>{{ t('userManagement.actions.changePermission') }}</span>
        </div>
        <div class="d-flex align-center ga-2">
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
            icon="mdi-close"
            variant="text"
            size="small"
            :aria-label="t('common.actions.close')"
            @click="emit('close')"
          />
        </div>
      </v-card-title>

      <v-tabs v-if="!isSimpleMode" v-model="tab" density="compact" color="primary" class="px-4">
        <v-tab value="groups">{{ t('permissionManagement.tabs.userGroups') }}</v-tab>
        <v-tab value="nodes">
          {{ t('permissionManagement.tabs.userOverrides') }}
          <v-chip size="x-small" class="ml-1" variant="tonal">{{ userNodes.length }}</v-chip>
        </v-tab>
      </v-tabs>
      <v-divider />

      <v-card-text v-if="!loading" style="max-height: 64vh; overflow-y: auto">
        <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-3">
          <div class="d-flex align-center justify-space-between ga-2">
            <span>{{ t('common.feedback.operationFailed') }}</span>
            <v-btn size="x-small" variant="outlined" color="error" @click="loadData">
              {{ t('permissionManagement.actions.retry') }}
            </v-btn>
          </div>
        </v-alert>

        <div v-if="loadedUserName && !loadError" class="user-perm-banner mb-3">
          <UserAvatar :name="loadedUserName" :real-name="loadedRealName" :size="36" />
          <div class="min-w-0">
            <div class="d-flex align-center ga-2">
              <span class="font-weight-bold text-body-2">{{ loadedUserName }}</span>
              <v-chip v-if="loadedIsSuperuser" size="x-small" color="warning" variant="tonal">
                {{ t('userManagement.badges.superuser') }}
              </v-chip>
            </div>
            <div v-if="loadedRealName" class="text-caption text-medium-emphasis">{{ loadedRealName }}</div>
          </div>
        </div>

        <template v-if="isSimpleMode">
          <v-autocomplete
            v-model="simpleSelectedGroupIds"
            :items="allGroups"
            :item-title="resolveGroupTitle"
            item-value="id"
            :label="t('permissionManagement.tabs.userGroups')"
            multiple
            chips
            closable-chips
            density="comfortable"
            variant="outlined"
            class="mt-1"
          >
            <template #chip="{ props: chipProps, item }">
              <v-chip v-bind="chipProps" :color="item.raw?.badgeColor || 'primary'" variant="tonal" size="small">
                {{ resolveGroupTitle(item.raw) }}
              </v-chip>
            </template>
            <template #item="{ props: itemProps, item }">
              <v-list-item
                v-bind="itemProps"
                :title="resolveGroupTitle(item.raw)"
                :subtitle="item.raw?.description || item.raw?.key"
              >
                <template #prepend>
                  <v-icon icon="mdi-circle-medium" :color="item.raw?.badgeColor || 'primary'" size="20" class="mr-1" />
                </template>
                <template v-if="item.raw?.builtin" #append>
                  <v-chip size="x-small" variant="tonal">{{ t('permissionManagement.builtin') }}</v-chip>
                </template>
              </v-list-item>
            </template>
          </v-autocomplete>

          <v-alert
            v-if="scopedMembershipCount > 0"
            type="info"
            variant="tonal"
            density="compact"
            class="mt-2"
          >
            <div class="d-flex flex-wrap align-center justify-space-between ga-2">
              <span class="text-body-2">
                {{ t('permissionManagement.mode.userScopedPreservedNotice', { count: scopedMembershipCount }) }}
              </span>
              <v-btn size="x-small" variant="outlined" color="primary" @click="setEditorMode('pro')">
                {{ t('permissionManagement.mode.switchToPro') }}
              </v-btn>
            </div>
          </v-alert>
          <v-alert
            v-if="globalTempMembershipCount > 0"
            type="warning"
            variant="tonal"
            density="compact"
            class="mt-2"
          >
            <div class="d-flex flex-wrap align-center justify-space-between ga-2">
              <span class="text-body-2">
                {{ t('permissionManagement.mode.userGlobalTempNotice', { count: globalTempMembershipCount }) }}
              </span>
              <v-btn size="x-small" variant="outlined" color="warning" @click="setEditorMode('pro')">
                {{ t('permissionManagement.mode.switchToPro') }}
              </v-btn>
            </div>
          </v-alert>
          <v-alert
            v-if="userNodes.length > 0"
            type="info"
            variant="tonal"
            density="compact"
            class="mt-2"
          >
            <div class="d-flex flex-wrap align-center justify-space-between ga-2">
              <span class="text-body-2">
                {{ t('permissionManagement.mode.userOverridesPreservedNotice', { count: userNodes.length }) }}
              </span>
              <v-btn size="x-small" variant="outlined" color="primary" @click="setEditorMode('pro')">
                {{ t('permissionManagement.mode.switchToPro') }}
              </v-btn>
            </div>
          </v-alert>

          <div v-if="effectiveAllowedEntries.length > 0" class="mt-3">
            <v-btn
              type="button"
              size="small"
              variant="text"
              :prepend-icon="showEffectivePreview ? 'mdi-chevron-up' : 'mdi-chevron-down'"
              @click="showEffectivePreview = !showEffectivePreview"
            >
              {{ showEffectivePreview
                ? t('permissionManagement.detail.hideEffectivePreview')
                : t('permissionManagement.detail.showEffectivePreview', { count: effectiveAllowedEntries.length }) }}
            </v-btn>
            <div v-if="showEffectivePreview" class="effective-preview-box mt-2">
              <v-chip
                v-for="entry in effectiveAllowedEntries"
                :key="entry.code"
                size="x-small"
                variant="tonal"
                color="primary"
                :title="entry.matchedNode || entry.code"
              >
                {{ entry.code }}
              </v-chip>
            </div>
          </div>
        </template>

        <v-window v-else v-model="tab">
          <v-window-item value="groups">
            <div class="text-caption text-medium-emphasis mt-1 mb-2">
              {{ t('permissionManagement.mode.proMembershipHint') }}
            </div>
            <div class="pro-composer mb-3">
              <v-row dense align="center">
                <v-col cols="12" sm="4">
                  <v-autocomplete
                    v-model="newMemberGroupId"
                    :items="allGroups"
                    :item-title="resolveGroupTitle"
                    item-value="id"
                    :label="t('permissionManagement.fields.groupName')"
                    density="compact"
                    variant="outlined"
                    hide-details
                    clearable
                  />
                </v-col>
                <v-col cols="6" sm="3">
                  <v-select
                    v-model="newMemberCtxKey"
                    :items="[
                      { title: t('permissionManagement.contexts.global'), value: '' },
                      { title: t('permissionManagement.contexts.nodeGroup'), value: 'node_group' },
                      { title: t('permissionManagement.contexts.node'), value: 'node' },
                    ]"
                    density="compact"
                    variant="outlined"
                    hide-details
                  />
                </v-col>
                <v-col cols="6" sm="3">
                  <PermissionContextPicker
                    v-model="newMemberCtxVal"
                    :context-key="newMemberCtxKey"
                    density="compact"
                  />
                </v-col>
                <v-col cols="12" sm="2">
                  <v-btn color="primary" variant="flat" block :disabled="!newMemberGroupId" @click="addMembership">
                    {{ t('permissionManagement.actions.addMembership') }}
                  </v-btn>
                </v-col>
                <v-col cols="12">
                  <ExpiryPresetInput v-model="newMemberExpiry" density="compact" />
                </v-col>
              </v-row>
            </div>

            <v-table density="compact">
              <thead>
                <tr>
                  <th scope="col">{{ t('permissionManagement.fields.groupName') }}</th>
                  <th scope="col">{{ t('permissionManagement.fields.contexts') }}</th>
                  <th scope="col">{{ t('permissionManagement.detail.expiresAtColumn') }}</th>
                  <th scope="col" class="text-right">{{ t('common.fields.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(item, idx) in memberships" :key="`${item.groupId}-${idx}`">
                  <td class="font-weight-medium">{{ membershipGroupName(item) }}</td>
                  <td>
                    <v-chip
                      v-for="(v, k) in item.contexts"
                      :key="k"
                      size="x-small"
                      color="secondary"
                      variant="tonal"
                      class="mr-1"
                      :title="`${k}=${v}`"
                    >
                      {{ formatContextBadge(String(k), String(v), t) }}
                    </v-chip>
                    <span v-if="!membershipContextLabel(item)" class="text-caption text-medium-emphasis">
                      {{ t('permissionManagement.contexts.global') }}
                    </span>
                  </td>
                  <td class="text-caption">
                    <span>{{ item.expiresAt ? displayBrowserDateTime(item.expiresAt, item.expiresAt) : t('permissionManagement.permanent') }}</span>
                    <v-chip
                      v-if="isNodeExpired(item.expiresAt)"
                      size="x-small"
                      color="warning"
                      variant="tonal"
                      class="ml-1"
                    >
                      {{ t('permissionManagement.mode.expiredRuleIgnored') }}
                    </v-chip>
                  </td>
                  <td class="text-right">
                    <v-btn
                      icon="mdi-delete-outline"
                      size="x-small"
                      variant="text"
                      color="error"
                      :aria-label="t('common.actions.delete')"
                      @click="removeMembership(idx)"
                    />
                  </td>
                </tr>
                <tr v-if="memberships.length === 0">
                  <td colspan="4" class="text-center text-medium-emphasis py-4">
                    {{ t('permissionManagement.empty.noMemberships') }}
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-window-item>

          <v-window-item value="nodes">
            <v-alert
              v-if="!canManageOverrides"
              type="info"
              variant="tonal"
              density="compact"
              class="my-2"
            >
              {{ t('permissionManagement.detail.overridesReadOnlyHint') }}
            </v-alert>
            <div v-else class="pro-composer my-2">
              <v-row dense align="center">
                <v-col cols="12" sm="4">
                  <v-combobox
                    v-model="newNodeExpr"
                    :items="catalogComboboxItems"
                    item-title="label"
                    item-value="code"
                    :label="t('permissionManagement.fields.nodeExpression')"
                    placeholder="node.file.* / node.power.reboot"
                    density="compact"
                    variant="outlined"
                    hide-details
                  />
                </v-col>
                <v-col cols="6" sm="2">
                  <v-select
                    v-model="newNodeValue"
                    :items="[
                      { title: t('permissionManagement.triState.allow'), value: true },
                      { title: t('permissionManagement.triState.deny'), value: false },
                    ]"
                    density="compact"
                    variant="outlined"
                    hide-details
                  />
                </v-col>
                <v-col cols="6" sm="2">
                  <v-select
                    v-model="newNodeCtxKey"
                    :items="[
                      { title: t('permissionManagement.contexts.global'), value: '' },
                      { title: t('permissionManagement.contexts.nodeGroup'), value: 'node_group' },
                      { title: t('permissionManagement.contexts.node'), value: 'node' },
                    ]"
                    density="compact"
                    variant="outlined"
                    hide-details
                  />
                </v-col>
                <v-col cols="8" sm="2">
                  <PermissionContextPicker
                    v-model="newNodeCtxVal"
                    :context-key="newNodeCtxKey"
                    density="compact"
                  />
                </v-col>
                <v-col cols="4" sm="2">
                  <v-btn color="primary" variant="flat" block @click="addOverrideNode">
                    {{ t('permissionManagement.actions.addNode') }}
                  </v-btn>
                </v-col>
                <v-col cols="12">
                  <ExpiryPresetInput v-model="newNodeExpiry" density="compact" />
                </v-col>
              </v-row>
            </div>

            <v-table density="compact">
              <thead>
                <tr>
                  <th scope="col">{{ t('permissionManagement.fields.nodeExpression') }}</th>
                  <th scope="col">{{ t('permissionManagement.fields.effect') }}</th>
                  <th scope="col">{{ t('permissionManagement.fields.contexts') }}</th>
                  <th scope="col">{{ t('permissionManagement.detail.expiresAtColumn') }}</th>
                  <th v-if="canManageOverrides" scope="col" class="text-right">{{ t('common.fields.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(item, idx) in userNodes" :key="`${item.node}-${idx}`">
                  <td><code>{{ item.node }}</code></td>
                  <td>
                    <v-chip size="x-small" :color="item.value ? 'success' : 'error'" variant="tonal">
                      {{ item.value ? t('permissionManagement.triState.allow') : t('permissionManagement.triState.deny') }}
                    </v-chip>
                  </td>
                  <td>
                    <v-chip
                      v-for="(v, k) in item.contexts"
                      :key="k"
                      size="x-small"
                      color="secondary"
                      variant="tonal"
                      class="mr-1"
                      :title="`${k}=${v}`"
                    >
                      {{ formatContextBadge(String(k), String(v), t) }}
                    </v-chip>
                    <span v-if="!Object.keys(item.contexts || {}).length" class="text-caption text-medium-emphasis">
                      {{ t('permissionManagement.contexts.global') }}
                    </span>
                  </td>
                  <td class="text-caption">
                    <span>{{ item.expiresAt ? displayBrowserDateTime(item.expiresAt, item.expiresAt) : t('permissionManagement.permanent') }}</span>
                    <v-chip
                      v-if="isNodeExpired(item.expiresAt)"
                      size="x-small"
                      color="warning"
                      variant="tonal"
                      class="ml-1"
                    >
                      {{ t('permissionManagement.mode.expiredRuleIgnored') }}
                    </v-chip>
                  </td>
                  <td v-if="canManageOverrides" class="text-right">
                    <v-btn
                      icon="mdi-delete-outline"
                      size="x-small"
                      variant="text"
                      color="error"
                      :aria-label="t('common.actions.delete')"
                      @click="removeNode(idx)"
                    />
                  </td>
                </tr>
                <tr v-if="userNodes.length === 0">
                  <td :colspan="canManageOverrides ? 5 : 4" class="text-center text-medium-emphasis py-4">
                    {{ t('permissionManagement.empty.noNodes') }}
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-window-item>
        </v-window>
      </v-card-text>

      <v-divider />
      <v-card-actions>
        <v-spacer />
        <v-btn type="button" variant="text" @click="emit('close')">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn type="button" color="primary" variant="flat" :loading="saving" :disabled="!canSubmit" @click="submit">{{ t('common.actions.confirm') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
/* 关闭过渡期间禁用 scrim 点击拦截，防止残留遮罩阻塞页面交互。 */
:global(.v-overlay-container .v-overlay:not(.v-overlay--active) > .v-overlay__scrim) {
  pointer-events: none;
}

.user-perm-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.5);
}

.pro-composer {
  padding: 12px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
  background: rgba(var(--v-theme-surface-variant), 0.25);
}

.effective-preview-box {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px;
  max-height: 180px;
  overflow-y: auto;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
}
</style>
