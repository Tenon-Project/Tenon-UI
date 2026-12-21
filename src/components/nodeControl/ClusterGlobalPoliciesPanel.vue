<script setup lang="ts">
import { computed, onMounted, reactive, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { hasPermission } from '@/shared/session/user'
import nodeGroupApi from '@/shared/api/node_group'
import nodeManager, {
  createMaintenanceProtectionRuleApi,
  createNodeVulnerabilitySourceApi,
  createPatchBaselineApi,
  deleteMaintenanceProtectionRuleApi,
  getPatchPostureApi,
  listMaintenanceProtectionRulesApi,
  listNodeVulnerabilitySourcesApi,
  listPatchBaselinesApi,
  updateMaintenanceProtectionRuleApi,
  updateNodeVulnerabilitySourceApi,
  type MaintenanceProtectionRule,
  type MaintenanceProtectionRuleWrite,
  type NodePatchPosture,
  type NodeVulnerabilitySource,
  type PatchBaseline,
  type PatchBaselineRule,
} from '@/shared/api/node_manager'

const { t } = useI18n()

const loading = shallowRef(false)
const baselines = ref<PatchBaseline[]>([])
const posture = ref<NodePatchPosture | null>(null)
const sources = ref<NodeVulnerabilitySource[]>([])
const globalProtectionRules = ref<MaintenanceProtectionRule[]>([])
const anchorNodeUuid = shallowRef('')
const groupOptions = ref<Array<{ title: string; value: number }>>([])

const canManageBaselines = computed(() => hasPermission('node.patch.manage'))
const canManageSources = computed(() => hasPermission('node.vulnerability.source.manage'))
const canManageGlobalProtection = computed(() => hasPermission('node.maintenance.protection.manage'))

// Structured Patch Baseline creation dialog
interface PackageRuleRow {
  name: string
  version: string
  source: string
}

const baselineDialogOpen = shallowRef(false)
const savingBaseline = shallowRef(false)
const baselineForm = reactive({
  name: '',
  description: '',
  platform: '',
  package_manager: '',
  target_group_ids: [] as number[],
  required_tags: [] as string[],
  required_packages: [{ name: '', version: '', source: '' }] as PackageRuleRow[],
  prohibited_packages: [] as string[],
  minimum_kernel_version: '',
  minimum_agent_version: '',
  os_support_ends_at: '',
  maintenance_grace_until: '',
  enabled: true,
})

const platformOptions = ['linux', 'windows', 'macos']
const packageManagerOptions = ['apt-get', 'apt', 'dnf', 'yum', 'zypper', 'pacman', 'apk', 'brew', 'winget']
const providerTypeOptions = ['osv', 'nvd', 'trivy', 'grype', 'custom']
const resourceTypeOptions: MaintenanceProtectionRuleWrite['resource_type'][] = [
  'image',
  'container',
  'network',
  'volume',
  'build_cache',
  'package_cache',
]

// Structured Vulnerability Source dialog
const sourceDialogOpen = shallowRef(false)
const savingSource = shallowRef(false)
const editingSourceId = shallowRef('')
const editingSourceExtraConfig = ref<Record<string, unknown>>({})
const sourceForm = reactive({
  name: '',
  provider_id: 'osv',
  base_url: '',
  auth_header: '',
  auth_token: '',
  sync_interval_minutes: 60,
  enabled: true,
})

// Structured Global Maintenance Protection Rules dialog
interface LabelRow {
  key: string
  value: string
}

const protectionDialogOpen = shallowRef(false)
const savingProtection = shallowRef(false)
const editingRuleId = shallowRef<number | null>(null)
const deleteRuleDialogOpen = shallowRef(false)
const deletingRule = ref<MaintenanceProtectionRule | null>(null)
const protectionForm = reactive({
  resource_type: 'image' as MaintenanceProtectionRuleWrite['resource_type'],
  labelRows: [{ key: 'tenon.managed', value: 'true' }] as LabelRow[],
  resourceIds: [] as string[],
  enabled: true,
})

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data
    ? (data as { data?: T }).data || null
    : (data as T) || null
}

