<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { usePermissionEditorMode } from '@/composables/usePermissionEditorMode'
import { usePermissionContextLookup } from '@/composables/usePermissionContextLookup'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import PermissionContextPicker from '@/components/permission/PermissionContextPicker.vue'
import ExpiryPresetInput from '@/components/permission/ExpiryPresetInput.vue'
import {
  applySimpleToggle,
  buildInheritedEffectivePermissions,
  buildNodeDelta,
  evaluateEditorItem,
  isEmptyContexts,
  isNodeDeltaEmpty,
  isNodeExpired,
  nodeRuleKey,
  planSimpleToggle,
  type EditorEvaluationContext,
  type EditorItemState,
} from '@/shared/auth/permissionEditor'
import type {
  GroupInheritanceLink,
  GroupUpdatePayload,
  LocalizedText,
  PermissionCatalogItem,
  PermissionGroupDetail,
  PermissionGroupSummary,
  PermissionNodeItem,
  PermissionPreset,
} from '@/types/permission'

const props = withDefaults(defineProps<{
  modelValue: boolean
  groupId: number | null
  cloneFromGroupId?: number | null
  allGroups: PermissionGroupSummary[]
  catalog: PermissionCatalogItem[]
  presets: PermissionPreset[]
  isOperatorSuperuser?: boolean
  operatorMaxWeight?: number | null
}>(), {
  cloneFromGroupId: null,
  isOperatorSuperuser: true,
  operatorMaxWeight: null,
})

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: []
}>()

const { locale, t, te } = useI18n()
const { mode: editorMode, setMode: setEditorMode } = usePermissionEditorMode()
const { warmContextLabels, formatContextBadge } = usePermissionContextLookup()

function resolveGroupTitle(group: Pick<PermissionGroupSummary, 'name' | 'nameKey'>): string {
  if (group.nameKey && te(group.nameKey)) return t(group.nameKey)
  return group.name
}

const activeTab = ref<'basic' | 'tree' | 'nodes'>('basic')
const loading = ref(false)
const saving = ref(false)
const bodyRef = ref<HTMLElement | null>(null)

const formName = ref('')
const nameError = ref('')
const formKey = ref('')
const formDescription = ref('')
const formWeight = ref(100)
const formBadgeColor = ref('primary')
const formDisable = ref(false)
const isBuiltin = ref(false)
const isSuperAdminGroup = ref(false)

const parentLinks = ref<GroupInheritanceLink[]>([])
const nodes = ref<PermissionNodeItem[]>([])
const effectivePermissions = ref<PermissionGroupDetail['effectivePermissions']>({})

/** 服务端快照：用于生成变更对比、保留既有过期记录及乐观锁校验 */
const initialNodes = ref<PermissionNodeItem[]>([])
const initialParentLinks = ref<GroupInheritanceLink[]>([])
const loadedUpdatedAt = ref<string | null>(null)
const loadedRevision = ref<number | null>(null)
const loadedGroupId = ref<number | null>(null)
const loadSucceeded = ref(false)
const loadError = ref(false)
const parentLoadError = ref(false)
const nowTick = ref(Date.now())
let loadSeq = 0
let parentFetchSeq = 0
let expiryTimer: ReturnType<typeof setTimeout> | null = null
const loadedBasic = ref({ name: '', description: '', weight: 100, badgeColor: 'primary', disable: false })
const parentDetailMap = ref<Record<number, PermissionGroupDetail>>({})

const treeSearch = ref('')
const riskFilter = ref('all')
const onlySelected = ref(false)
const expandedBranches = ref<string[]>([])

// 新增高级节点表单（专业模式）
const newNodeExpr = ref<string | { code: string; label: string }>('')
const newNodeValue = ref(true)
const newNodeCtxKey = ref('')
const newNodeCtxVal = ref('')
const newNodeExpiry = ref('')
const newNodeRemark = ref('')

const isCreateMode = computed(() => !props.groupId)
const defaultNewWeight = computed(() => {
  if (props.isOperatorSuperuser) return 100
  if (props.operatorMaxWeight != null) {
    return Math.min(100, Math.max(0, props.operatorMaxWeight - 1))
  }
  return 0
})
const isReadOnly = computed(() => {
  if (isSuperAdminGroup.value) return true
  if (isCreateMode.value || props.isOperatorSuperuser) return false
  if (isBuiltin.value) return true
  if (props.operatorMaxWeight != null) {
    return loadedBasic.value.weight >= props.operatorMaxWeight
  }
  return true
})
const isSimpleMode = computed(() => editorMode.value === 'simple')
const canSave = computed(
  () =>
    !isReadOnly.value &&
    !loading.value &&
    !loadError.value &&
    (isCreateMode.value || (loadSucceeded.value && loadedGroupId.value === props.groupId)),
)

const badgeColorOptions = computed(() => [
  { value: 'primary', title: t('permissionManagement.colors.primary') },
  { value: 'info', title: t('permissionManagement.colors.info') },
  { value: 'success', title: t('permissionManagement.colors.success') },
  { value: 'warning', title: t('permissionManagement.colors.warning') },
  { value: 'error', title: t('permissionManagement.colors.error') },
  { value: 'secondary', title: t('permissionManagement.colors.secondary') },
  { value: 'default', title: t('permissionManagement.colors.default') },
])

const availableParentGroups = computed(() =>
  props.allGroups.filter((g) => g.id !== props.groupId && g.key !== 'super_admin'),
)

const selectedParentIds = computed<number[]>({
  get: () => Array.from(new Set(parentLinks.value.filter((l) => isEmptyContexts(l.contexts)).map((l) => l.parentId))),
  set: (ids: number[]) => {
    const wanted = new Set(ids)
    const scoped = parentLinks.value.filter((l) => !isEmptyContexts(l.contexts))
    const existingGlobal = new Map<number, GroupInheritanceLink>()
    for (const link of parentLinks.value) {
      if (isEmptyContexts(link.contexts) && !existingGlobal.has(link.parentId)) {
        existingGlobal.set(link.parentId, link)
      }
    }
    const nextGlobal = Array.from(wanted).map(
      (id) => existingGlobal.get(id) ?? { parentId: id, contexts: {}, expiresAt: null },
    )
    parentLinks.value = [...scoped, ...nextGlobal]
  },
})

function resolveItemLabel(item: PermissionCatalogItem): string {
  const loc = String(locale.value)
  if (item.source === 'plugin' && item.labelI18n) {
    return item.labelI18n[loc] || item.labelI18n['zh-CN'] || item.labelI18n.en || Object.values(item.labelI18n)[0] || item.code
  }
  if (item.labelKey && te(item.labelKey)) return t(item.labelKey)
  return item.labelKey || item.code
}

function resolveItemDescription(item: PermissionCatalogItem): string {
  const loc = String(locale.value)
  if (item.source === 'plugin' && item.descriptionI18n) {
    return (
      item.descriptionI18n[loc] ||
      item.descriptionI18n['zh-CN'] ||
      item.descriptionI18n.en ||
      Object.values(item.descriptionI18n)[0] ||
      ''
    )
  }
  if (item.descriptionKey && te(item.descriptionKey)) return t(item.descriptionKey)
  return ''
}

