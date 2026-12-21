<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { hasPermission } from '@/shared/session/user'
import {
  createMaintenanceProtectionRuleApi,
  deleteMaintenanceProtectionRuleApi,
  listMaintenanceProtectionRulesApi,
  updateMaintenanceProtectionRuleApi,
  type MaintenanceProtectionRule,
  type MaintenanceProtectionRuleWrite,
} from '@/shared/api/node_manager'

interface LabelRow {
  key: string
  value: string
}

const props = withDefaults(defineProps<{ nodeUuid: string; nodeOnly?: boolean }>(), { nodeOnly: false })
const { t } = useI18n()
const router = useRouter()

const rules = ref<MaintenanceProtectionRule[]>([])
const loading = shallowRef(false)
const saving = shallowRef(false)
const dialogOpen = shallowRef(false)
const deleteDialogOpen = shallowRef(false)
const deletingRule = ref<MaintenanceProtectionRule | null>(null)
const editingRuleId = shallowRef<number | null>(null)
const scope = shallowRef<'global' | 'node'>('node')
const resourceType = shallowRef<MaintenanceProtectionRuleWrite['resource_type']>('image')
const labelRows = ref<LabelRow[]>([{ key: 'tenon.managed', value: 'true' }])
const resourceIds = ref<string[]>([])
const enabled = shallowRef(true)

const resourceTypeOptions: MaintenanceProtectionRuleWrite['resource_type'][] = [
  'image',
  'container',
  'network',
  'volume',
  'build_cache',
  'package_cache',
]

const formTitle = computed(() => (
  editingRuleId.value === null
    ? t('node.control.systemMaintenance.protection.createTitle')
    : t('node.control.systemMaintenance.protection.editTitle')
))
const canManageGlobal = computed(() => !props.nodeOnly && hasPermission('node.maintenance.protection.manage'))
const scopeOptions = computed(() => [
  { title: t('node.control.systemMaintenance.protection.scopeNode'), value: 'node' },
  ...(canManageGlobal.value ? [{ title: t('node.control.systemMaintenance.protection.scopeGlobal'), value: 'global' }] : []),
])

function canEdit(rule: MaintenanceProtectionRule) {
  return rule.scope !== 'global' || canManageGlobal.value
}

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data ? (data as { data?: T }).data || null : data as T || null
}

function formatRuleSummary(rule: MaintenanceProtectionRule): string {
  const parts: string[] = []
  const labels = rule.selector?.labels
  if (labels && typeof labels === 'object') {
    const pairs = Object.entries(labels).map(([k, v]) => `${k}=${v}`).join(', ')
    if (pairs) parts.push(t('node.control.systemMaintenance.protection.summaryLabels', { pairs }))
  }
  const ids = rule.selector?.resource_ids
  if (Array.isArray(ids) && ids.length) {
    parts.push(t('node.control.systemMaintenance.protection.summaryResourceIds', { ids: ids.join(', ') }))
  }
  return parts.join(' · ') || t('node.control.systemMaintenance.protection.summaryEmpty')
}

function resetForm(rule?: MaintenanceProtectionRule) {
  editingRuleId.value = rule?.rule_id ?? null
  scope.value = rule?.scope ?? 'node'
  resourceType.value = rule?.resource_type ?? 'image'
  const entries = Object.entries(rule?.selector?.labels || {})
  labelRows.value = entries.length
    ? entries.map(([key, value]) => ({ key, value: String(value ?? '') }))
    : (rule ? [{ key: '', value: '' }] : [{ key: 'tenon.managed', value: 'true' }])
  resourceIds.value = Array.isArray(rule?.selector?.resource_ids) ? [...rule.selector.resource_ids] : []
  enabled.value = rule?.enabled ?? true
}

function addLabelRow() {
  labelRows.value.push({ key: '', value: '' })
}

function removeLabelRow(index: number) {
  labelRows.value.splice(index, 1)
  if (!labelRows.value.length) {
    labelRows.value.push({ key: '', value: '' })
  }
}

