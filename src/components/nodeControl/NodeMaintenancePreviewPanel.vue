<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import message from '@/scripts/utils/message'
import {
  cancelNodeMaintenancePreviewApi,
  createDockerMaintenancePreviewApi,
  createPackageCacheMaintenancePreviewApi,
  executeDockerMaintenancePreviewApi,
  executePackageCacheMaintenancePreviewApi,
  getDockerMaintenancePreviewApi,
  getPackageCacheMaintenancePreviewApi,
  type NodeMaintenancePreview,
  type NodeMaintenancePreviewKind,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string; online: boolean; initialPreviewId?: string; dockerEnabled: boolean; packageCacheEnabled: boolean }>()

const preview = ref<NodeMaintenancePreview | null>(null)
const selectedResourceIds = ref<string[]>([])
const allowVolumeDeletion = ref(false)
const loading = shallowRef(false)
const submitting = shallowRef(false)
const eligibleItems = computed(() => (preview.value?.items || []).filter(item => item.selectable && !item.protected))
const estimatedReclaimableBytes = computed(() => preview.value?.snapshot?.estimated_reclaimable_bytes || 0)
const actualFreedBytes = computed(() => {
  const value = preview.value?.execution_result?.actual_freed_bytes
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
})
const executionItems = computed(() => {
  const value = preview.value?.execution_result?.items
  if (!Array.isArray(value)) return []
  return value.flatMap((item): Array<{ resource_type: string; resource_id: string; status: string; reason: string }> => {
    if (!item || typeof item !== 'object') return []
    const row = item as Record<string, unknown>
    if (typeof row.resource_type !== 'string' || typeof row.resource_id !== 'string' || typeof row.status !== 'string') return []
    return [{ resource_type: row.resource_type, resource_id: row.resource_id, status: row.status, reason: typeof row.reason === 'string' ? row.reason : '' }]
  })
})
const previewEnabled = computed(() => preview.value?.kind === 'docker' ? props.dockerEnabled : props.packageCacheEnabled)
const canExecute = computed(() => previewEnabled.value && preview.value?.status === 'ready' && selectedResourceIds.value.length > 0)
const canCancel = computed(() => ['requested', 'ready', 'waiting_approval'].includes(preview.value?.status || ''))
const hasDefaultProtectedVolumes = computed(() => preview.value?.kind === 'docker' && preview.value.items.some(item => item.resource_type === 'volume' && item.protected && item.protection_reason === 'volume_default'))

function canSelectItem(item: NodeMaintenancePreview['items'][number]) {
  return (item.selectable && !item.protected)
    || (allowVolumeDeletion.value && item.resource_type === 'volume' && item.protected && item.protection_reason === 'volume_default')
}

watch(allowVolumeDeletion, enabled => {
  if (!enabled) {
    selectedResourceIds.value = selectedResourceIds.value.filter(id => preview.value?.items.some(item => item.resource_id === id && item.resource_type !== 'volume'))
  }
})

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data
    ? (data as { data?: T }).data || null
    : data as T || null
}

function previewApi(kind: NodeMaintenancePreviewKind, previewId?: string) {
  if (kind === 'docker') {
    return previewId ? getDockerMaintenancePreviewApi(props.nodeUuid, previewId) : createDockerMaintenancePreviewApi(props.nodeUuid, crypto.randomUUID())
  }
  return previewId ? getPackageCacheMaintenancePreviewApi(props.nodeUuid, previewId) : createPackageCacheMaintenancePreviewApi(props.nodeUuid, crypto.randomUUID())
}

async function start(kind: NodeMaintenancePreviewKind) {
  if (!props.nodeUuid || !props.online || !(kind === 'docker' ? props.dockerEnabled : props.packageCacheEnabled)) return
  loading.value = true
  try {
    const data = dataOf<{ preview_id: string }>(await previewApi(kind))
    if (!data?.preview_id) throw new Error('维护预览响应无效')
    preview.value = {
      preview_id: data.preview_id, node_uuid: props.nodeUuid, kind, status: 'requested', snapshot: {}, snapshot_sha256: '',
      expires_at: '', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null, items: [],
    }
    selectedResourceIds.value = []
    allowVolumeDeletion.value = false
    message.showSuccess(null, '已请求只读维护预览，可稍后刷新结果')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '维护预览请求失败')
  } finally {
    loading.value = false
  }
}