function resolveLocalized(val: LocalizedText | undefined): string {
  if (!val) return ''
  if (typeof val === 'string') return te(val) ? t(val) : val
  const loc = String(locale.value)
  return val[loc] || val['zh-CN'] || val.en || Object.values(val)[0] || ''
}

const catalogComboboxItems = computed(() => props.catalog.map((item) => ({
  code: item.code,
  label: `${resolveItemLabel(item)} (${item.code})`,
})))

interface TreeBranch {
  key: string
  wildcard: string
  title: string
  source: 'core' | 'plugin'
  items: PermissionCatalogItem[]
}

/** 编辑中快照的求值上下文，与后端 LP 裁决顺序保持一致。 */
const activeGlobalParentIds = computed(() =>
  Array.from(
    new Set(
      parentLinks.value
        .filter((link) => isEmptyContexts(link.contexts) && !isNodeExpired(link.expiresAt, nowTick.value))
        .map((link) => link.parentId),
    ),
  ),
)

const allActiveParentsLoaded = computed(() =>
  activeGlobalParentIds.value.every((id) => Boolean(parentDetailMap.value[id])),
)

const liveInheritedEffective = computed(() =>
  buildInheritedEffectivePermissions(parentLinks.value, parentDetailMap.value, nowTick.value),
)

const editorContext = computed<EditorEvaluationContext>(() => ({
  groupWeight: Number(formWeight.value) || 0,
  localNodes: nodes.value,
  effective: effectivePermissions.value,
  inheritedEffective:
    allActiveParentsLoaded.value || parentLoadError.value || isCreateMode.value
      ? liveInheritedEffective.value
      : undefined,
  ownGroupKey: formKey.value,
  nowTs: nowTick.value,
}))

function evaluateItem(item: PermissionCatalogItem): EditorItemState {
  return evaluateEditorItem(item.code, editorContext.value)
}

function isSimpleItemChecked(item: PermissionCatalogItem): boolean {
  return evaluateItem(item).allowed
}

const groupedBranches = computed<TreeBranch[]>(() => {
  const q = String(treeSearch.value ?? '').trim().toLowerCase()
  const map = new Map<string, TreeBranch>()
  for (const item of props.catalog) {
    if (item.code === '*') continue
    if (riskFilter.value !== 'all' && item.riskLevel !== riskFilter.value) continue
    if (onlySelected.value && !isSimpleItemChecked(item)) continue
    const label = resolveItemLabel(item)
    const desc = resolveItemDescription(item)
    if (
      q &&
      !item.code.toLowerCase().includes(q) &&
      !label.toLowerCase().includes(q) &&
      !desc.toLowerCase().includes(q)
    ) {
      continue
    }

    const parts = item.code.split('.')
    const branchKey = item.source === 'plugin' && parts.length >= 2
      ? `plugin.${parts[1]}`
      : parts[0]
    const wildcard = `${branchKey}.*`
    let branch = map.get(branchKey)
    if (!branch) {
      const nsKey = `permission.namespace.${branchKey}`
      branch = {
        key: branchKey,
        wildcard,
        title: te(nsKey) ? t(nsKey) : branchKey,
        source: item.source,
        items: [],
      }
      map.set(branchKey, branch)
    }
    branch.items.push(item)
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.source !== b.source) return a.source === 'core' ? -1 : 1
    return a.key.localeCompare(b.key)
  })
})

const allEffectiveSelectedCount = computed(() =>
  props.catalog.filter((item) => item.code !== '*' && isSimpleItemChecked(item)).length,
)

const isAllExpanded = computed(
  () => groupedBranches.value.length > 0 && expandedBranches.value.length >= groupedBranches.value.length,
)

function toggleExpandAll(): void {
  if (isAllExpanded.value) {
    expandedBranches.value = []
  } else {
    expandedBranches.value = groupedBranches.value.map((b) => b.key)
  }
}

function onTreeSearchInput(val: string | null): void {
  treeSearch.value = val ?? ''
}

function resetTreeFilters(): void {
  treeSearch.value = ''
  riskFilter.value = 'all'
  onlySelected.value = false
}

/**
 * 统计当前组中仅专业模式可编辑的高级配置数量（拒绝规则、上下文、临时过期、通配符、父组继承）。
 * 简易模式保存时会原样保留，绝不丢失。
 */
const advancedConfigCount = computed(() => {
  const advancedNodes = nodes.value.filter(
    (n) =>
      !n.value ||
      Object.keys(n.contexts || {}).length > 0 ||
      Boolean(n.expiresAt) ||
      n.node.includes('*'),
  ).length
  return advancedNodes + parentLinks.value.length
})

function getGlobalNodeState(code: string): 'allow' | 'deny' | 'unset' {
  const found = nodes.value.find((n) => n.node === code && Object.keys(n.contexts || {}).length === 0)
  if (!found) return 'unset'
  return found.value ? 'allow' : 'deny'
}

function setGlobalNodeState(code: string, state: 'allow' | 'deny' | 'unset'): void {
  if (isReadOnly.value) return
  const idx = nodes.value.findIndex((n) => n.node === code && Object.keys(n.contexts || {}).length === 0)
  if (state === 'unset') {
    if (idx >= 0) nodes.value.splice(idx, 1)
    return
  }
  const val = state === 'allow'
  if (idx >= 0) {
    nodes.value[idx] = { ...nodes.value[idx], value: val }
  } else {
    nodes.value.push({ node: code, value: val, contexts: {}, expiresAt: null, remark: '' })
  }
}

async function fetchMissingParents(forceIds: number[] = []): Promise<void> {
  if (!props.modelValue || activeGlobalParentIds.value.length === 0) {
    parentLoadError.value = false
    return
  }
  const activeSet = new Set(activeGlobalParentIds.value)
  const targetIds = Array.from(
    new Set([
      ...activeGlobalParentIds.value.filter((id) => !parentDetailMap.value[id]),
      ...forceIds.filter((id) => activeSet.has(id)),
    ]),
  )
  if (targetIds.length === 0) {
    parentLoadError.value = false
    return
  }
  parentLoadError.value = false
  const seq = ++parentFetchSeq
  const settled = await Promise.allSettled(
    targetIds.map(async (id) => [id, await permissionApi.getGroupDetail(id)] as const),
  )
  if (seq !== parentFetchSeq) return
  const nextMap: Record<number, PermissionGroupDetail> = { ...parentDetailMap.value }
  let hasFailed = false
  for (let i = 0; i < settled.length; i += 1) {
    const item = settled[i]
    const expectedId = targetIds[i]
    if (item.status === 'fulfilled') {
      const [id, detail] = item.value
      if (detail && detail.id === expectedId) {
        nextMap[id] = detail
      } else {
        hasFailed = true
      }
    } else {
      hasFailed = true
    }
  }
  parentDetailMap.value = nextMap
  parentLoadError.value = hasFailed
}

watch(
  [() => props.modelValue, () => activeGlobalParentIds.value.join(',')],
  () => {
    void fetchMissingParents()
  },
  { immediate: true },
)

watch([treeSearch, onlySelected], ([q, sel]) => {
  if (String(q ?? '').trim() || sel) {
    expandedBranches.value = groupedBranches.value.map((b) => b.key)
  }
})