async function refresh() {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    rules.value = dataOf<{ items?: MaintenanceProtectionRule[] }>(await listMaintenanceProtectionRulesApi(props.nodeUuid))?.items || []
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.protection.loadFailed'))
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

function openGlobalPolicies() {
  void router?.push({ path: '/node_manager/cluster_maintenance', query: { tab: 'policies' } })
}

async function save() {
  if (!props.nodeUuid) return
  const labels: Record<string, string> = {}
  for (const row of labelRows.value) {
    if (row.key.trim()) labels[row.key.trim()] = row.value.trim()
  }
  const cleanIds = resourceIds.value.map((id) => String(id).trim()).filter(Boolean)
  if (!Object.keys(labels).length && !cleanIds.length) {
    message.showError(null, t('node.control.systemMaintenance.protection.selectorRequired'))
    return
  }
  const selector: MaintenanceProtectionRuleWrite['selector'] = {
    ...(Object.keys(labels).length ? { labels } : {}),
    ...(cleanIds.length ? { resource_ids: cleanIds } : {}),
  }

  saving.value = true
  try {
    const payload: MaintenanceProtectionRuleWrite = {
      scope: scope.value,
      resource_type: resourceType.value,
      selector,
      enabled: enabled.value,
    }
    const response = editingRuleId.value === null
      ? await createMaintenanceProtectionRuleApi(props.nodeUuid, payload)
      : await updateMaintenanceProtectionRuleApi(props.nodeUuid, editingRuleId.value, payload)
    const rule = dataOf<MaintenanceProtectionRule>(response)
    if (rule) rules.value = [...rules.value.filter(item => item.rule_id !== rule.rule_id), rule].sort((left, right) => left.rule_id - right.rule_id)
    dialogOpen.value = false
    message.showSuccess(null, t('node.control.systemMaintenance.protection.saved'))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.protection.saveFailed'))
  } finally {
    saving.value = false
  }
}

function promptRemove(rule: MaintenanceProtectionRule) {
  deletingRule.value = rule
  deleteDialogOpen.value = true
}

async function confirmRemove() {
  if (!props.nodeUuid || !deletingRule.value) return
  saving.value = true
  try {
    await deleteMaintenanceProtectionRuleApi(props.nodeUuid, deletingRule.value.rule_id)
    rules.value = rules.value.filter(item => item.rule_id !== deletingRule.value?.rule_id)
    deleteDialogOpen.value = false
    deletingRule.value = null
    message.showSuccess(null, t('node.control.systemMaintenance.protection.deleted'))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.systemMaintenance.protection.deleteFailed'))
  } finally {
    saving.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <v-card class="maintenance-protection-rules" variant="tonal">
    <v-card-title class="text-subtitle-1 d-flex align-center justify-space-between flex-wrap ga-2">
      <div class="d-flex align-center ga-2">
        <v-icon icon="mdi-shield-lock-outline" size="18" color="primary" />
        <span>{{ $t('node.control.systemMaintenance.protection.title') }}</span>
      </div>
      <v-btn
        data-testid="manage-global-policies-link"
        size="x-small"
        variant="text"
        color="primary"
        @click="openGlobalPolicies"
      >
        {{ $t('node.control.systemMaintenance.protection.manageGlobal') }}
      </v-btn>
    </v-card-title>
    <v-card-text class="maintenance-protection-rules__body">
      <div class="maintenance-protection-rules__actions">
        <v-btn data-testid="maintenance-protection-create" size="small" color="primary" prepend-icon="mdi-plus" @click="openCreate">
          {{ $t('node.control.systemMaintenance.protection.create') }}
        </v-btn>
        <v-btn size="small" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">
          {{ $t('common.actions.refresh') }}
        </v-btn>
      </div>
      <v-list v-if="rules.length" density="compact">
        <v-list-item v-for="rule in rules" :key="rule.rule_id" :title="rule.resource_type" :subtitle="formatRuleSummary(rule)">
          <template #prepend>
            <v-chip
              size="x-small"
              variant="tonal"
              :color="rule.scope === 'global' ? 'secondary' : 'primary'"
              class="mr-2"
            >
              {{
                rule.scope === 'global'
                  ? $t('node.control.systemMaintenance.protection.badgeGlobal')
                  : $t('node.control.systemMaintenance.protection.badgeNode')
              }}
            </v-chip>
          </template>
          <template #append>
            <v-chip :color="rule.enabled ? 'success' : 'default'" size="x-small" variant="tonal" class="mr-1">
              {{ rule.enabled ? $t('node.control.systemMaintenance.protection.statusEnabled') : $t('node.control.systemMaintenance.protection.statusDisabled') }}
            </v-chip>
            <v-btn
              v-if="canEdit(rule)"
              icon="mdi-pencil"
              size="small"
              variant="text"
              :title="$t('node.control.systemMaintenance.protection.editTitle')"
              @click="openEdit(rule)"
            />
            <v-btn
              v-if="canEdit(rule)"
              icon="mdi-delete"
              color="error"
              :aria-label="$t('node.control.systemMaintenance.protection.deleteTitle')"
              size="small"
              variant="text"
              :title="$t('node.control.systemMaintenance.protection.deleteTitle')"
              :loading="saving"
              @click="promptRemove(rule)"
            />
          </template>
        </v-list-item>
      </v-list>
      <v-alert v-else density="compact" type="info" variant="tonal">
        {{ $t('node.control.systemMaintenance.protection.empty') }}
      </v-alert>
    </v-card-text>
  </v-card>

  <v-dialog v-model="dialogOpen" max-width="620">
    <v-card>
      <v-card-title class="text-subtitle-1">{{ formTitle }}</v-card-title>
      <v-card-text class="maintenance-protection-rules__form">
        <v-select
          v-model="scope"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.systemMaintenance.protection.scope')"
          :items="scopeOptions"
        />
        <v-select
          v-model="resourceType"
          density="compact"
          variant="outlined"
          hide-details
          :label="$t('node.control.systemMaintenance.protection.resourceType')"
          :items="resourceTypeOptions"
        />

        <div class="d-flex flex-column ga-2">
          <div class="d-flex align-center justify-space-between">
            <span class="text-caption font-weight-bold">{{ $t('node.control.systemMaintenance.protection.labelsSection') }}</span>
            <v-btn size="x-small" variant="tonal" prepend-icon="mdi-plus" @click="addLabelRow">
              {{ $t('node.control.systemMaintenance.protection.addLabel') }}
            </v-btn>
          </div>
          <div v-for="(row, idx) in labelRows" :key="idx" class="protection-kv-row">
            <v-text-field
              v-model="row.key"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.systemMaintenance.protection.labelKey')"
            />
            <v-text-field
              v-model="row.value"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.systemMaintenance.protection.labelValue')"
            />
            <v-btn icon="mdi-close" size="x-small" variant="text" @click="removeLabelRow(idx)" />
          </div>
        </div>

        <v-combobox
          v-model="resourceIds"
          multiple
          chips
          closable-chips
          density="compact"
          variant="outlined"
          :label="$t('node.control.systemMaintenance.protection.resourceIds')"
          :hint="$t('node.control.systemMaintenance.protection.resourceIdsHint')"
          persistent-hint
        />

        <v-checkbox
          v-model="enabled"
          density="compact"
          :label="$t('node.control.systemMaintenance.protection.enabled')"
          hide-details
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="dialogOpen = false">{{ $t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" :loading="saving" @click="save">{{ $t('common.actions.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="deleteDialogOpen" max-width="440">
    <v-card data-testid="protection-delete-confirm-dialog">
      <v-card-title>{{ $t('node.control.systemMaintenance.protection.deleteTitle') }}</v-card-title>
      <v-card-text>
        {{ $t('node.control.systemMaintenance.protection.deleteConfirm', { resource: deletingRule?.resource_type || '' }) }}
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="deleteDialogOpen = false">{{ $t('common.actions.cancel') }}</v-btn>
        <v-btn color="error" variant="flat" :loading="saving" @click="confirmRemove">{{ $t('common.actions.delete') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.maintenance-protection-rules__body, .maintenance-protection-rules__form { display: grid; gap: 12px; }
.maintenance-protection-rules__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.protection-kv-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; gap: 8px; align-items: center; }
</style>
