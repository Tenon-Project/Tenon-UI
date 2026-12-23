<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import resourceGrantsApi, {
  type ResourceGrantItem,
  type ResourceRoleTemplateItem,
  type ResourceScopeCatalogItem,
  type ResourceScopeType,
} from '@/shared/api/resourceGrants'
import ResourceGrantEditorDialog from './ResourceGrantEditorDialog.vue'

const props = defineProps<{
  scopeType: ResourceScopeType
  scopeId: string
  canManage?: boolean
}>()

/**
 * 授权已变更。
 *
 * 授权可能影响调用方自身的可用能力，宿主据此重算有效权限，
 * 面板不自行推断哪些功能域应当出现或消失。
 */
const emit = defineEmits<{ changed: [] }>()

const i18nApi = useI18n()
const { t } = i18nApi
const hasKey = (key: string): boolean => (typeof i18nApi.te === 'function' ? i18nApi.te(key) : false)
const currentLocale = (): string => String(i18nApi.locale?.value || 'zh-CN')

const MAX_VISIBLE_INHERITED_CHIPS = 3

const loading = ref(false)
const loadError = ref('')
const grants = ref<ResourceGrantItem[]>([])
const inheritedGrants = ref<ResourceGrantItem[]>([])
const templates = ref<ResourceRoleTemplateItem[]>([])
const catalog = ref<ResourceScopeCatalogItem[]>([])
const expandedInherited = ref<Record<string, boolean>>({})
const editorOpen = ref(false)
const editingGrant = ref<ResourceGrantItem | null>(null)

const confirmOpen = ref(false)
const pendingRemoval = ref<ResourceGrantItem | null>(null)
const removalError = ref('')
const removing = ref(false)
let loadGeneration = 0
let removalGeneration = 0

const templateScopeKind = computed<'node' | 'node_group'>(() => (
  props.scopeType === 'node_group' ? 'node_group' : 'node'
))

const catalogByCode = computed(() => new Map(catalog.value.map((item) => [item.code, item])))

function resolvePermissionLabel(code: string): string {
  const item = catalogByCode.value.get(code)
  if (!item) return code
  const loc = currentLocale()
  if (item.isPlugin && item.labelI18n) {
    return item.labelI18n[loc] || item.labelI18n['zh-CN'] || item.labelI18n.en || Object.values(item.labelI18n)[0] || item.code
  }
  if (item.labelKey && hasKey(item.labelKey)) return t(item.labelKey)
  return item.code
}

function visibleInheritedCodes(grant: ResourceGrantItem): string[] {
  if (expandedInherited.value[grant.id]) return grant.permissionCodes
  return grant.permissionCodes.slice(0, MAX_VISIBLE_INHERITED_CHIPS)
}

function toggleInheritedExpand(grantId: string): void {
  expandedInherited.value = {
    ...expandedInherited.value,
    [grantId]: !expandedInherited.value[grantId],
  }
}

async function loadAll(): Promise<void> {
  const generation = ++loadGeneration
  loadError.value = ''
  grants.value = []
  inheritedGrants.value = []
  expandedInherited.value = {}
  if (!props.scopeId) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    const [grantRes, tplList, catList] = await Promise.all([
      resourceGrantsApi.listGrants({
        scopeType: props.scopeType,
        scopeId: props.scopeId,
        includeInherited: props.scopeType === 'node',
      }),
      resourceGrantsApi.listRoleTemplates(templateScopeKind.value),
      resourceGrantsApi.getScopeCatalog(templateScopeKind.value),
    ])
    if (generation !== loadGeneration) return
    grants.value = grantRes.grants
    inheritedGrants.value = grantRes.inheritedGrants
    templates.value = tplList
    catalog.value = catList
  } catch (err: unknown) {
    if (generation !== loadGeneration) return
    loadError.value = err instanceof Error ? err.message : t('permissionManagement.resourceGrants.loadFailed')
  } finally {
    if (generation === loadGeneration) loading.value = false
  }
}

watch(() => [props.scopeType, props.scopeId], () => { void loadAll() }, { immediate: true })

function openCreate(): void {
  editingGrant.value = null
  editorOpen.value = true
}

function openEdit(grant: ResourceGrantItem): void {
  editingGrant.value = grant
  editorOpen.value = true
}

/**
 * 授权保存成功后的统一收尾：刷新列表并通知宿主重算有效权限。
 *
 * @returns 无返回值，列表与事件都已提交
 */
async function onGrantSaved(): Promise<void> {
  emit('changed')
  await loadAll()
}

/**
 * 打开撤销确认对话框。
 *
 * 撤销会立即收回对方在本范围的访问能力，必须先暴露影响对象再执行。
 *
 * @param grant 待撤销的授权记录
 */
function askRemoveGrant(grant: ResourceGrantItem): void {
  pendingRemoval.value = grant
  removalError.value = ''
  confirmOpen.value = true
}