function scheduleNextExpiryRefresh(): void {
  if (expiryTimer !== null) {
    clearTimeout(expiryTimer)
    expiryTimer = null
  }
  if (!props.modelValue) return
  const now = Date.now()
  let earliest = Number.POSITIVE_INFINITY
  const consider = (raw: string | null | undefined): void => {
    if (!raw) return
    const ts = Date.parse(raw)
    if (!Number.isNaN(ts) && ts > now && ts < earliest) earliest = ts
  }
  for (const link of parentLinks.value) consider(link.expiresAt)
  for (const rule of nodes.value) consider(rule.expiresAt)
  for (const detail of Object.values(parentDetailMap.value)) {
    for (const entry of Object.values(detail.effectivePermissions || {})) {
      consider(entry.expiresAt)
    }
  }
  if (Number.isFinite(earliest)) {
    const delay = Math.min(Math.max(500, earliest - now + 50), 2147483647)
    expiryTimer = setTimeout(() => {
      const currentNow = Date.now()
      nowTick.value = currentNow
      const staleParentIds = activeGlobalParentIds.value.filter((pid) => {
        const detail = parentDetailMap.value[pid]
        if (!detail) return false
        return Object.values(detail.effectivePermissions || {}).some((entry) => {
          if (!entry.expiresAt) return false
          const ts = Date.parse(entry.expiresAt)
          return !Number.isNaN(ts) && ts <= currentNow
        })
      })
      if (staleParentIds.length > 0) {
        void fetchMissingParents(staleParentIds)
      }
      scheduleNextExpiryRefresh()
    }, delay)
  }
}

watch(
  [() => props.modelValue, parentLinks, nodes, parentDetailMap],
  () => {
    nowTick.value = Date.now()
    scheduleNextExpiryRefresh()
  },
  { deep: true, immediate: true },
)

onBeforeUnmount(() => {
  loadSeq += 1
  parentFetchSeq += 1
  if (expiryTimer !== null) {
    clearTimeout(expiryTimer)
    expiryTimer = null
  }
})

function isSimpleItemDisabled(item: PermissionCatalogItem): boolean {
  if (isReadOnly.value) return true
  const state = evaluateItem(item)
  return state.source === 'inherited' && !state.overridable
}

function hasExplicitLocalDeny(code: string): boolean {
  return nodes.value.some((n) => n.node === code && !n.value && Object.keys(n.contexts || {}).length === 0)
}

function simpleItemNote(item: PermissionCatalogItem): string {
  const state = evaluateItem(item)
  if (state.blocker) {
    return t('permissionManagement.mode.blockedByHigherRule', {
      group: state.blocker.sourceGroupName || state.blocker.sourceGroupKey,
      node: state.blocker.node,
    })
  }
  if (state.expiredOnly) return t('permissionManagement.mode.expiredRuleIgnored')
  if (state.allowed && state.source === 'inherited') {
    return t('permissionManagement.mode.inheritedFromGroup', {
      group: state.sourceGroupName || state.sourceGroupKey,
    })
  }
  if (state.allowed && state.hasLocalRule && state.matchedNode && state.matchedNode !== item.code) {
    return t('permissionManagement.mode.grantedByWildcard', { node: state.matchedNode })
  }
  if (!state.allowed && hasExplicitLocalDeny(item.code)) {
    return t('permissionManagement.mode.explicitDeny')
  }
  return ''
}

function simpleItemNoteClass(item: PermissionCatalogItem): string {
  return evaluateItem(item).blocker ? 'text-warning' : 'text-primary'
}

function toggleSimpleItem(item: PermissionCatalogItem, checked: boolean): void {
  if (isReadOnly.value) return
  const plan = planSimpleToggle(item.code, checked, editorContext.value)
  if (plan.action === 'blocked') {
    const key = plan.reason === 'blockedByInheritedDeny'
      ? 'permissionManagement.mode.blockedByInheritedDeny'
      : 'permissionManagement.mode.blockedByHigherRule'
    message.showWarning(null, t(key, {
      group: plan.blocker?.sourceGroupName || plan.blocker?.sourceGroupKey || '',
      node: plan.blocker?.node || '',
    }))
    return
  }
  nodes.value = applySimpleToggle(nodes.value, item.code, plan)
}

function simpleBranchCheckedCount(branch: TreeBranch): number {
  return branch.items.filter((item) => isSimpleItemChecked(item)).length
}

function isSimpleBranchAllChecked(branch: TreeBranch): boolean {
  return branch.items.length > 0 && simpleBranchCheckedCount(branch) === branch.items.length
}

function isSimpleBranchIndeterminate(branch: TreeBranch): boolean {
  const count = simpleBranchCheckedCount(branch)
  return count > 0 && count < branch.items.length
}

function toggleSimpleBranch(branch: TreeBranch, checked: boolean): void {
  if (isReadOnly.value) return
  let current = nodes.value
  let blocked = 0
  for (const item of branch.items) {
    const plan = planSimpleToggle(item.code, checked, { ...editorContext.value, localNodes: current })
    if (plan.action === 'blocked') {
      blocked += 1
      continue
    }
    current = applySimpleToggle(current, item.code, plan)
  }
  nodes.value = current
  if (blocked > 0) {
    message.showWarning(null, t('permissionManagement.mode.blockedCount', { count: blocked }))
  }
}

const simpleTotalSelectedCount = computed(() =>
  groupedBranches.value.reduce((acc, branch) => acc + simpleBranchCheckedCount(branch), 0),
)

// ===== 专业模式自定义节点 =====

function addCustomNode(): void {
  const raw = newNodeExpr.value
  const expr = (typeof raw === 'string' ? raw : raw?.code || '').trim()
  if (!expr) return
  if (newNodeCtxKey.value && !newNodeCtxVal.value.trim()) {
    message.showWarning(null, t('permissionManagement.validation.contextValueRequired'))
    return
  }
  const contexts: Record<string, string> = {}
  if (newNodeCtxKey.value && newNodeCtxVal.value.trim()) {
    contexts[newNodeCtxKey.value] = newNodeCtxVal.value.trim()
  }
  const expiresAt = newNodeExpiry.value ? new Date(newNodeExpiry.value).toISOString() : null
  const targetRuleKey = nodeRuleKey(expr, contexts)
  const idx = nodes.value.findIndex((n) => nodeRuleKey(n.node, n.contexts) === targetRuleKey)
  const entry: PermissionNodeItem = {
    node: expr,
    value: newNodeValue.value,
    contexts,
    expiresAt,
    remark: newNodeRemark.value.trim(),
  }
  if (idx >= 0) {
    nodes.value[idx] = entry
    message.showInfo(null, t('permissionManagement.messages.duplicateNodeReplaced', { node: expr }))
  } else {
    nodes.value.push(entry)
  }
  newNodeExpr.value = ''
  newNodeValue.value = true
  newNodeCtxKey.value = ''
  newNodeCtxVal.value = ''
  newNodeExpiry.value = ''
  newNodeRemark.value = ''
}

function removeNodeAt(index: number): void {
  nodes.value.splice(index, 1)
}