async function refresh() {
  if (!preview.value || !props.nodeUuid) return
  loading.value = true
  try {
    const data = dataOf<NodeMaintenancePreview>(await previewApi(preview.value.kind, preview.value.preview_id))
    if (!data) throw new Error('维护预览详情无效')
    preview.value = data
    selectedResourceIds.value = data.selected_resource_ids?.length
      ? data.selected_resource_ids.filter(id => data.items.some(item => item.resource_id === id && canSelectItem(item)))
      : selectedResourceIds.value.filter(id => data.items.some(item => item.resource_id === id && canSelectItem(item)))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取维护预览')
  } finally {
    loading.value = false
  }
}

async function loadInitialPreview(previewId: string) {
  if (!props.nodeUuid || !previewId || preview.value?.preview_id === previewId) return
  loading.value = true
  try {
    for (const kind of ['docker', 'package-cache'] as const) {
      try {
        const data = dataOf<NodeMaintenancePreview>(await previewApi(kind, previewId))
        if (!data || data.node_uuid !== props.nodeUuid || data.preview_id !== previewId) continue
        preview.value = data
        selectedResourceIds.value = data.selected_resource_ids?.filter(id => data.items.some(item => item.resource_id === id && canSelectItem(item))) || []
        allowVolumeDeletion.value = false
        return
      } catch (error: any) {
        if (error?.response?.status && error.response.status !== 404) throw error
      }
    }
    message.showError(null, '维护预览不存在、已过期或不属于当前节点')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取维护预览')
  } finally {
    loading.value = false
  }
}

watch(() => [props.nodeUuid, props.initialPreviewId] as const, ([, previewId]) => {
  if (previewId) void loadInitialPreview(previewId)
}, { immediate: true })

async function submitExecution() {
  const current = preview.value
  if (!current || !canExecute.value) return
  submitting.value = true
  try {
    const request = { snapshot_sha256: current.snapshot_sha256, resource_ids: selectedResourceIds.value, allow_volume_deletion: allowVolumeDeletion.value, idempotency_key: crypto.randomUUID() }
    const response = current.kind === 'docker'
      ? await executeDockerMaintenancePreviewApi(props.nodeUuid, current.preview_id, request)
      : await executePackageCacheMaintenancePreviewApi(props.nodeUuid, current.preview_id, request)
    const result = dataOf<{ status?: string }>(response)
    message.showSuccess(null, result?.status === 'waiting_approval' ? '冻结的清理范围已进入审批' : '维护执行已提交')
    await refresh()
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '维护执行提交失败')
  } finally {
    submitting.value = false
  }
}

