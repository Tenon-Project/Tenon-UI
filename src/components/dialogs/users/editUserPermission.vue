<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { usePermissionEditorMode } from '@/composables/usePermissionEditorMode'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { buildNodeDelta, contextKey, isNodeDeltaEmpty, isNodeExpired, nodeRuleKey } from '@/shared/auth/permissionEditor'
import type {
  PermissionContexts,
  PermissionGroupSummary,
  PermissionNodeItem,
  UserBundleUpdatePayload,
  UserGroupMembershipItem,
} from '@/types/permission'

const props = defineProps<{
  uid: number
  flag: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()
const { mode: editorMode, setMode: setEditorMode } = usePermissionEditorMode()
const isSimpleMode = computed(() => editorMode.value === 'simple')

const tab = ref<'groups' | 'nodes'>('groups')
const loading = ref(false)
const saving = ref(false)
const loadedRevision = ref<number | null>(null)
const loadedUserId = ref<number | null>(null)
const loadSucceeded = ref(false)
const loadError = ref(false)
let loadSeq = 0
const canSubmit = computed(() => !loading.value && !loadError.value && loadSucceeded.value && loadedUserId.value === props.uid)

const allGroups = ref<PermissionGroupSummary[]>([])

/** 完整成员关系（含作用域与临时授权） */
const memberships = ref<UserGroupMembershipItem[]>([])
const initialMemberships = ref<UserGroupMembershipItem[]>([])

const userNodes = ref<PermissionNodeItem[]>([])
const initialUserNodes = ref<PermissionNodeItem[]>([])

const newNodeExpr = ref('')
const newNodeValue = ref(true)
const newNodeCtxKey = ref('')
const newNodeCtxVal = ref('')
const newNodeExpiry = ref('')

const newMemberGroupId = ref<number | null>(null)
const newMemberCtxKey = ref('')
const newMemberCtxVal = ref('')
const newMemberExpiry = ref('')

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

/**
 * 简易模式的组选择模型。
 *
 * 读取时只取全局永久成员关系；写入时仅增删全局永久条目，作用域/临时成员关系保持原样；
 * 若勾选了已存在全局临时成员的组，则原位替换为全局永久，避免产生同组空上下文重复项。
 */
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

/** 专业模式新增成员关系（相同组与上下文时覆盖更新，匹配后端唯一约束）。 */
function addMembership(): void {
  const groupId = newMemberGroupId.value
  if (!groupId) return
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
  return membership.groupName || group?.name || `#${membership.groupId}`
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
  loadSucceeded.value = false
  loadError.value = false
  memberships.value = []
  initialMemberships.value = []
  userNodes.value = []
  initialUserNodes.value = []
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
    loadSucceeded.value = true
    memberships.value = (detail.groups || []).map((m) => ({ ...m, contexts: { ...(m.contexts || {}) } }))
    initialMemberships.value = (detail.groups || []).map((m) => ({ ...m, contexts: { ...(m.contexts || {}) } }))
    userNodes.value = (detail.nodes || []).map((n) => ({ ...n }))
    initialUserNodes.value = (detail.nodes || []).map((n) => ({ ...n }))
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
  const expr = newNodeExpr.value.trim()
  if (!expr) return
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
  newNodeCtxVal.value = ''
  newNodeExpiry.value = ''
}

function removeNode(index: number): void {
  userNodes.value.splice(index, 1)
}

/** 成员关系载荷：完整保留未修改的历史过期条目（后端允许保留既有 expiresAt）。 */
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
  }
})