function applyPreset(preset: PermissionPreset): void {
  if (isReadOnly.value) return
  for (const entry of preset.nodes || []) {
    setGlobalNodeState(entry.node, entry.value ? 'allow' : 'deny')
  }
  message.showSuccess(null, t('permissionManagement.messages.presetApplied', { name: resolveLocalized(preset.title) }))
}

function riskColor(risk: string): string {
  if (risk === 'danger') return 'error'
  if (risk === 'admin') return 'warning'
  if (risk === 'write') return 'info'
  return 'success'
}

function riskLabel(risk: string): string {
  const key = `permissionManagement.risk.${risk}`
  return te(key) ? t(key) : risk
}

function resetDialogState(): void {
  parentFetchSeq += 1
  saving.value = false
  formName.value = ''
  nameError.value = ''
  formKey.value = ''
  formDescription.value = ''
  formWeight.value = defaultNewWeight.value
  formBadgeColor.value = 'primary'
  formDisable.value = false
  isBuiltin.value = false
  isSuperAdminGroup.value = false
  parentLinks.value = []
  nodes.value = []
  effectivePermissions.value = {}
  parentDetailMap.value = {}
  initialNodes.value = []
  initialParentLinks.value = []
  loadedUpdatedAt.value = null
  loadedRevision.value = null
  loadedGroupId.value = null
  loadSucceeded.value = false
  loadError.value = false
  parentLoadError.value = false
  loadedBasic.value = { name: '', description: '', weight: defaultNewWeight.value, badgeColor: 'primary', disable: false }
  treeSearch.value = ''
  riskFilter.value = 'all'
  onlySelected.value = false
  newNodeExpr.value = ''
  newNodeValue.value = true
  newNodeCtxKey.value = ''
  newNodeCtxVal.value = ''
  newNodeExpiry.value = ''
  newNodeRemark.value = ''
}