async function cancel() {
  if (!preview.value || !canCancel.value) return
  submitting.value = true
  try {
    const result = dataOf<{ status?: string }>(await cancelNodeMaintenancePreviewApi(props.nodeUuid, preview.value.kind, preview.value.preview_id, crypto.randomUUID()))
    if (result?.status) preview.value = { ...preview.value, status: result.status }
    message.showSuccess(null, '维护预览已取消')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '维护预览取消失败')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <v-card class="node-maintenance-preview" variant="tonal">
    <v-card-title class="text-subtitle-1">
      <v-icon icon="mdi-broom" size="18" color="primary" />
      <span>{{ $t('node.control.systemMaintenance.diskCleanup') }}</span>
    </v-card-title>
    <v-card-text class="node-maintenance-preview__body">
      <div class="node-maintenance-preview__actions">
        <v-btn v-if="dockerEnabled" v-permission="'node.maintenance.manage'" data-testid="docker-preview-start" size="small" color="primary" prepend-icon="mdi-docker" :disabled="!online" :loading="loading" @click="start('docker')">扫描 Docker 空间</v-btn>
        <v-btn v-if="packageCacheEnabled" v-permission="'node.maintenance.manage'" data-testid="package-cache-preview-start" size="small" variant="tonal" prepend-icon="mdi-package-variant" :disabled="!online" :loading="loading" @click="start('package-cache')">扫描包缓存</v-btn>
        <v-btn v-if="preview" size="small" variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">刷新预览</v-btn>
      </div>
      <v-alert v-if="!online" density="compact" type="warning" variant="tonal">节点离线，不能扫描可回收空间。</v-alert>
      <template v-else-if="preview">
        <v-alert v-if="preview.error_message" density="compact" type="error" variant="tonal">{{ preview.error_message }}</v-alert>
        <div class="node-maintenance-preview__meta">状态：{{ preview.status }}；预计可释放：{{ estimatedReclaimableBytes }} B</div>
        <v-alert v-if="actualFreedBytes !== null" :type="preview.status === 'executed' ? 'success' : 'info'" density="compact" variant="tonal">实际释放：{{ actualFreedBytes }} B<span v-if="preview.execution_result.before_reclaimable_bytes !== undefined">；执行前可回收：{{ preview.execution_result.before_reclaimable_bytes }} B</span><span v-if="preview.execution_result.after_reclaimable_bytes !== undefined">；执行后可回收：{{ preview.execution_result.after_reclaimable_bytes }} B</span></v-alert>
        <v-alert v-if="preview.status === 'waiting_approval'" density="compact" type="warning" variant="tonal">范围已冻结，正在等待审批。审批编号：{{ preview.approval_request_id || '待生成' }}</v-alert>
        <v-list v-if="preview.items.length" density="compact" class="node-maintenance-preview__items">
          <v-list-item v-for="item in preview.items" :key="`${item.resource_type}:${item.resource_id}`">
            <template #prepend>
              <v-checkbox
                v-if="previewEnabled && canSelectItem(item)"
                v-model="selectedResourceIds"
                :value="item.resource_id"
                density="compact"
                hide-details
              />
            </template>
            <v-list-item-title>{{ item.resource_type }}: {{ item.resource_id }}</v-list-item-title>
            <v-list-item-subtitle>预计 {{ item.reclaimable_bytes }} B<span v-if="item.protected">；受保护：{{ item.protection_reason || '策略命中' }}</span></v-list-item-subtitle>
          </v-list-item>
        </v-list>
        <v-alert v-else-if="preview.status === 'ready'" density="compact" type="info" variant="tonal">未发现可安全清理的资源。</v-alert>
        <v-checkbox v-if="previewEnabled && hasDefaultProtectedVolumes" v-permission="'node.maintenance.manage'" v-model="allowVolumeDeletion" label="允许删除未使用数据卷（需要两人审批）" density="compact" hide-details />
        <v-list v-if="executionItems.length" density="compact" class="node-maintenance-preview__items">
          <v-list-item v-for="item in executionItems" :key="`execution:${item.resource_type}:${item.resource_id}`" :title="`${item.resource_type}: ${item.resource_id}`" :subtitle="`${item.status}${item.reason ? `：${item.reason}` : ''}`" />
        </v-list>
        <div class="node-maintenance-preview__actions">
          <v-btn v-if="previewEnabled" v-permission="'node.maintenance.manage'" data-testid="maintenance-preview-execute" color="warning" :disabled="!canExecute" :loading="submitting" @click="submitExecution">提交冻结范围并申请审批</v-btn>
          <v-btn v-if="canCancel" v-permission="'node.maintenance.manage'" data-testid="maintenance-preview-cancel" variant="text" :loading="submitting" @click="cancel">取消预览</v-btn>
        </div>
      </template>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-maintenance-preview__body { display: grid; gap: 12px; }
.node-maintenance-preview__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.node-maintenance-preview__meta { color: rgba(var(--v-theme-on-surface), .62); font-size: 12px; }
.node-maintenance-preview__items { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }
</style>