function resetBaselineForm() {
  baselineForm.name = ''
  baselineForm.description = ''
  baselineForm.platform = ''
  baselineForm.package_manager = ''
  baselineForm.target_group_ids = []
  baselineForm.required_tags = []
  baselineForm.required_packages = [{ name: '', version: '', source: '' }]
  baselineForm.prohibited_packages = []
  baselineForm.minimum_kernel_version = ''
  baselineForm.minimum_agent_version = ''
  baselineForm.os_support_ends_at = ''
  baselineForm.maintenance_grace_until = ''
  baselineForm.enabled = true
}

function openBaselineDialog() {
  resetBaselineForm()
  baselineDialogOpen.value = true
}

function addRequiredPackageRow() {
  baselineForm.required_packages.push({ name: '', version: '', source: '' })
}

function removeRequiredPackageRow(index: number) {
  baselineForm.required_packages.splice(index, 1)
  if (!baselineForm.required_packages.length) {
    baselineForm.required_packages.push({ name: '', version: '', source: '' })
  }
}

async function refresh() {
  loading.value = true
  try {
    const [baseRes, postureRes, sourceRes, groupRes, nodeRes] = await Promise.allSettled([
      listPatchBaselinesApi(),
      getPatchPostureApi(),
      listNodeVulnerabilitySourcesApi(),
      nodeGroupApi.getNodeGroupListApi({ page: 1, pageSize: 1000 }),
      nodeManager.get_base_node_list('', 1, 1),
    ])
    if (baseRes.status === 'fulfilled') {
      baselines.value = dataOf<{ items?: PatchBaseline[] }>(baseRes.value)?.items || []
    }
    if (postureRes.status === 'fulfilled') {
      posture.value = dataOf<NodePatchPosture>(postureRes.value)
    }
    if (sourceRes.status === 'fulfilled') {
      sources.value = dataOf<{ items?: NodeVulnerabilitySource[] }>(sourceRes.value)?.items || []
    }
    if (groupRes.status === 'fulfilled') {
      const list = ((groupRes.value as { data?: { list?: unknown[] } })?.data?.list) || []
      groupOptions.value = list.flatMap((item) => {
        if (!item || typeof item !== 'object') return []
        const group = item as { group_id?: unknown; group_name?: unknown }
        return typeof group.group_id === 'number' && typeof group.group_name === 'string'
          ? [{ title: group.group_name, value: group.group_id }]
          : []
      })
    }
    if (nodeRes.status === 'fulfilled') {
      const nodeList = ((nodeRes.value as { data?: { list?: Array<{ uuid?: string; node_uuid?: string }> } })?.data?.list) || []
      const firstUuid = String(nodeList[0]?.uuid || nodeList[0]?.node_uuid || '')
      anchorNodeUuid.value = firstUuid
      if (firstUuid) {
        try {
          const rulesRes = await listMaintenanceProtectionRulesApi(firstUuid)
          const items = dataOf<{ items?: MaintenanceProtectionRule[] }>(rulesRes)?.items || []
          globalProtectionRules.value = items.filter((rule) => rule.scope === 'global')
        } catch {
          globalProtectionRules.value = []
        }
      } else {
        globalProtectionRules.value = []
      }
    }
  } finally {
    loading.value = false
  }
}