async function loadDetail(): Promise<void> {
  const seq = ++loadSeq
  const targetGroupId = props.groupId
  const cloneId = !targetGroupId ? props.cloneFromGroupId : null
  resetDialogState()

  if (!targetGroupId && !cloneId) {
    loading.value = false
    loadSucceeded.value = true
    return
  }

  loading.value = true
  try {
    const fetchId = targetGroupId || cloneId!
    const detail = await permissionApi.getGroupDetail(fetchId)
    if (seq !== loadSeq || !props.modelValue || props.groupId !== targetGroupId || detail.id !== fetchId) {
      return
    }
    if (cloneId) {
      const baseName = detail.nameKey && te(detail.nameKey) ? t(detail.nameKey) : detail.name
      formName.value = `${baseName} - ${t('permissionManagement.detail.cloneSuffix')}`
      formKey.value = ''
      formDescription.value = detail.description || ''
      const weightCeiling = props.isOperatorSuperuser
        ? 400
        : (props.operatorMaxWeight != null
            ? Math.max(0, props.operatorMaxWeight - 1)
            : 0)
      formWeight.value = Math.min(detail.weight, weightCeiling)
      formBadgeColor.value = detail.badgeColor || 'primary'
      formDisable.value = false
      isBuiltin.value = false
      isSuperAdminGroup.value = false
      parentLinks.value = (detail.parentLinks || [])
        .filter((link) => !isNodeExpired(link.expiresAt))
        .map((link) => ({ ...link, id: undefined, contexts: { ...(link.contexts || {}) } }))
      nodes.value = (detail.nodes || [])
        .filter((rule) => !isNodeExpired(rule.expiresAt))
        .map((rule) => ({ ...rule, id: undefined, contexts: { ...(rule.contexts || {}) } }))
      loadSucceeded.value = true
      warmContextLabels(nodes.value.map((n) => n.contexts))
      return
    }

    formName.value = detail.name
    formKey.value = detail.key
    formDescription.value = detail.description || ''
    formWeight.value = detail.weight
    formBadgeColor.value = detail.badgeColor || 'primary'
    formDisable.value = detail.disable
    isBuiltin.value = detail.builtin
    isSuperAdminGroup.value = detail.key === 'super_admin'
    parentLinks.value = detail.parentLinks || []
    nodes.value = detail.nodes || []
    effectivePermissions.value = detail.effectivePermissions || {}
    initialParentLinks.value = (detail.parentLinks || []).map((link) => ({ ...link }))
    initialNodes.value = (detail.nodes || []).map((rule) => ({ ...rule }))
    loadedUpdatedAt.value = detail.updatedAt || null
    loadedRevision.value = typeof detail.revision === 'number' ? detail.revision : null
    loadedGroupId.value = detail.id
    loadSucceeded.value = true
    loadedBasic.value = {
      name: detail.name,
      description: detail.description || '',
      weight: detail.weight,
      badgeColor: detail.badgeColor || 'primary',
      disable: detail.disable,
    }
    warmContextLabels(nodes.value.map((n) => n.contexts))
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

interface BasicSnapshot {
  name: string
  description: string
  weight: number
  badgeColor: string
  disable: boolean
}

function basicSnapshotFromForm(): BasicSnapshot {
  return {
    name: formName.value.trim(),
    description: formDescription.value.trim(),
    weight: Number(formWeight.value) || 0,
    badgeColor: formBadgeColor.value,
    disable: formDisable.value,
  }
}

function diffBasic(current: BasicSnapshot, target: BasicSnapshot): GroupUpdatePayload {
  const patch: GroupUpdatePayload = {}
  if (current.name !== target.name) patch.name = target.name
  if (current.description !== target.description) patch.description = target.description
  if (current.badgeColor !== target.badgeColor) patch.badgeColor = target.badgeColor
  if (!isBuiltin.value && current.weight !== target.weight) patch.weight = target.weight
  if (!isBuiltin.value && current.disable !== target.disable) patch.disable = target.disable
  return patch
}

function parentPayload(
  links: GroupInheritanceLink[],
): Array<Pick<GroupInheritanceLink, 'parentId' | 'contexts' | 'expiresAt'>> {
  return links.map((link) => ({
    parentId: link.parentId,
    contexts: link.contexts || {},
    expiresAt: link.expiresAt || null,
  }))
}

function parentPayloadKey(entry: Pick<GroupInheritanceLink, 'parentId' | 'contexts' | 'expiresAt'>): string {
  const ctx = Object.entries(entry.contexts || {}).sort(([a], [b]) => a.localeCompare(b))
  return `${entry.parentId}|${JSON.stringify(ctx)}|${entry.expiresAt || ''}`
}

function parentLinksChanged(): boolean {
  const before = new Set(parentPayload(initialParentLinks.value).map(parentPayloadKey))
  const after = parentPayload(parentLinks.value)
  if (before.size !== after.length) return true
  return after.some((entry) => !before.has(parentPayloadKey(entry)))
}

async function save(): Promise<void> {
  if (saving.value || !canSave.value) return
  if (!formName.value.trim()) {
    nameError.value = t('permissionManagement.validation.nameRequired')
    message.showWarning(null, t('permissionManagement.validation.nameRequired'))
    if (!isSimpleMode.value) activeTab.value = 'basic'
    void nextTick(() => {
      bodyRef.value?.querySelector<HTMLElement>('[data-field="groupName"] input')?.focus()
    })
    return
  }
  const sessionSeq = loadSeq
  const savingGroupId = props.groupId
  const isStaleSession = (): boolean =>
    sessionSeq !== loadSeq || !props.modelValue || props.groupId !== savingGroupId

  saving.value = true
  try {
    if (isCreateMode.value) {
      const createNodes = nodes.value.filter((rule) => !isNodeExpired(rule.expiresAt))
      const droppedCount = nodes.value.length - createNodes.length
      const createParents = parentLinks.value
        .filter((link) => !isNodeExpired(link.expiresAt))
        .map((link) => ({
          parentId: link.parentId,
          contexts: link.contexts || {},
          expiresAt: link.expiresAt || null,
        }))
      await permissionApi.createGroup({
        name: formName.value.trim(),
        key: formKey.value.trim() || undefined,
        description: formDescription.value.trim(),
        weight: Number(formWeight.value),
        badgeColor: formBadgeColor.value,
        disable: formDisable.value,
        parents: createParents,
        nodes: createNodes.map((rule) => ({
          node: rule.node,
          value: rule.value,
          contexts: rule.contexts || {},
          expiresAt: rule.expiresAt || null,
          remark: rule.remark || '',
        })),
      })
      if (isStaleSession()) return
      if (droppedCount > 0) {
        message.showWarning(null, t('permissionManagement.validation.expiredNodeSkipped', { count: droppedCount }))
      }
      message.showSuccess(null, t('permissionManagement.messages.createSuccess'))
      emit('saved')
      emit('update:modelValue', false)
      return
    }
    if (!canSave.value) return
    if (!savingGroupId || !loadSucceeded.value || loadedGroupId.value !== savingGroupId) return
    const groupId = savingGroupId
    const delta = buildNodeDelta(initialNodes.value, nodes.value)
    if (delta.blocked.length > 0) {
      message.showWarning(
        null,
        t('permissionManagement.validation.expiredNodeReadOnly', { node: delta.blocked[0].node }),
      )
      return
    }

    const bundlePayload: GroupUpdatePayload = {
      ...diffBasic(loadedBasic.value, basicSnapshotFromForm()),
    }
    if (parentLinksChanged()) {
      bundlePayload.parents = parentPayload(parentLinks.value)
    }
    if (!isNodeDeltaEmpty(delta)) {
      bundlePayload.nodes = nodes.value.map((rule) => ({
        node: rule.node,
        value: rule.value,
        contexts: rule.contexts || {},
        expiresAt: rule.expiresAt || null,
        remark: rule.remark || '',
      }))
    }

    if (Object.keys(bundlePayload).length > 0) {
      if (loadedUpdatedAt.value) {
        bundlePayload.expectedUpdatedAt = loadedUpdatedAt.value
      }
      if (loadedRevision.value !== null) {
        bundlePayload.expectedRevision = loadedRevision.value
      }
      await permissionApi.updateGroupBundle(groupId, bundlePayload)
      if (isStaleSession()) return
    }
    if (isStaleSession()) return
    message.showSuccess(null, t('permissionManagement.messages.updateSuccess'))
    emit('saved')
    emit('update:modelValue', false)
  } catch (err) {
    if (isStaleSession()) return
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
    if ((err as { response?: { status?: number } })?.response?.status === 409) {
      message.showWarning(null, t('permissionManagement.messages.conflictReloading'))
      void loadDetail()
    }
  } finally {
    if (sessionSeq === loadSeq) {
      saving.value = false
    }
  }
}

watch(
  () => [props.modelValue, props.groupId, props.cloneFromGroupId],
  ([open]) => {
    if (open) {
      activeTab.value = 'basic'
      treeSearch.value = ''
      riskFilter.value = 'all'
      onlySelected.value = false
      expandedBranches.value = []
      void loadDetail()
    } else {
      loadSeq += 1
      resetDialogState()
    }
  },
  { immediate: true },
)
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    max-width="980"
    scrollable
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card :loading="loading">
      <v-card-title class="d-flex flex-wrap align-center justify-space-between ga-2">
        <div class="d-flex align-center ga-2">
          <v-icon icon="mdi-shield-edit-outline" color="primary" size="20" />
          <span>
            {{ isCreateMode
              ? t('permissionManagement.actions.addGroup')
              : (isReadOnly ? t('permissionManagement.actions.viewGroup') : t('permissionManagement.actions.editGroup')) }}
          </span>
          <v-chip v-if="formKey && !isSimpleMode" size="x-small" variant="tonal">{{ formKey }}</v-chip>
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
            @click="emit('update:modelValue', false)"
          />
        </div>
      </v-card-title>

      <!-- 专业模式显示 3 个完整标签页 -->
      <template v-if="!isSimpleMode">
        <v-tabs v-model="activeTab" density="compact" color="primary" class="px-4">
          <v-tab value="basic">{{ t('permissionManagement.tabs.basicAndInheritance') }}</v-tab>
          <v-tab value="tree">{{ t('permissionManagement.tabs.permissionTree') }}</v-tab>
          <v-tab value="nodes">
            {{ t('permissionManagement.tabs.advancedNodes') }}
            <v-chip size="x-small" class="ml-1" variant="tonal">{{ nodes.length }}</v-chip>
          </v-tab>
        </v-tabs>
      </template>
      <v-divider />

      <v-card-text v-if="!loading" style="max-height: 70vh; overflow-y: auto">
        <div ref="bodyRef">
        <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-3">
          <div class="d-flex align-center justify-space-between ga-2">
            <span>{{ t('common.feedback.operationFailed') }}</span>
            <v-btn size="x-small" variant="outlined" color="error" @click="loadDetail">
              {{ t('permissionManagement.actions.retry') }}
            </v-btn>
          </div>
        </v-alert>
        <v-alert v-if="parentLoadError" type="warning" variant="tonal" density="compact" class="mb-3">
          <div class="d-flex align-center justify-space-between ga-2">
            <span>{{ t('permissionManagement.messages.parentLoadFailed') }}</span>
            <v-btn size="x-small" variant="outlined" color="warning" @click="fetchMissingParents(activeGlobalParentIds)">
              {{ t('permissionManagement.actions.retry') }}
            </v-btn>
          </div>
        </v-alert>

        <!-- ==================== 简易模式 ==================== -->
        <div v-if="isSimpleMode" class="pt-1">
          <div class="text-caption text-medium-emphasis mb-3">
            {{ t('permissionManagement.mode.simpleHint') }}
          </div>

          <v-alert
            v-if="advancedConfigCount > 0 && !isReadOnly"
            type="info"
            variant="tonal"
            density="compact"
            class="mb-3"
          >
            <div class="d-flex flex-wrap align-center justify-space-between ga-2">
              <span class="text-body-2">
                {{ t('permissionManagement.mode.advancedPreservedNotice', { count: advancedConfigCount }) }}
              </span>
              <v-btn size="x-small" variant="outlined" color="primary" @click="setEditorMode('pro')">
                {{ t('permissionManagement.mode.switchToPro') }}
              </v-btn>
            </div>
          </v-alert>

          <v-row dense class="mb-2">
            <v-col cols="12" sm="4">
              <v-text-field
                v-model="formName"
                data-field="groupName"
                required
                :label="t('permissionManagement.fields.groupName')"
                :error-messages="nameError ? [nameError] : []"
                :disabled="isReadOnly"
                density="compact"
                variant="outlined"
                hide-details="auto"
                @update:model-value="nameError = ''"
              />
            </v-col>
            <v-col cols="12" :sm="isBuiltin ? 6 : 4">
              <v-text-field
                v-model="formDescription"
                :label="t('permissionManagement.fields.description')"
                :disabled="isReadOnly"
                density="compact"
                variant="outlined"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="6" sm="2">
              <v-select
                v-model="formBadgeColor"
                :items="badgeColorOptions"
                item-title="title"
                item-value="value"
                :label="t('permissionManagement.fields.badgeColor')"
                :disabled="isReadOnly"
                density="compact"
                variant="outlined"
                hide-details
              >
                <template #selection="{ item }">
                  <div class="d-flex align-center ga-2">
                    <span class="color-swatch" :class="`bg-${item.value}`" aria-hidden="true" />
                    <span class="text-truncate">{{ item.title }}</span>
                  </div>
                </template>
                <template #item="{ props: itemProps, item }">
                  <v-list-item v-bind="itemProps">
                    <template #prepend>
                      <span class="color-swatch mr-2" :class="`bg-${item.value}`" aria-hidden="true" />
                    </template>
                  </v-list-item>
                </template>
              </v-select>
            </v-col>
            <v-col v-if="!isBuiltin" cols="6" sm="2" class="d-flex align-center">
              <v-switch
                v-model="formDisable"
                :label="t('permissionManagement.fields.disable')"
                :disabled="isReadOnly"
                color="error"
                density="compact"
                hide-details
              />
            </v-col>
          </v-row>

          <!-- 快捷预设模板 -->
          <div v-if="presets.length > 0 && !isReadOnly" class="mb-3">
            <div class="text-caption text-medium-emphasis mb-1">
              {{ t('permissionManagement.filters.rolePreset') }}
            </div>
            <div class="d-flex flex-wrap ga-2">
              <v-tooltip
                v-for="preset in presets"
                :key="preset.key"
                :text="resolveLocalized(preset.description) || resolveLocalized(preset.title)"
                location="top"
              >
                <template #activator="{ props: tipProps }">
                  <v-chip
                    v-bind="tipProps"
                    :prepend-icon="preset.icon || 'mdi-shield-key-outline'"
                    variant="tonal"
                    color="primary"
                    size="small"
                    class="cursor-pointer"
                    @click="applyPreset(preset)"
                  >
                    {{ resolveLocalized(preset.title) }}
                  </v-chip>
                </template>
              </v-tooltip>
            </div>
          </div>

          <v-divider class="my-3" />

          <!-- 搜索与筛选 -->
          <div class="d-flex flex-wrap align-center ga-2 mb-3">
            <v-text-field
              :model-value="treeSearch"
              :label="t('permissionManagement.filters.searchPermission')"
              prepend-inner-icon="mdi-magnify"
              density="compact"
              variant="outlined"
              hide-details
              clearable
              style="min-width: 200px; flex: 1"
              @update:model-value="onTreeSearchInput"
            />
            <v-select
              v-model="riskFilter"
              :items="[
                { title: t('permissionManagement.filters.allTypes'), value: 'all' },
                { title: t('permissionManagement.risk.read'), value: 'read' },
                { title: t('permissionManagement.risk.write'), value: 'write' },
                { title: t('permissionManagement.risk.admin'), value: 'admin' },
                { title: t('permissionManagement.risk.danger'), value: 'danger' },
              ]"
              density="compact"
              variant="outlined"
              hide-details
              style="max-width: 150px"
            />
            <v-chip
              size="small"
              :color="onlySelected ? 'primary' : undefined"
              :variant="onlySelected ? 'flat' : 'tonal'"
              class="cursor-pointer"
              @click="onlySelected = !onlySelected"
            >
              {{ onlySelected ? t('permissionManagement.extraActions.onlySelected') : t('permissionManagement.mode.selectedCount', { count: simpleTotalSelectedCount }) }}
            </v-chip>
            <v-btn
              v-if="groupedBranches.length > 0"
              size="small"
              variant="text"
              :prepend-icon="isAllExpanded ? 'mdi-unfold-less-horizontal' : 'mdi-unfold-more-horizontal'"
              @click="toggleExpandAll"
            >
              {{ isAllExpanded ? t('permissionManagement.extraActions.collapseAll') : t('permissionManagement.extraActions.expandAll') }}
            </v-btn>
          </div>

          <div v-if="groupedBranches.length === 0" class="text-center py-6 text-medium-emphasis">
            <div class="text-body-2 mb-2">{{ t('permissionManagement.empty.noPermissionsMatched') }}</div>
            <v-btn size="small" variant="tonal" color="primary" @click="resetTreeFilters">
              {{ t('permissionManagement.extraActions.resetFilters') }}
            </v-btn>
          </div>

          <!-- 按模块直接勾选 -->
          <v-expansion-panels v-else v-model="expandedBranches" variant="accordion" multiple>
            <v-expansion-panel v-for="branch in groupedBranches" :key="branch.key" :value="branch.key">
              <v-expansion-panel-title>
                <div class="d-flex align-center justify-space-between w-100 pr-2">
                  <div class="d-flex align-center ga-2" @click.stop>
                    <v-checkbox-btn
                      :model-value="isSimpleBranchAllChecked(branch)"
                      :indeterminate="isSimpleBranchIndeterminate(branch)"
                      :disabled="isReadOnly"
                      color="primary"
                      density="compact"
                      @update:model-value="(val) => toggleSimpleBranch(branch, Boolean(val))"
                    />
                    <v-icon size="small">{{ branch.source === 'plugin' ? 'mdi-puzzle-outline' : 'mdi-folder-key-outline' }}</v-icon>
                    <span class="font-weight-medium">{{ branch.title }}</span>
                  </div>
                  <v-chip
                    size="x-small"
                    :color="simpleBranchCheckedCount(branch) > 0 ? 'primary' : undefined"
                    variant="tonal"
                  >
                    {{ simpleBranchCheckedCount(branch) }} / {{ branch.items.length }}
                  </v-chip>
                </div>
              </v-expansion-panel-title>
              <v-expansion-panel-text>
                <v-row dense>
                  <v-col
                    v-for="item in branch.items"
                    :key="item.code"
                    cols="12"
                    sm="6"
                  >
                    <div
                      class="perm-tile"
                      :class="{
                        'perm-tile--checked': isSimpleItemChecked(item),
                        'perm-tile--disabled': isSimpleItemDisabled(item),
                      }"
                      :title="item.code"
                      @click="!isSimpleItemDisabled(item) && toggleSimpleItem(item, !isSimpleItemChecked(item))"
                    >
                      <div class="d-flex align-start ga-2" style="min-width: 0; flex: 1">
                        <v-checkbox-btn
                          :model-value="isSimpleItemChecked(item)"
                          :disabled="isSimpleItemDisabled(item)"
                          color="primary"
                          density="compact"
                          class="mt-n1 perm-tile__checkbox"
                          @click.stop
                          @update:model-value="(val) => toggleSimpleItem(item, Boolean(val))"
                        />
                        <div style="min-width: 0">
                          <div class="text-body-2 font-weight-medium">
                            {{ resolveItemLabel(item) }}
                          </div>
                          <div
                            v-if="resolveItemDescription(item)"
                            class="text-caption text-medium-emphasis"
                          >
                            {{ resolveItemDescription(item) }}
                          </div>
                          <div
                            v-if="simpleItemNote(item)"
                            class="text-caption"
                            :class="simpleItemNoteClass(item)"
                          >
                            {{ simpleItemNote(item) }}
                          </div>
                        </div>
                      </div>
                      <v-chip
                        size="x-small"
                        :color="riskColor(item.riskLevel)"
                        variant="tonal"
                        class="ml-2 flex-shrink-0"
                      >
                        {{ riskLabel(item.riskLevel) }}
                      </v-chip>
                    </div>
                  </v-col>
                </v-row>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
        </div>

        <!-- ==================== 专业模式 ==================== -->
        <v-window v-else v-model="activeTab">
          <!-- Tab 1: Basic Info & Inheritance -->
          <v-window-item value="basic">
            <div class="text-caption text-medium-emphasis mt-1 mb-2">
              {{ t('permissionManagement.mode.proHint') }}
            </div>
            <v-row dense class="mt-1">
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="formName"
                  data-field="groupName"
                  required
                  :label="t('permissionManagement.fields.groupName')"
                  :error-messages="nameError ? [nameError] : []"
                  :disabled="isReadOnly"
                  density="compact"
                  variant="outlined"
                  hide-details="auto"
                  class="mb-2"
                  @update:model-value="nameError = ''"
                />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="formKey"
                  :label="t('permissionManagement.fields.groupKey')"
                  :disabled="!isCreateMode"
                  density="compact"
                  variant="outlined"
                  hide-details="auto"
                  autocorrect="off"
                  autocapitalize="none"
                  spellcheck="false"
                  class="mb-2"
                />
              </v-col>
              <v-col cols="12" sm="4">
                <v-text-field
                  v-model.number="formWeight"
                  type="number"
                  :label="t('permissionManagement.fields.weight')"
                  :hint="t('permissionManagement.hints.weight')"
                  persistent-hint
                  :disabled="isBuiltin || isReadOnly"
                  density="compact"
                  variant="outlined"
                  hide-details="auto"
                  class="mb-2"
                />
              </v-col>
              <v-col cols="12" sm="4">
                <v-select
                  v-model="formBadgeColor"
                  :items="badgeColorOptions"
                  item-title="title"
                  item-value="value"
                  :label="t('permissionManagement.fields.badgeColor')"
                  :disabled="isReadOnly"
                  density="compact"
                  variant="outlined"
                  hide-details="auto"
                  class="mb-2"
                >
                  <template #selection="{ item }">
                    <div class="d-flex align-center ga-2">
                      <span class="color-swatch" :class="`bg-${item.value}`" aria-hidden="true" />
                      <span>{{ item.title }}</span>
                    </div>
                  </template>
                  <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps">
                      <template #prepend>
                        <span class="color-swatch mr-2" :class="`bg-${item.value}`" aria-hidden="true" />
                      </template>
                    </v-list-item>
                  </template>
                </v-select>
              </v-col>
              <v-col cols="12" sm="4" class="d-flex align-center">
                <v-switch
                  v-model="formDisable"
                  :label="t('permissionManagement.fields.disable')"
                  :disabled="isBuiltin || isReadOnly"
                  color="error"
                  density="compact"
                  hide-details
                />
              </v-col>
              <v-col cols="12">
                <v-text-field
                  v-model="formDescription"
                  :label="t('permissionManagement.fields.description')"
                  :disabled="isReadOnly"
                  density="compact"
                  variant="outlined"
                  hide-details="auto"
                  class="mb-2"
                />
              </v-col>
              <v-col cols="12">
                <v-autocomplete
                  v-model="selectedParentIds"
                  :items="availableParentGroups"
                  :item-title="resolveGroupTitle"
                  item-value="id"
                  :label="t('permissionManagement.fields.parentGroups')"
                  :hint="t('permissionManagement.hints.parentGroups')"
                  persistent-hint
                  :disabled="isReadOnly"
                  multiple
                  chips
                  closable-chips
                  density="compact"
                  variant="outlined"
                  hide-details="auto"
                />
              </v-col>
              <v-col v-if="presets.length > 0 && !isReadOnly" cols="12" class="mt-2">
                <div class="text-caption text-medium-emphasis mb-2">
                  {{ t('permissionManagement.filters.rolePreset') }}
                </div>
                <div class="d-flex flex-wrap ga-2">
                  <v-tooltip
                    v-for="preset in presets"
                    :key="preset.key"
                    :text="resolveLocalized(preset.description) || resolveLocalized(preset.title)"
                    location="top"
                  >
                    <template #activator="{ props: tipProps }">
                      <v-chip
                        v-bind="tipProps"
                        :prepend-icon="preset.icon || 'mdi-shield-key-outline'"
                        variant="tonal"
                        color="primary"
                        size="small"
                        class="cursor-pointer"
                        @click="applyPreset(preset)"
                      >
                        {{ resolveLocalized(preset.title) }}
                      </v-chip>
                    </template>
                  </v-tooltip>
                </div>
              </v-col>
            </v-row>
          </v-window-item>

          <!-- Tab 2: Permission Tree -->
          <v-window-item value="tree">
            <div class="d-flex flex-wrap align-center ga-2 my-2">
              <v-text-field
                :model-value="treeSearch"
                :label="t('permissionManagement.filters.searchPermission')"
                prepend-inner-icon="mdi-magnify"
                density="compact"
                variant="outlined"
                hide-details
                clearable
                style="min-width: 220px; flex: 1"
                @update:model-value="onTreeSearchInput"
              />
              <v-select
                v-model="riskFilter"
                :items="[
                  { title: t('permissionManagement.filters.allTypes'), value: 'all' },
                  { title: t('permissionManagement.risk.read'), value: 'read' },
                  { title: t('permissionManagement.risk.write'), value: 'write' },
                  { title: t('permissionManagement.risk.admin'), value: 'admin' },
                  { title: t('permissionManagement.risk.danger'), value: 'danger' },
                ]"
                density="compact"
                variant="outlined"
                hide-details
                style="max-width: 160px"
              />
              <v-btn
                v-if="groupedBranches.length > 0"
                size="small"
                variant="text"
                :prepend-icon="isAllExpanded ? 'mdi-unfold-less-horizontal' : 'mdi-unfold-more-horizontal'"
                @click="toggleExpandAll"
              >
                {{ isAllExpanded ? t('permissionManagement.extraActions.collapseAll') : t('permissionManagement.extraActions.expandAll') }}
              </v-btn>
            </div>

            <div v-if="groupedBranches.length === 0" class="text-center py-6 text-medium-emphasis">
              <div class="text-body-2 mb-2">{{ t('permissionManagement.empty.noPermissionsMatched') }}</div>
              <v-btn size="small" variant="tonal" color="primary" @click="resetTreeFilters">
                {{ t('permissionManagement.extraActions.resetFilters') }}
              </v-btn>
            </div>

            <v-expansion-panels v-else v-model="expandedBranches" variant="accordion" multiple>
              <v-expansion-panel v-for="branch in groupedBranches" :key="branch.key" :value="branch.key">
                <v-expansion-panel-title>
                  <div class="d-flex align-center justify-space-between w-100 pr-2">
                    <div class="d-flex align-center ga-2">
                      <v-icon size="small">{{ branch.source === 'plugin' ? 'mdi-puzzle-outline' : 'mdi-folder-key-outline' }}</v-icon>
                      <span class="font-weight-medium">{{ branch.title }}</span>
                      <code class="text-caption">{{ branch.wildcard }}</code>
                      <v-chip size="x-small" variant="tonal">{{ branch.items.length }}</v-chip>
                    </div>
                    <div class="d-flex align-center ga-1" @click.stop>
                      <v-btn-toggle
                        :model-value="getGlobalNodeState(branch.wildcard)"
                        density="compact"
                        variant="outlined"
                        divided
                        :disabled="isReadOnly"
                        @update:model-value="(val) => setGlobalNodeState(branch.wildcard, val || 'unset')"
                      >
                        <v-btn value="allow" size="x-small" color="success">{{ t('permissionManagement.triState.allow') }}</v-btn>
                        <v-btn value="unset" size="x-small">{{ t('permissionManagement.triState.unset') }}</v-btn>
                        <v-btn value="deny" size="x-small" color="error">{{ t('permissionManagement.triState.deny') }}</v-btn>
                      </v-btn-toggle>
                    </div>
                  </div>
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                  <v-table density="compact">
                    <tbody>
                      <tr v-for="item in branch.items" :key="item.code">
                        <td style="width: 34%">
                          <code class="text-caption">{{ item.code }}</code>
                        </td>
                        <td>
                          <div>{{ resolveItemLabel(item) }}</div>
                          <div
                            v-if="effectivePermissions[item.code] && getGlobalNodeState(item.code) === 'unset'"
                            class="text-caption text-medium-emphasis"
                          >
                            {{
                              effectivePermissions[item.code].allowed
                                ? t('permissionManagement.inheritedAllowFrom', {
                                    group: effectivePermissions[item.code].sourceGroupName || effectivePermissions[item.code].sourceGroupKey,
                                    node: effectivePermissions[item.code].matchedNode,
                                  })
                                : t('permissionManagement.inheritedDenyFrom', {
                                    group: effectivePermissions[item.code].sourceGroupName || effectivePermissions[item.code].sourceGroupKey,
                                    node: effectivePermissions[item.code].matchedNode,
                                  })
                            }}
                          </div>
                        </td>
                        <td style="width: 80px">
                          <v-chip size="x-small" :color="riskColor(item.riskLevel)" variant="tonal">
                            {{ riskLabel(item.riskLevel) }}
                          </v-chip>
                        </td>
                        <td class="text-right" style="width: 190px">
                          <v-btn-toggle
                            :model-value="getGlobalNodeState(item.code)"
                            density="compact"
                            variant="outlined"
                            divided
                            :disabled="isReadOnly"
                            @update:model-value="(val) => setGlobalNodeState(item.code, val || 'unset')"
                          >
                            <v-btn value="allow" size="x-small" color="success">{{ t('permissionManagement.triState.allow') }}</v-btn>
                            <v-btn value="unset" size="x-small">{{ t('permissionManagement.triState.unset') }}</v-btn>
                            <v-btn value="deny" size="x-small" color="error">{{ t('permissionManagement.triState.deny') }}</v-btn>
                          </v-btn-toggle>
                        </td>
                      </tr>
                    </tbody>
                  </v-table>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </v-window-item>

          <!-- Tab 3: Advanced Node Rules (Wildcards / Contexts / Expiry) -->
          <v-window-item value="nodes">
            <div v-if="!isReadOnly" class="advanced-rule-composer my-2">
              <v-row dense align="center">
                <v-col cols="12" sm="4">
                  <v-combobox
                    v-model="newNodeExpr"
                    :items="catalogComboboxItems"
                    item-title="label"
                    item-value="code"
                    :label="t('permissionManagement.fields.nodeExpression')"
                    placeholder="node.*.read / plugin.example.*"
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
                <v-col cols="12" sm="2">
                  <PermissionContextPicker
                    v-model="newNodeCtxVal"
                    :context-key="newNodeCtxKey"
                    density="compact"
                  />
                </v-col>
                <v-col cols="12" sm="2">
                  <v-btn color="primary" variant="flat" block @click="addCustomNode">
                    {{ t('permissionManagement.actions.addNode') }}
                  </v-btn>
                </v-col>
              </v-row>
              <v-row dense align="start" class="mt-1">
                <v-col cols="12" sm="7">
                  <ExpiryPresetInput v-model="newNodeExpiry" density="compact" />
                </v-col>
                <v-col cols="12" sm="5">
                  <v-text-field
                    v-model="newNodeRemark"
                    :label="t('permissionManagement.fields.remark')"
                    density="compact"
                    variant="outlined"
                    hide-details
                  />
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
                  <th v-if="!isReadOnly" scope="col" class="text-right">{{ t('common.fields.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(item, idx) in nodes" :key="`${item.node}-${idx}`">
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
                  <td v-if="!isReadOnly" class="text-right">
                    <v-btn
                      icon="mdi-delete-outline"
                      size="x-small"
                      variant="text"
                      color="error"
                      :aria-label="t('common.actions.delete')"
                      @click="removeNodeAt(idx)"
                    />
                  </td>
                </tr>
                <tr v-if="nodes.length === 0">
                  <td :colspan="isReadOnly ? 4 : 5" class="text-center text-medium-emphasis py-6">
                    {{ t('permissionManagement.empty.noNodes') }}
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-window-item>
        </v-window>
        </div>
      </v-card-text>

      <v-divider />
      <v-card-actions class="flex-wrap ga-2">
        <span class="text-caption text-medium-emphasis">
          {{ t('permissionManagement.detail.rulesSummary', { rules: nodes.length, effective: allEffectiveSelectedCount }) }}
        </span>
        <v-spacer />
        <v-btn type="button" variant="text" @click="emit('update:modelValue', false)">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn v-if="!isReadOnly" type="button" color="primary" variant="flat" :loading="saving" :disabled="!canSave" @click="save">
          {{ t('common.actions.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.color-swatch {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 999px;
  flex-shrink: 0;
}

.perm-tile {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 10px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
  cursor: pointer;
}

.perm-tile:hover:not(.perm-tile--disabled) {
  border-color: rgba(var(--v-theme-primary), 0.45);
  background: rgba(var(--v-theme-primary), 0.04);
}

.perm-tile--checked {
  border-color: rgba(var(--v-theme-primary), 0.42);
  background: rgba(var(--v-theme-primary), 0.05);
}

.perm-tile--disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.perm-tile__checkbox {
  flex: 0 0 auto !important;
}

.advanced-rule-composer {
  padding: 12px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
  background: rgba(var(--v-theme-surface-variant), 0.25);
}
</style>
