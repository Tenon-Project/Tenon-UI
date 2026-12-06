<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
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

const { t } = useI18n()

const loading = ref(false)
const loadError = ref('')
const grants = ref<ResourceGrantItem[]>([])
const inheritedGrants = ref<ResourceGrantItem[]>([])
const templates = ref<ResourceRoleTemplateItem[]>([])
const catalog = ref<ResourceScopeCatalogItem[]>([])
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

async function loadAll(): Promise<void> {
  const generation = ++loadGeneration
  loadError.value = ''
  grants.value = []
  inheritedGrants.value = []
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
    loadError.value = err instanceof Error ? err.message : '加载访问授权失败'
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
        <div class="text-subtitle-1 font-weight-medium">直接访问授权</div>
        <div class="text-caption text-medium-emphasis">
          支持用户或权限组授权，优先于集群/标签继承；单节点显式拒绝可排除敏感节点。
        </div>
      </div>
      <v-btn v-if="canManage !== false" color="primary" size="small" prepend-icon="mdi-plus" @click="openCreate">
        添加授权
      </v-btn>
    </div>

    <v-progress-linear v-if="loading" indeterminate />

    <v-alert v-if="loadError" type="error" variant="tonal" density="compact">
      <div class="d-flex align-center justify-space-between ga-2">
        <span>{{ loadError }}</span>
        <v-btn size="x-small" variant="text" @click="loadAll">重试</v-btn>
      </div>
    </v-alert>

    <v-table density="comfortable">
      <thead>
        <tr>
          <th>主体</th>
          <th>效果</th>
          <th>角色模板 / 细分权限</th>
          <th>时间约束</th>
          <th v-if="canManage !== false" class="text-right">操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="!loading && grants.length === 0">
          <td :colspan="canManage !== false ? 5 : 4" class="text-center text-medium-emphasis py-4">
            暂无直接授权记录
          </td>
        </tr>
        <tr v-for="g in grants" :key="g.id">
          <td>
            <v-chip size="x-small" class="mr-1">{{ g.principalType === 'user' ? '用户' : '权限组' }}</v-chip>
            <span>{{ g.principalName || `#${g.principalId}` }}</span>
          </td>
          <td>
            <v-chip size="x-small" :color="g.effect === 'allow' ? 'success' : 'error'" variant="tonal">
              {{ g.effect === 'allow' ? '允许' : '显式拒绝' }}
            </v-chip>
          </td>
          <td>
            <v-chip v-if="g.roleTemplateName" size="x-small" color="primary" variant="tonal" class="mr-1">
              {{ g.roleTemplateName }}
            </v-chip>
            <span v-if="g.permissionCodes.length" class="text-caption">
              +{{ g.permissionCodes.length }} 项细分权限
            </span>
          </td>
          <td class="text-caption">
            <span v-if="g.scheduleEnabled">{{ g.startTime || '00:00' }} - {{ g.endTime || '23:59' }}</span>
            <span v-else>全时段</span>
            <span v-if="g.expiresAt" class="ml-2 text-warning">至 {{ g.expiresAt.slice(0, 16) }}</span>
          </td>
          <td v-if="canManage !== false" class="text-right">
            <v-btn icon="mdi-pencil-outline" size="x-small" variant="text" @click="openEdit(g)" />
            <v-btn icon="mdi-delete-outline" size="x-small" variant="text" color="error" @click="askRemoveGrant(g)" />
          </td>
        </tr>
      </tbody>
    </v-table>

    <div v-if="scopeType === 'node' && inheritedGrants.length > 0" class="mt-2">
      <div class="text-subtitle-2 font-weight-medium mb-2">继承来源（来自所属集群 / 标签，只读）</div>
      <v-table density="compact">
        <thead>
          <tr>
            <th>来源</th>
            <th>主体</th>
            <th>效果</th>
            <th>角色 / 权限</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="ig in inheritedGrants" :key="ig.id">
            <td>
              <v-chip size="x-small" variant="outlined">{{ ig.scopeType === 'node_group' ? '集群' : '标签' }}</v-chip>
              <span class="ml-1">{{ ig.scopeName || ig.scopeId }}</span>
            </td>
            <td>{{ ig.principalName || `#${ig.principalId}` }}</td>
            <td>
              <v-chip size="x-small" :color="ig.effect === 'allow' ? 'success' : 'error'" variant="tonal">
                {{ ig.effect === 'allow' ? '允许' : '拒绝' }}
              </v-chip>
            </td>
            <td class="text-caption">{{ ig.roleTemplateName || ig.permissionCodes.join(', ') }}</td>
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
            <v-chip size="x-small">{{ pendingRemoval.principalType === 'user' ? '用户' : '权限组' }}</v-chip>
            <v-chip size="x-small" :color="pendingRemoval.effect === 'allow' ? 'success' : 'error'" variant="tonal">
              {{ pendingRemoval.effect === 'allow' ? '允许' : '显式拒绝' }}
            </v-chip>
            <span>{{ pendingRemoval.roleTemplateName || `${pendingRemoval.permissionCodes.length} 项细分权限` }}</span>
          </div>
          <v-alert v-if="removalError" type="error" variant="tonal" density="compact">{{ removalError }}</v-alert>
        </v-card-text>
        <v-card-actions class="justify-end">
          <v-btn variant="text" :disabled="removing" @click="confirmOpen = false">取消</v-btn>
          <v-btn color="error" :loading="removing" @click="confirmRemoveGrant">
            {{ t('permissionManagement.resourceGrants.revokeConfirmAction') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
