<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import message from '@/scripts/utils/message'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import { hasPermission } from '@/shared/session/user'
import {
  createMaintenanceProtectionRuleApi,
  deleteMaintenanceProtectionRuleApi,
  listMaintenanceProtectionRulesApi,
  updateMaintenanceProtectionRuleApi,
  type MaintenanceProtectionRule,
  type MaintenanceProtectionRuleWrite,
} from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string }>()

const rules = ref<MaintenanceProtectionRule[]>([])
const loading = shallowRef(false)
const saving = shallowRef(false)
const dialogOpen = shallowRef(false)
const editingRuleId = shallowRef<number | null>(null)
const scope = shallowRef<'global' | 'node'>('node')
const resourceType = shallowRef<MaintenanceProtectionRuleWrite['resource_type']>('image')
const selectorJson = shallowRef('{\n  "labels": {\n    "tenon.managed": "true"\n  }\n}')
const enabled = shallowRef(true)
const formTitle = computed(() => editingRuleId.value === null ? '新建保护规则' : '编辑保护规则')
const canManageGlobal = computed(() => hasPermission('node.maintenance.protection.manage'))
const scopeOptions = computed(() => [
  { title: '当前节点', value: 'node' },
  ...(canManageGlobal.value ? [{ title: '全局', value: 'global' }] : []),
])

function canEdit(rule: MaintenanceProtectionRule) {
  return rule.scope !== 'global' || canManageGlobal.value
}

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data ? (data as { data?: T }).data || null : data as T || null
}

function resetForm(rule?: MaintenanceProtectionRule) {
  editingRuleId.value = rule?.rule_id ?? null
  scope.value = rule?.scope ?? 'node'
  resourceType.value = rule?.resource_type ?? 'image'
  selectorJson.value = JSON.stringify(rule?.selector ?? { labels: { 'tenon.managed': 'true' } }, null, 2)
  enabled.value = rule?.enabled ?? true
}

async function refresh() {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    rules.value = dataOf<{ items?: MaintenanceProtectionRule[] }>(await listMaintenanceProtectionRulesApi(props.nodeUuid))?.items || []
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '无法读取维护保护规则')
  } finally {
    loading.value = false
  }
}

function openCreate() {
  resetForm()
  dialogOpen.value = true
}

function openEdit(rule: MaintenanceProtectionRule) {
  resetForm(rule)
  dialogOpen.value = true
}

async function save() {
  if (!props.nodeUuid) return
  let selector: MaintenanceProtectionRuleWrite['selector']
  try {
    const parsed = JSON.parse(selectorJson.value)
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('selector')
    selector = parsed as MaintenanceProtectionRuleWrite['selector']
  } catch {
    message.showError(null, '保护选择器必须是 JSON 对象')
    return
  }
  saving.value = true
  try {
    const payload: MaintenanceProtectionRuleWrite = { scope: scope.value, resource_type: resourceType.value, selector, enabled: enabled.value }
    const response = editingRuleId.value === null
      ? await createMaintenanceProtectionRuleApi(props.nodeUuid, payload)
      : await updateMaintenanceProtectionRuleApi(props.nodeUuid, editingRuleId.value, payload)
    const rule = dataOf<MaintenanceProtectionRule>(response)
    if (rule) rules.value = [...rules.value.filter(item => item.rule_id !== rule.rule_id), rule].sort((left, right) => left.rule_id - right.rule_id)
    dialogOpen.value = false
    message.showSuccess(null, '维护保护规则已保存')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '保存维护保护规则失败')
  } finally {
    saving.value = false
  }
}

async function remove(rule: MaintenanceProtectionRule) {
  if (!props.nodeUuid) return
  saving.value = true
  try {
    await deleteMaintenanceProtectionRuleApi(props.nodeUuid, rule.rule_id)
    rules.value = rules.value.filter(item => item.rule_id !== rule.rule_id)
    message.showSuccess(null, '维护保护规则已删除')
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || '删除维护保护规则失败')
  } finally {
    saving.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <v-card class="maintenance-protection-rules" variant="tonal">
    <v-card-title class="text-subtitle-1">
      <v-icon icon="mdi-shield-lock-outline" size="18" color="primary" />
      <span>维护保护规则</span>
    </v-card-title>
    <v-card-text class="maintenance-protection-rules__body">
      <div class="maintenance-protection-rules__actions">
        <v-btn data-testid="maintenance-protection-create" size="small" color="primary" prepend-icon="mdi-plus" @click="openCreate">新增规则</v-btn>
        <v-btn size="small" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">刷新</v-btn>
      </div>
      <v-list v-if="rules.length" density="compact">
        <v-list-item v-for="rule in rules" :key="rule.rule_id" :title="`${rule.scope === 'global' ? '全局' : '节点'} · ${rule.resource_type}`" :subtitle="JSON.stringify(rule.selector)">
          <template #append>
            <v-chip :color="rule.enabled ? 'success' : 'default'" size="small">{{ rule.enabled ? '已启用' : '已停用' }}</v-chip>
            <v-btn v-if="canEdit(rule)" icon="mdi-pencil" size="small" variant="text" title="编辑规则" @click="openEdit(rule)" />
            <v-btn v-if="canEdit(rule)" icon="mdi-delete" color="error" aria-label="删除规则" size="small" variant="text" title="删除规则" :loading="saving" @click="remove(rule)" />
          </template>
        </v-list-item>
      </v-list>
      <v-alert v-else density="compact" type="info" variant="tonal">暂无自定义保护规则（运行中容器及被引用资源默认受保护）</v-alert>
    </v-card-text>
  </v-card>
  <v-dialog v-model="dialogOpen" max-width="620">
    <v-card>
      <v-card-title class="text-subtitle-1">{{ formTitle }}</v-card-title>
      <v-card-text class="maintenance-protection-rules__form">
        <v-select v-model="scope" label="作用域" :items="scopeOptions" />
        <v-select v-model="resourceType" label="资源类型" :items="['image', 'container', 'network', 'volume', 'build_cache', 'package_cache']" />
        <CodeEditor v-model="selectorJson" language="json" schema-id="maintenance-selector" label="结构化选择器" :height="180" />
        <v-checkbox v-model="enabled" label="启用规则" hide-details />
      </v-card-text>
      <v-card-actions><v-spacer /><v-btn variant="text" @click="dialogOpen = false">取消</v-btn><v-btn color="primary" :loading="saving" @click="save">保存</v-btn></v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.maintenance-protection-rules__body, .maintenance-protection-rules__form { display: grid; gap: 12px; }
.maintenance-protection-rules__actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