watch(
  () => [props.flag, props.uid],
  ([open]) => {
    if (open) {
      tab.value = 'groups'
      void loadData()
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
  <v-dialog :model-value="flag" width="min(720px, calc(100vw - 24px))" persistent>
    <v-card :loading="loading">
      <v-card-title class="d-flex flex-wrap align-center justify-space-between ga-2">
        <span>{{ t('userManagement.actions.changePermission') }}</span>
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
      </v-card-title>

      <v-tabs v-if="!isSimpleMode" v-model="tab" density="compact" color="primary" class="px-4">
        <v-tab value="groups">{{ t('permissionManagement.tabs.userGroups') }}</v-tab>
        <v-tab value="nodes">
          {{ t('permissionManagement.tabs.userOverrides') }}
          <v-chip size="x-small" class="ml-1" variant="tonal">{{ userNodes.length }}</v-chip>
        </v-tab>
      </v-tabs>
      <v-divider />

      <v-card-text v-if="!loading" style="max-height: 62vh; overflow-y: auto">
        <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-3">
          <div class="d-flex align-center justify-space-between ga-2">
            <span>{{ t('common.feedback.operationFailed') }}</span>
            <v-btn size="x-small" variant="outlined" color="error" @click="loadData">
              {{ t('permissionManagement.actions.retry') }}
            </v-btn>
          </div>
        </v-alert>
        <template v-if="isSimpleMode">
          <v-autocomplete
            v-model="simpleSelectedGroupIds"
            :items="allGroups"
            item-title="name"
            item-value="id"
            :label="t('permissionManagement.tabs.userGroups')"
            multiple
            chips
            closable-chips
            density="compact"
            variant="outlined"
            class="mt-2"
          />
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
        </template>

        <v-window v-else v-model="tab">
          <v-window-item value="groups">
            <div class="text-caption text-medium-emphasis mt-2 mb-2">
              {{ t('permissionManagement.mode.proMembershipHint') }}
            </div>
            <v-row dense align="center" class="mb-2">
              <v-col cols="12" sm="4">
                <v-autocomplete
                  v-model="newMemberGroupId"
                  :items="allGroups"
                  item-title="name"
                  item-value="id"
                  :label="t('permissionManagement.fields.groupName')"
                  density="compact"
                  variant="outlined"
                  hide-details
                  clearable
                />
              </v-col>
              <v-col cols="6" sm="2">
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
              <v-col cols="6" sm="2">
                <v-text-field
                  v-model="newMemberCtxVal"
                  :disabled="!newMemberCtxKey"
                  :label="t('permissionManagement.fields.contextValue')"
                  density="compact"
                  variant="outlined"
                  hide-details
                />
              </v-col>
              <v-col cols="8" sm="2">
                <v-text-field
                  v-model="newMemberExpiry"
                  type="datetime-local"
                  :label="t('permissionManagement.fields.expiresAt')"
                  density="compact"
                  variant="outlined"
                  hide-details
                />
              </v-col>
              <v-col cols="4" sm="2">
                <v-btn color="primary" block :disabled="!newMemberGroupId" @click="addMembership">
                  {{ t('permissionManagement.actions.addMembership') }}
                </v-btn>
              </v-col>
            </v-row>

            <v-table density="compact">
              <thead>
                <tr>
                  <th>{{ t('permissionManagement.fields.groupName') }}</th>
                  <th>{{ t('permissionManagement.fields.contexts') }}</th>
                  <th>{{ t('permissionManagement.fields.expiresAt') }}</th>
                  <th class="text-right">{{ t('common.fields.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(item, idx) in memberships" :key="`${item.groupId}-${idx}`">
                  <td>{{ membershipGroupName(item) }}</td>
                  <td>
                    <v-chip
                      v-for="(v, k) in item.contexts"
                      :key="k"
                      size="x-small"
                      variant="outlined"
                      class="mr-1"
                    >
                      {{ k }}={{ v }}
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
                    <v-btn icon="mdi-delete-outline" size="x-small" variant="text" color="error" @click="removeMembership(idx)" />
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
            <v-row dense align="center" class="my-2">
              <v-col cols="12" sm="4">
                <v-text-field
                  v-model="newNodeExpr"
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
                <v-text-field
                  v-model="newNodeCtxVal"
                  :disabled="!newNodeCtxKey"
                  :label="t('permissionManagement.fields.contextValue')"
                  density="compact"
                  variant="outlined"
                  hide-details
                />
              </v-col>
              <v-col cols="4" sm="2">
                <v-btn color="primary" block @click="addOverrideNode">{{ t('permissionManagement.actions.addNode') }}</v-btn>
              </v-col>
              <v-col cols="12">
                <v-text-field
                  v-model="newNodeExpiry"
                  type="datetime-local"
                  :label="t('permissionManagement.fields.expiresAt')"
                  density="compact"
                  variant="outlined"
                  hide-details
                />
              </v-col>
            </v-row>

            <v-table density="compact">
              <tbody>
                <tr v-for="(item, idx) in userNodes" :key="`${item.node}-${idx}`">
                  <td><code>{{ item.node }}</code></td>
                  <td>
                    <v-chip size="x-small" :color="item.value ? 'success' : 'error'" variant="tonal">
                      {{ item.value ? t('permissionManagement.triState.allow') : t('permissionManagement.triState.deny') }}
                    </v-chip>
                  </td>
                  <td class="text-caption">{{ item.expiresAt ? displayBrowserDateTime(item.expiresAt, item.expiresAt) : t('permissionManagement.permanent') }}</td>
                  <td class="text-right">
                    <v-btn icon="mdi-delete-outline" size="x-small" variant="text" color="error" @click="removeNode(idx)" />
                  </td>
                </tr>
                <tr v-if="userNodes.length === 0">
                  <td colspan="4" class="text-center text-medium-emphasis py-4">
                    {{ t('permissionManagement.empty.noNodes') }}
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-window-item>
        </v-window>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="emit('close')">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" :disabled="!canSubmit" @click="submit">{{ t('common.actions.confirm') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
/* 关闭过渡期间禁用 scrim 点击拦截，防止残留遮罩阻塞页面交互。 */
:global(.v-overlay-container .v-overlay:not(.v-overlay--active) > .v-overlay__scrim) {
  pointer-events: none;
}
</style>