/** 执行已确认的撤销；重复触发只保留第一次的结果。 */
async function confirmRemoveGrant(): Promise<void> {
  const grant = pendingRemoval.value
  if (!grant || removing.value) return
  const generation = ++removalGeneration
  removing.value = true
  removalError.value = ''
  try {
    await resourceGrantsApi.deleteGrant(grant.id)
    if (generation !== removalGeneration) return
    confirmOpen.value = false
    pendingRemoval.value = null
    emit('changed')
    await loadAll()
  } catch (err: unknown) {
    if (generation !== removalGeneration) return
    const detail = err instanceof Error ? err.message : ''
    removalError.value = detail
      ? `${t('permissionManagement.resourceGrants.revokeFailed')}：${detail}`
      : t('permissionManagement.resourceGrants.revokeFailed')
  } finally {
    if (generation === removalGeneration) removing.value = false
  }
}

/** 撤销确认对话框里展示的主体描述，避免只显示内部 ID。 */
const pendingRemovalLabel = computed(() => {
  const grant = pendingRemoval.value
  if (!grant) return ''
  return grant.principalName || `#${grant.principalId}`
})
</script>

<template>
  <div class="d-flex flex-column ga-4 pa-2">
    <div class="d-flex align-center justify-space-between">
      <div>
        <div class="text-subtitle-1 font-weight-medium">{{ t('permissionManagement.resourceGrants.directTitle') }}</div>
        <div class="text-caption text-medium-emphasis">
          {{ t('permissionManagement.resourceGrants.directHint') }}
        </div>
      </div>
      <v-btn v-if="canManage !== false" color="primary" size="small" prepend-icon="mdi-plus" @click="openCreate">
        {{ t('permissionManagement.resourceGrants.addGrant') }}
      </v-btn>
    </div>

    <v-progress-linear v-if="loading" indeterminate />

    <v-alert v-if="loadError" type="error" variant="tonal" density="compact">
      <div class="d-flex align-center justify-space-between ga-2">
        <span>{{ loadError }}</span>
        <v-btn size="x-small" variant="text" @click="loadAll">{{ t('common.actions.retry') }}</v-btn>
      </div>
    </v-alert>

    <v-table density="comfortable">
      <thead>
        <tr>
          <th>{{ t('permissionManagement.resourceGrants.columns.principal') }}</th>
          <th>{{ t('permissionManagement.resourceGrants.columns.effect') }}</th>
          <th>{{ t('permissionManagement.resourceGrants.columns.roleAndPermissions') }}</th>
          <th>{{ t('permissionManagement.resourceGrants.columns.timeConstraints') }}</th>
          <th v-if="canManage !== false" class="text-right">{{ t('common.fields.actions') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="!loading && grants.length === 0">
          <td :colspan="canManage !== false ? 5 : 4" class="text-center text-medium-emphasis py-4">
            {{ t('permissionManagement.resourceGrants.emptyDirect') }}
          </td>
        </tr>
        <tr v-for="g in grants" :key="g.id">
          <td>
            <v-chip size="x-small" class="mr-1">
              {{ g.principalType === 'user'
                ? t('permissionManagement.resourceGrants.principalTypes.user')
                : t('permissionManagement.resourceGrants.principalTypes.permissionGroup') }}
            </v-chip>
            <span>{{ g.principalName || `#${g.principalId}` }}</span>
          </td>
          <td>
            <v-chip size="x-small" :color="g.effect === 'allow' ? 'success' : 'error'" variant="tonal">
              {{ g.effect === 'allow'
                ? t('permissionManagement.resourceGrants.effects.allow')
                : t('permissionManagement.resourceGrants.effects.deny') }}
            </v-chip>
          </td>
          <td>
            <v-chip v-if="g.roleTemplateName" size="x-small" color="primary" variant="tonal" class="mr-1">
              {{ g.roleTemplateName }}
            </v-chip>
            <span v-if="g.permissionCodes.length" class="text-caption">
              {{ t('permissionManagement.resourceGrants.extraPermissionsCount', { count: g.permissionCodes.length }) }}
            </span>
          </td>
          <td class="text-caption">
            <span v-if="g.scheduleEnabled">{{ g.startTime || '00:00' }} - {{ g.endTime || '23:59' }}</span>
            <span v-else>{{ t('permissionManagement.resourceGrants.allDay') }}</span>
            <span v-if="g.expiresAt" class="ml-2 text-warning">
              {{ t('permissionManagement.resourceGrants.expiresUntil', { time: displayBrowserDateTime(g.expiresAt, g.expiresAt) }) }}
            </span>
          </td>
          <td v-if="canManage !== false" class="text-right">
            <v-btn
              icon="mdi-pencil-outline"
              size="x-small"
              variant="text"
              :aria-label="t('common.actions.edit')"
              :title="t('common.actions.edit')"
              @click="openEdit(g)"
            />
            <v-btn
              icon="mdi-delete-outline"
              size="x-small"
              variant="text"
              color="error"
              :aria-label="t('common.actions.delete')"
              :title="t('common.actions.delete')"
              @click="askRemoveGrant(g)"
            />
          </td>
        </tr>
      </tbody>
    </v-table>

    <div v-if="scopeType === 'node' && inheritedGrants.length > 0" class="mt-2">
      <div class="text-subtitle-2 font-weight-medium mb-2">{{ t('permissionManagement.resourceGrants.inheritedTitle') }}</div>
      <v-table density="compact">
        <thead>
          <tr>
            <th>{{ t('permissionManagement.resourceGrants.columns.source') }}</th>
            <th>{{ t('permissionManagement.resourceGrants.columns.principal') }}</th>
            <th>{{ t('permissionManagement.resourceGrants.columns.effect') }}</th>
            <th>{{ t('permissionManagement.resourceGrants.columns.roleOrPermissions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="ig in inheritedGrants" :key="ig.id">
            <td>
              <v-chip size="x-small" variant="outlined">
                {{ ig.scopeType === 'node_group'
                  ? t('permissionManagement.resourceGrants.scopeTypes.nodeGroup')
                  : t('permissionManagement.resourceGrants.scopeTypes.nodeTag') }}
              </v-chip>
              <span class="ml-1">{{ ig.scopeName || ig.scopeId }}</span>
            </td>
            <td>{{ ig.principalName || `#${ig.principalId}` }}</td>
            <td>
              <v-chip size="x-small" :color="ig.effect === 'allow' ? 'success' : 'error'" variant="tonal">
                {{ ig.effect === 'allow'
                  ? t('permissionManagement.resourceGrants.effects.allow')
                  : t('permissionManagement.resourceGrants.effects.denyShort') }}
              </v-chip>
            </td>
            <td>
              <div class="d-flex flex-wrap align-center ga-1 py-1">
                <v-chip v-if="ig.roleTemplateName" size="x-small" color="primary" variant="tonal">
                  {{ ig.roleTemplateName }}
                </v-chip>
                <v-chip
                  v-for="code in visibleInheritedCodes(ig)"
                  :key="code"
                  size="x-small"
                  variant="tonal"
                  :title="code"
                >
                  {{ resolvePermissionLabel(code) }}
                </v-chip>
                <v-chip
                  v-if="ig.permissionCodes.length > MAX_VISIBLE_INHERITED_CHIPS"
                  size="x-small"
                  variant="outlined"
                  color="primary"
                  class="cursor-pointer"
                  data-test="inherited-perm-toggle"
                  @click="toggleInheritedExpand(ig.id)"
                >
                  {{ expandedInherited[ig.id]
                    ? t('permissionManagement.resourceGrants.collapsePermissions')
                    : `+${ig.permissionCodes.length - MAX_VISIBLE_INHERITED_CHIPS}` }}
                </v-chip>
              </div>
            </td>
          </tr>
        </tbody>
      </v-table>
    </div>

    <ResourceGrantEditorDialog
      v-model="editorOpen"
      :scope-type="scopeType"
      :scope-id="scopeId"
      :editing-grant="editingGrant"
      :templates="templates"
      :catalog="catalog"
      @saved="onGrantSaved"
    />

    <v-dialog v-model="confirmOpen" max-width="520">
      <v-card>
        <v-card-title>{{ t('permissionManagement.resourceGrants.revokeConfirmTitle') }}</v-card-title>
        <v-card-text class="d-flex flex-column ga-3">
          <div>{{ t('permissionManagement.resourceGrants.revokeConfirmBody', { name: pendingRemovalLabel }) }}</div>
          <div v-if="pendingRemoval" class="d-flex align-center ga-2 text-caption">
            <v-chip size="x-small">
              {{ pendingRemoval.principalType === 'user'
                ? t('permissionManagement.resourceGrants.principalTypes.user')
                : t('permissionManagement.resourceGrants.principalTypes.permissionGroup') }}
            </v-chip>
            <v-chip size="x-small" :color="pendingRemoval.effect === 'allow' ? 'success' : 'error'" variant="tonal">
              {{ pendingRemoval.effect === 'allow'
                ? t('permissionManagement.resourceGrants.effects.allow')
                : t('permissionManagement.resourceGrants.effects.deny') }}
            </v-chip>
            <span>
              {{ pendingRemoval.roleTemplateName
                || t('permissionManagement.resourceGrants.permissionsCount', { count: pendingRemoval.permissionCodes.length }) }}
            </span>
          </div>
          <v-alert v-if="removalError" type="error" variant="tonal" density="compact">{{ removalError }}</v-alert>
        </v-card-text>
        <v-card-actions class="justify-end">
          <v-btn variant="text" :disabled="removing" @click="confirmOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" :loading="removing" @click="confirmRemoveGrant">
            {{ t('permissionManagement.resourceGrants.revokeConfirmAction') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