async function saveBaseline() {
  const requiredPackages: PatchBaselineRule[] = baselineForm.required_packages
    .filter((row) => row.name.trim())
    .map((row) => ({
      name: row.name.trim(),
      ...(row.version.trim() ? { version: row.version.trim() } : {}),
      ...(row.source.trim() ? { source: row.source.trim() } : {}),
    }))
  const prohibitedPackages: PatchBaselineRule[] = baselineForm.prohibited_packages
    .map((name) => String(name || '').trim())
    .filter(Boolean)
    .map((name) => ({ name }))

  const hasAnyConstraint = requiredPackages.length > 0
    || prohibitedPackages.length > 0
    || Boolean(baselineForm.minimum_kernel_version.trim())
    || Boolean(baselineForm.minimum_agent_version.trim())
    || Boolean(baselineForm.os_support_ends_at)

  if (!hasAnyConstraint) {
    message.showError(null, t('node.control.globalPolicies.baselines.ruleRequired'))
    return
  }

  savingBaseline.value = true
  try {
    await createPatchBaselineApi({
      name: baselineForm.name.trim(),
      description: baselineForm.description.trim(),
      platform: baselineForm.platform.trim(),
      package_manager: baselineForm.package_manager.trim(),
      required_packages: requiredPackages,
      prohibited_packages: prohibitedPackages,
      target_group_ids: baselineForm.target_group_ids.map((id) => Number(id)).filter((id) => Number.isFinite(id)),
      required_tags: baselineForm.required_tags.map((tag) => String(tag).trim()).filter(Boolean),
      minimum_kernel_version: baselineForm.minimum_kernel_version.trim(),
      minimum_agent_version: baselineForm.minimum_agent_version.trim(),
      os_support_ends_at: baselineForm.os_support_ends_at || null,
      maintenance_grace_until: baselineForm.maintenance_grace_until || null,
      enabled: baselineForm.enabled,
    })
    baselineDialogOpen.value = false
    message.showSuccess(null, t('node.control.globalPolicies.baselines.created'))
    await refresh()
  } catch (err: any) {
    message.showError(null, err?.response?.data?.message || t('node.control.globalPolicies.baselines.createFailed'))
  } finally {
    savingBaseline.value = false
  }
}

function openSourceDialog(source?: NodeVulnerabilitySource) {
  editingSourceId.value = source?.source_id || ''
  const cfg = (source?.configuration && typeof source.configuration === 'object') ? { ...source.configuration } : {}
  editingSourceExtraConfig.value = cfg
  sourceForm.name = typeof cfg.name === 'string' ? cfg.name : ''
  sourceForm.provider_id = source?.provider_id || 'osv'
  sourceForm.base_url = typeof cfg.base_url === 'string' ? cfg.base_url : ''
  sourceForm.auth_header = typeof cfg.auth_header === 'string' ? cfg.auth_header : ''
  sourceForm.auth_token = typeof cfg.auth_token === 'string' ? cfg.auth_token : ''
  const interval = Number(cfg.sync_interval_minutes)
  sourceForm.sync_interval_minutes = Number.isFinite(interval) && interval > 0 ? interval : 60
  sourceForm.enabled = source?.enabled ?? true
  sourceDialogOpen.value = true
}

async function saveSource() {
  savingSource.value = true
  try {
    const configuration: Record<string, unknown> = { ...editingSourceExtraConfig.value }
    if (sourceForm.name.trim()) configuration.name = sourceForm.name.trim()
    else delete configuration.name
    if (sourceForm.base_url.trim()) configuration.base_url = sourceForm.base_url.trim()
    else delete configuration.base_url
    if (sourceForm.auth_header.trim()) configuration.auth_header = sourceForm.auth_header.trim()
    else delete configuration.auth_header
    if (sourceForm.auth_token.trim()) configuration.auth_token = sourceForm.auth_token.trim()
    else delete configuration.auth_token
    if (Number.isFinite(Number(sourceForm.sync_interval_minutes)) && Number(sourceForm.sync_interval_minutes) > 0) {
      configuration.sync_interval_minutes = Number(sourceForm.sync_interval_minutes)
    }

    const payload = {
      provider_id: sourceForm.provider_id.trim(),
      configuration,
      enabled: sourceForm.enabled,
    }
    if (editingSourceId.value) {
      await updateNodeVulnerabilitySourceApi(editingSourceId.value, payload)
    } else {
      await createNodeVulnerabilitySourceApi(payload)
    }
    sourceDialogOpen.value = false
    message.showSuccess(null, t('node.control.globalPolicies.sources.saved'))
    await refresh()
  } catch (err: any) {
    message.showError(null, err?.response?.data?.message || t('node.control.globalPolicies.sources.saveFailed'))
  } finally {
    savingSource.value = false
  }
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

function openProtectionDialog(rule?: MaintenanceProtectionRule) {
  editingRuleId.value = rule?.rule_id ?? null
  protectionForm.resource_type = rule?.resource_type ?? 'image'
  const entries = Object.entries(rule?.selector?.labels || {})
  protectionForm.labelRows = entries.length
    ? entries.map(([key, value]) => ({ key, value: String(value ?? '') }))
    : [{ key: '', value: '' }]
  protectionForm.resourceIds = Array.isArray(rule?.selector?.resource_ids) ? [...rule.selector.resource_ids] : []
  protectionForm.enabled = rule?.enabled ?? true
  protectionDialogOpen.value = true
}

function addLabelRow() {
  protectionForm.labelRows.push({ key: '', value: '' })
}

function removeLabelRow(index: number) {
  protectionForm.labelRows.splice(index, 1)
  if (!protectionForm.labelRows.length) {
    protectionForm.labelRows.push({ key: '', value: '' })
  }
}

async function saveProtectionRule() {
  if (!anchorNodeUuid.value) return
  const labels: Record<string, string> = {}
  for (const row of protectionForm.labelRows) {
    if (row.key.trim()) labels[row.key.trim()] = row.value.trim()
  }
  const resourceIds = protectionForm.resourceIds.map((id) => String(id).trim()).filter(Boolean)
  if (!Object.keys(labels).length && !resourceIds.length) {
    message.showError(null, t('node.control.systemMaintenance.protection.selectorRequired'))
    return
  }
  const selector: MaintenanceProtectionRuleWrite['selector'] = {
    ...(Object.keys(labels).length ? { labels } : {}),
    ...(resourceIds.length ? { resource_ids: resourceIds } : {}),
  }
  savingProtection.value = true
  try {
    const payload: MaintenanceProtectionRuleWrite = {
      scope: 'global',
      resource_type: protectionForm.resource_type,
      selector,
      enabled: protectionForm.enabled,
    }
    if (editingRuleId.value === null) {
      await createMaintenanceProtectionRuleApi(anchorNodeUuid.value, payload)
    } else {
      await updateMaintenanceProtectionRuleApi(anchorNodeUuid.value, editingRuleId.value, payload)
    }
    protectionDialogOpen.value = false
    message.showSuccess(null, t('node.control.systemMaintenance.protection.saved'))
    await refresh()
  } catch (err: any) {
    message.showError(null, err?.response?.data?.message || t('node.control.systemMaintenance.protection.saveFailed'))
  } finally {
    savingProtection.value = false
  }
}

function promptDeleteRule(rule: MaintenanceProtectionRule) {
  deletingRule.value = rule
  deleteRuleDialogOpen.value = true
}

async function confirmDeleteRule() {
  if (!anchorNodeUuid.value || !deletingRule.value) return
  savingProtection.value = true
  try {
    await deleteMaintenanceProtectionRuleApi(anchorNodeUuid.value, deletingRule.value.rule_id)
    globalProtectionRules.value = globalProtectionRules.value.filter((r) => r.rule_id !== deletingRule.value?.rule_id)
    deleteRuleDialogOpen.value = false
    deletingRule.value = null
    message.showSuccess(null, t('node.control.systemMaintenance.protection.deleted'))
  } catch (err: any) {
    message.showError(null, err?.response?.data?.message || t('node.control.systemMaintenance.protection.deleteFailed'))
  } finally {
    savingProtection.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <div class="d-flex flex-column ga-4" data-testid="cluster-global-policies">
    <div class="d-flex align-center justify-space-between">
      <div class="text-subtitle-1 font-weight-bold">{{ $t('node.control.globalPolicies.title') }}</div>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="refresh">
        {{ $t('common.actions.refresh') }}
      </v-btn>
    </div>

    <v-alert v-if="posture?.totals" type="info" variant="tonal" density="compact">
      {{
        $t('node.control.globalPolicies.postureSummary', {
          nodes: posture.totals.nodes,
          assessments: posture.totals.assessments,
          compliant: posture.totals.compliant,
          noncompliant: posture.totals.noncompliant,
          rebootRequired: posture.totals.reboot_required,
          osSupportEnded: posture.totals.os_support_ended,
        })
      }}
    </v-alert>

    <!-- Patch Baselines -->
    <v-card variant="outlined">
      <v-card-title class="d-flex align-center justify-space-between text-subtitle-2">
        <span>{{ $t('node.control.globalPolicies.baselines.title') }} ({{ baselines.length }})</span>
        <v-btn
          v-if="canManageBaselines"
          data-testid="global-baseline-create"
          size="small"
          color="primary"
          variant="tonal"
          prepend-icon="mdi-plus"
          @click="openBaselineDialog"
        >
          {{ $t('node.control.globalPolicies.baselines.create') }}
        </v-btn>
      </v-card-title>
      <v-card-text>
        <v-table v-if="baselines.length" density="compact">
          <thead>
            <tr>
              <th>{{ $t('node.control.globalPolicies.baselines.name') }}</th>
              <th>{{ $t('node.control.globalPolicies.baselines.platformAndPm') }}</th>
              <th>{{ $t('node.control.globalPolicies.baselines.rulesCount') }}</th>
              <th>{{ $t('common.fields.status') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in baselines" :key="item.baseline_id">
              <td class="font-weight-medium">{{ item.name }}</td>
              <td class="text-caption">
                {{ item.platform || $t('node.control.globalPolicies.baselines.all') }} / {{ item.package_manager || $t('node.control.globalPolicies.baselines.all') }}
              </td>
              <td>{{ (item.required_packages?.length || 0) + (item.prohibited_packages?.length || 0) }}</td>
              <td>
                <v-chip size="x-small" :color="item.enabled ? 'success' : 'default'" variant="tonal">
                  {{ item.enabled ? $t('node.control.systemMaintenance.protection.statusEnabled') : $t('node.control.systemMaintenance.protection.statusDisabled') }}
                </v-chip>
              </td>
            </tr>
          </tbody>
        </v-table>
        <div v-else class="text-caption text-medium-emphasis">{{ $t('node.control.globalPolicies.baselines.empty') }}</div>
      </v-card-text>
    </v-card>

    <!-- Vulnerability Sources -->
    <v-card variant="outlined">
      <v-card-title class="d-flex align-center justify-space-between text-subtitle-2">
        <span>{{ $t('node.control.globalPolicies.sources.title') }} ({{ sources.length }})</span>
        <v-btn
          v-if="canManageSources"
          data-testid="global-source-create"
          size="small"
          color="primary"
          variant="tonal"
          prepend-icon="mdi-plus"
          @click="openSourceDialog()"
        >
          {{ $t('node.control.globalPolicies.sources.create') }}
        </v-btn>
      </v-card-title>
      <v-card-text>
        <v-table v-if="sources.length" density="compact">
          <thead>
            <tr>
              <th>{{ $t('node.control.globalPolicies.sources.providerType') }}</th>
              <th>{{ $t('node.control.globalPolicies.sources.baseUrl') }}</th>
              <th>{{ $t('node.control.globalPolicies.sources.version') }}</th>
              <th>{{ $t('common.fields.status') }}</th>
              <th class="text-right">{{ $t('node.list.table.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="src in sources" :key="src.source_id">
              <td class="font-weight-medium">
                {{ (src.configuration?.name as string) ? `${src.configuration?.name} (${src.provider_id})` : src.provider_id }}
              </td>
              <td class="text-caption text-medium-emphasis">{{ (src.configuration?.base_url as string) || '--' }}</td>
              <td><code>v{{ src.config_version }}</code></td>
              <td>
                <v-chip size="x-small" :color="src.enabled && src.provider_available ? 'success' : 'warning'" variant="tonal">
                  {{ src.enabled && src.provider_available ? $t('node.control.globalPolicies.sources.available') : $t('node.control.globalPolicies.sources.unavailable') }}
                </v-chip>
              </td>
              <td class="text-right">
                <v-btn v-if="canManageSources" size="x-small" variant="text" icon="mdi-pencil-outline" @click="openSourceDialog(src)" />
              </td>
            </tr>
          </tbody>
        </v-table>
        <div v-else class="text-caption text-medium-emphasis">{{ $t('node.control.globalPolicies.sources.empty') }}</div>
      </v-card-text>
    </v-card>

    <!-- Global Maintenance Protection Rules -->
    <v-card variant="outlined" data-testid="global-protection-rules-section">
      <v-card-title class="d-flex align-center justify-space-between text-subtitle-2">
        <span>{{ $t('node.control.globalPolicies.protection.title') }} ({{ globalProtectionRules.length }})</span>
        <v-btn
          v-if="canManageGlobalProtection && anchorNodeUuid"
          data-testid="global-protection-create"
          size="small"
          color="primary"
          variant="tonal"
          prepend-icon="mdi-plus"
          @click="openProtectionDialog()"
        >
          {{ $t('node.control.systemMaintenance.protection.create') }}
        </v-btn>
      </v-card-title>
      <v-card-text>
        <v-alert v-if="!anchorNodeUuid" type="info" variant="tonal" density="compact">
          {{ $t('node.control.globalPolicies.protection.noNodeAnchor') }}
        </v-alert>
        <v-table v-else-if="globalProtectionRules.length" density="compact">
          <thead>
            <tr>
              <th>{{ $t('node.control.systemMaintenance.protection.resourceType') }}</th>
              <th>{{ $t('node.control.systemMaintenance.protection.labelsSection') }}</th>
              <th>{{ $t('common.fields.status') }}</th>
              <th class="text-right">{{ $t('node.list.table.actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="rule in globalProtectionRules" :key="rule.rule_id">
              <td class="font-weight-medium">{{ rule.resource_type }}</td>
              <td class="text-caption">{{ formatRuleSummary(rule) }}</td>
              <td>
                <v-chip size="x-small" :color="rule.enabled ? 'success' : 'default'" variant="tonal">
                  {{ rule.enabled ? $t('node.control.systemMaintenance.protection.statusEnabled') : $t('node.control.systemMaintenance.protection.statusDisabled') }}
                </v-chip>
              </td>
              <td class="text-right">
                <v-btn
                  v-if="canManageGlobalProtection"
                  size="x-small"
                  variant="text"
                  icon="mdi-pencil-outline"
                  @click="openProtectionDialog(rule)"
                />
                <v-btn
                  v-if="canManageGlobalProtection"
                  size="x-small"
                  variant="text"
                  color="error"
                  icon="mdi-delete-outline"
                  @click="promptDeleteRule(rule)"
                />
              </td>
            </tr>
          </tbody>
        </v-table>
        <div v-else class="text-caption text-medium-emphasis">{{ $t('node.control.globalPolicies.protection.empty') }}</div>
      </v-card-text>
    </v-card>

    <!-- Structured Patch Baseline Dialog -->
    <v-dialog v-model="baselineDialogOpen" max-width="720">
      <v-card>
        <v-card-title>{{ $t('node.control.globalPolicies.baselines.createTitle') }}</v-card-title>
        <v-card-text class="d-flex flex-column ga-3">
          <div class="policy-grid-2">
            <v-text-field
              v-model="baselineForm.name"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.baselines.name')"
            />
            <v-text-field
              v-model="baselineForm.description"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.baselines.description')"
            />
            <v-combobox
              v-model="baselineForm.platform"
              :items="platformOptions"
              density="compact"
              variant="outlined"
              hide-details
              clearable
              :label="$t('node.control.globalPolicies.baselines.platform')"
            />
            <v-combobox
              v-model="baselineForm.package_manager"
              :items="packageManagerOptions"
              density="compact"
              variant="outlined"
              hide-details
              clearable
              :label="$t('node.control.globalPolicies.baselines.packageManager')"
            />
            <v-select
              v-model="baselineForm.target_group_ids"
              :items="groupOptions"
              multiple
              chips
              closable-chips
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.baselines.targetGroups')"
            />
            <v-combobox
              v-model="baselineForm.required_tags"
              multiple
              chips
              closable-chips
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.baselines.requiredTags')"
            />
          </div>

          <div class="d-flex flex-column ga-2">
            <div class="d-flex align-center justify-space-between">
              <span class="text-caption font-weight-bold">{{ $t('node.control.globalPolicies.baselines.requiredPackages') }}</span>
              <v-btn size="x-small" variant="tonal" prepend-icon="mdi-plus" @click="addRequiredPackageRow">
                {{ $t('node.control.globalPolicies.baselines.addPackage') }}
              </v-btn>
            </div>
            <div v-for="(row, idx) in baselineForm.required_packages" :key="idx" class="policy-pkg-row">
              <v-text-field
                v-model="row.name"
                density="compact"
                variant="outlined"
                hide-details
                :label="$t('node.control.globalPolicies.baselines.packageName')"
              />
              <v-text-field
                v-model="row.version"
                density="compact"
                variant="outlined"
                hide-details
                :label="$t('node.control.globalPolicies.baselines.minVersion')"
              />
              <v-text-field
                v-model="row.source"
                density="compact"
                variant="outlined"
                hide-details
                :label="$t('node.control.globalPolicies.baselines.packageSource')"
              />
              <v-btn icon="mdi-close" size="x-small" variant="text" @click="removeRequiredPackageRow(idx)" />
            </div>
          </div>

          <v-combobox
            v-model="baselineForm.prohibited_packages"
            multiple
            chips
            closable-chips
            density="compact"
            variant="outlined"
            hide-details
            :label="$t('node.control.globalPolicies.baselines.prohibitedPackages')"
          />

          <div class="policy-grid-2">
            <v-text-field
              v-model="baselineForm.minimum_kernel_version"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.baselines.minKernelVersion')"
            />
            <v-text-field
              v-model="baselineForm.minimum_agent_version"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.baselines.minAgentVersion')"
            />
            <v-text-field
              v-model="baselineForm.os_support_ends_at"
              type="date"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.baselines.osSupportEndsAt')"
            />
            <v-text-field
              v-model="baselineForm.maintenance_grace_until"
              type="date"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.baselines.maintenanceGraceUntil')"
            />
          </div>

          <v-switch
            v-model="baselineForm.enabled"
            color="primary"
            density="compact"
            hide-details
            :label="$t('node.control.globalPolicies.baselines.enabled')"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="baselineDialogOpen = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="savingBaseline" :disabled="!baselineForm.name.trim()" @click="saveBaseline">
            {{ $t('common.actions.create') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Structured Vulnerability Source Dialog -->
    <v-dialog v-model="sourceDialogOpen" max-width="580">
      <v-card>
        <v-card-title>
          {{ editingSourceId ? $t('node.control.globalPolicies.sources.editTitle') : $t('node.control.globalPolicies.sources.createTitle') }}
        </v-card-title>
        <v-card-text class="d-flex flex-column ga-3">
          <div class="policy-grid-2">
            <v-text-field
              v-model="sourceForm.name"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.sources.name')"
            />
            <v-combobox
              v-model="sourceForm.provider_id"
              :items="providerTypeOptions"
              :disabled="Boolean(editingSourceId)"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.sources.providerType')"
            />
          </div>
          <v-text-field
            v-model="sourceForm.base_url"
            density="compact"
            variant="outlined"
            hide-details
            :label="$t('node.control.globalPolicies.sources.baseUrl')"
          />
          <div class="policy-grid-2">
            <v-text-field
              v-model="sourceForm.auth_header"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.sources.authHeader')"
            />
            <v-text-field
              v-model="sourceForm.auth_token"
              type="password"
              density="compact"
              variant="outlined"
              hide-details
              :label="$t('node.control.globalPolicies.sources.authToken')"
            />
          </div>
          <div class="d-flex align-center justify-space-between ga-3">
            <v-text-field
              v-model.number="sourceForm.sync_interval_minutes"
              type="number"
              min="5"
              max="10080"
              density="compact"
              variant="outlined"
              hide-details
              style="max-width: 220px"
              :label="$t('node.control.globalPolicies.sources.syncInterval')"
            />
            <v-switch
              v-model="sourceForm.enabled"
              color="primary"
              density="compact"
              hide-details
              :label="$t('node.control.globalPolicies.sources.enabled')"
            />
          </div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="sourceDialogOpen = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="savingSource" :disabled="!sourceForm.provider_id.trim()" @click="saveSource">
            {{ $t('common.actions.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Structured Global Protection Rule Dialog -->
    <v-dialog v-model="protectionDialogOpen" max-width="620">
      <v-card>
        <v-card-title>
          {{ editingRuleId === null ? $t('node.control.systemMaintenance.protection.createTitle') : $t('node.control.systemMaintenance.protection.editTitle') }}
        </v-card-title>
        <v-card-text class="d-flex flex-column ga-3">
          <v-select
            v-model="protectionForm.resource_type"
            :items="resourceTypeOptions"
            density="compact"
            variant="outlined"
            hide-details
            :label="$t('node.control.systemMaintenance.protection.resourceType')"
          />

          <div class="d-flex flex-column ga-2">
            <div class="d-flex align-center justify-space-between">
              <span class="text-caption font-weight-bold">{{ $t('node.control.systemMaintenance.protection.labelsSection') }}</span>
              <v-btn size="x-small" variant="tonal" prepend-icon="mdi-plus" @click="addLabelRow">
                {{ $t('node.control.systemMaintenance.protection.addLabel') }}
              </v-btn>
            </div>
            <div v-for="(row, idx) in protectionForm.labelRows" :key="idx" class="policy-kv-row">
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
            v-model="protectionForm.resourceIds"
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
            v-model="protectionForm.enabled"
            density="compact"
            hide-details
            :label="$t('node.control.systemMaintenance.protection.enabled')"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="protectionDialogOpen = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="savingProtection" @click="saveProtectionRule">{{ $t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Delete Global Protection Rule Confirm Dialog -->
    <v-dialog v-model="deleteRuleDialogOpen" max-width="440">
      <v-card>
        <v-card-title>{{ $t('node.control.systemMaintenance.protection.deleteTitle') }}</v-card-title>
        <v-card-text>
          {{ $t('node.control.systemMaintenance.protection.deleteConfirm', { resource: deletingRule?.resource_type || '' }) }}
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="deleteRuleDialogOpen = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" :loading="savingProtection" @click="confirmDeleteRule">
            {{ $t('common.actions.delete') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.policy-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.policy-pkg-row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
}

.policy-kv-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
}

@media (max-width: 640px) {
  .policy-grid-2,
  .policy-pkg-row,
  .policy-kv-row {
    grid-template-columns: 1fr;
  }
}
</style>
