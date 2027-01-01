<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import message from '@/scripts/utils/message'
import { hasPermission } from '@/shared/session/user'
import {
  createNodePatchAssessmentApi,
  getNodePatchAssessmentsApi,
  getPatchPostureApi,
  listPatchBaselinesApi,
  type NodePatchAssessment,
  type NodePatchPosture,
  type PatchBaseline,
} from '@/shared/api/node_manager'

const props = withDefaults(defineProps<{ nodeUuid: string; nodeOnly?: boolean }>(), { nodeOnly: false })
const { t } = useI18n()
const router = useRouter()
const baselines = ref<PatchBaseline[]>([])
const assessments = ref<NodePatchAssessment[]>([])
const posture = ref<NodePatchPosture | null>(null)
const selectedBaselineId = shallowRef('')
const loading = shallowRef(false)
const assessing = shallowRef(false)

const selectedBaseline = computed(() => baselines.value.find(item => item.baseline_id === selectedBaselineId.value))
const canManageBaseline = computed(() => hasPermission('node.patch.manage'))
const canCreateRollingRemediation = computed(() => hasPermission('cluster.maintenance.execute') && (selectedBaseline.value?.required_packages || []).some(item => item.name))

const KNOWN_STATUSES = new Set<string>([
  'compliant',
  'noncompliant',
  'unknown',
  'missing',
  'outdated',
  'prohibited',
  'reboot_required',
  'os_support_ended',
  'deferred',
])

function statusLabel(status: string | undefined): string {
  if (!status) return '--'
  return KNOWN_STATUSES.has(status) ? t(`node.control.patchAssessment.statuses.${status}`) : status
}

function statusColor(status: string | undefined): string {
  if (status === 'compliant') return 'success'
  if (status === 'noncompliant' || status === 'missing' || status === 'prohibited' || status === 'os_support_ended') return 'error'
  return 'warning'
}

function findingCategory(finding: { name?: string; status?: string; maintenance_deferred?: boolean }): string {
  const name = String(finding.name || '').toLowerCase()
  if (name.includes('kernel')) return t('node.control.patchAssessment.categories.kernel')
  if (name.includes('agent')) return t('node.control.patchAssessment.categories.agent')
  if (name.includes('os') || finding.status === 'os_support_ended') return t('node.control.patchAssessment.categories.os')
  if (finding.status === 'prohibited') return t('node.control.patchAssessment.categories.prohibited')
  if (finding.maintenance_deferred) return t('node.control.patchAssessment.categories.deferred')
  return t('node.control.patchAssessment.categories.package')
}

function dataOf<T>(response: unknown): T | null {
  const data = (response as { data?: unknown })?.data
  return data && typeof data === 'object' && 'data' in data ? (data as { data?: T }).data || null : data as T || null
}

function normalizePosture(value: NodePatchPosture | null): NodePatchPosture | null {
  if (!value || typeof value !== 'object') return null
  const totals = (value.totals && typeof value.totals === 'object' ? value.totals : {}) as Record<string, unknown>
  return {
    ...value,
    totals: { nodes: 0, assessments: 0, compliant: 0, noncompliant: 0, unknown: 0, reboot_required: 0, os_support_ended: 0, coverage_percent: 0, ...totals } as NodePatchPosture['totals'],
    baselines: Array.isArray(value.baselines) ? value.baselines : [],
    group_distribution: Array.isArray(value.group_distribution) ? value.group_distribution : [],
    platform_distribution: Array.isArray(value.platform_distribution) ? value.platform_distribution : [],
    finding_status_distribution: Array.isArray(value.finding_status_distribution) ? value.finding_status_distribution : [],
  }
}

function goGlobalPolicies() {
  void router.push({ name: 'clusterMaintenance', query: { tab: 'policies' } })
}

async function refresh() {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    const [baselineResponse, assessmentResponse, postureResponse] = await Promise.all([
      listPatchBaselinesApi(),
      getNodePatchAssessmentsApi(props.nodeUuid),
      props.nodeOnly ? Promise.resolve(null) : getPatchPostureApi(),
    ])
    baselines.value = dataOf<{ items?: PatchBaseline[] }>(baselineResponse)?.items || []
    assessments.value = dataOf<{ items?: NodePatchAssessment[] }>(assessmentResponse)?.items || []
    posture.value = props.nodeOnly ? null : normalizePosture(dataOf<NodePatchPosture>(postureResponse))
    if (!selectedBaselineId.value) selectedBaselineId.value = baselines.value.find(item => item.enabled)?.baseline_id || ''
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.patchAssessment.messages.loadFailed'))
  } finally {
    loading.value = false
  }
}

async function assess() {
  if (!props.nodeUuid || !selectedBaselineId.value) return
  assessing.value = true
  try {
    const result = dataOf<NodePatchAssessment>(await createNodePatchAssessmentApi(props.nodeUuid, selectedBaselineId.value))
    if (result) assessments.value = [...assessments.value.filter(item => item.baseline_id !== result.baseline_id), result]
    message.showSuccess(null, t('node.control.patchAssessment.messages.assessCompleted'))
  } catch (error: any) {
    message.showError(null, error?.response?.data?.message || t('node.control.patchAssessment.messages.assessFailed'))
  } finally {
    assessing.value = false
  }
}

function createRollingRemediation() {
  const packages = (selectedBaseline.value?.required_packages || []).map(item => item.name).filter(Boolean)
  if (!packages.length) return
  const baseline = selectedBaseline.value
  void router.push({
    name: 'clusterMaintenance',
    query: {
      remediation_packages: packages.join(','),
      target_group_ids: (baseline?.target_group_ids || []).join(','),
      target_tags: (baseline?.required_tags || []).join(','),
    },
  })
}

onMounted(refresh)
defineExpose({ refresh })
</script>

<template>
  <v-card class="node-patch-assessment" variant="tonal">
    <v-card-title class="d-flex align-center justify-space-between text-subtitle-1">
      <span>{{ $t('node.control.patchAssessment.title') }}</span>
      <v-btn v-if="hasPermission('os_package_proxy.read')" size="x-small" variant="text" color="primary"
        @click="router.push({path:'/admin/os-package-proxy',query:{node:props.nodeUuid}})">{{t('osRepo.advisory')}}</v-btn>
      <v-btn data-testid="manage-global-policies" size="x-small" variant="text" color="primary" append-icon="mdi-open-in-new" @click="goGlobalPolicies">
        {{ $t('node.control.patchAssessment.actions.manageGlobalBaselines') }}
      </v-btn>
    </v-card-title>
    <v-card-text class="node-patch-assessment__body">
      <div class="node-patch-assessment__actions">
        <v-select
          v-model="selectedBaselineId"
          class="node-patch-assessment__select"
          density="compact"
          variant="outlined"
          hide-details
          :items="baselines.filter(item => item.enabled).map(item => ({ title: item.name, value: item.baseline_id }))"
          :label="$t('node.control.patchAssessment.fields.baseline')"
        />
        <v-btn v-if="canManageBaseline" data-testid="patch-assessment-run" size="small" color="primary" :disabled="!selectedBaseline" :loading="assessing" @click="assess">
          {{ $t('node.control.patchAssessment.actions.assess') }}
        </v-btn>
        <v-btn v-if="canCreateRollingRemediation" data-testid="patch-remediation-create" size="small" variant="tonal" @click="createRollingRemediation">
          {{ $t('node.control.patchAssessment.actions.createRemediation') }}
        </v-btn>
        <v-btn size="small" variant="tonal" :loading="loading" @click="refresh">{{ $t('node.control.patchAssessment.actions.refresh') }}</v-btn>
      </div>

      <v-alert v-if="posture && !nodeOnly" data-testid="patch-posture-summary" density="compact" type="info" variant="tonal">
        {{ $t('node.control.patchAssessment.posture.summary', {
          nodes: posture.totals.nodes,
          assessments: posture.totals.assessments,
          compliant: posture.totals.compliant,
          noncompliant: posture.totals.noncompliant,
          unknown: posture.totals.unknown,
          rebootRequired: posture.totals.reboot_required,
          osSupportEnded: posture.totals.os_support_ended,
        }) }}
      </v-alert>
      <div v-if="posture && !nodeOnly" class="node-patch-assessment__distribution">
        <span>{{ $t('node.control.patchAssessment.posture.groups', { value: posture.group_distribution.map(item => `${item.group_name} ${item.count}`).join($t('node.control.patchAssessment.posture.separator')) || $t('node.control.patchAssessment.posture.empty') }) }}</span>
        <span>{{ $t('node.control.patchAssessment.posture.platforms', { value: posture.platform_distribution.map(item => `${item.platform} ${item.count}`).join($t('node.control.patchAssessment.posture.separator')) || $t('node.control.patchAssessment.posture.empty') }) }}</span>
        <span>{{ $t('node.control.patchAssessment.posture.findings', { value: posture.finding_status_distribution.map(item => `${statusLabel(item.status)} ${item.count}`).join($t('node.control.patchAssessment.posture.separator')) || $t('node.control.patchAssessment.posture.none') }) }}</span>
      </div>

      <v-alert v-if="!baselines.length" density="compact" type="info" variant="tonal">{{ $t('node.control.patchAssessment.messages.noBaselines') }}</v-alert>
      <template v-else-if="assessments.length">
        <div v-for="item in assessments" :key="item.assessment_id" class="border rounded pa-3 d-flex flex-column ga-2">
          <div class="d-flex align-center justify-space-between">
            <span class="font-weight-medium">{{ $t('node.control.patchAssessment.assessmentHeader', { status: statusLabel(item.status), count: item.summary.finding_count || 0 }) }}</span>
            <v-chip size="x-small" :color="statusColor(item.status)" variant="tonal">{{ statusLabel(item.status) }}</v-chip>
          </div>
          <v-table v-if="item.findings?.length" density="compact" data-testid="patch-findings-table">
            <thead>
              <tr>
                <th>{{ $t('node.control.patchAssessment.columns.category') }}</th>
                <th>{{ $t('node.control.patchAssessment.columns.packageName') }}</th>
                <th>{{ $t('node.control.patchAssessment.columns.actualVersion') }}</th>
                <th>{{ $t('node.control.patchAssessment.columns.expectedVersion') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(finding, idx) in item.findings" :key="`${item.assessment_id}-${idx}`">
                <td>
                  <v-chip size="x-small" variant="tonal" :color="statusColor(finding.status)">
                    {{ findingCategory(finding) }} · {{ statusLabel(finding.status) }}
                  </v-chip>
                </td>
                <td><code>{{ finding.name }}</code></td>
                <td class="text-caption"><code>{{ finding.actual_version || '--' }}</code></td>
                <td class="text-caption">
                  <code>{{ finding.expected_version || '--' }}</code>
                  <v-chip v-if="finding.maintenance_deferred" size="x-small" color="info" variant="tonal" class="ml-1">
                    {{ $t('node.control.patchAssessment.maintenanceDeferred') }}
                  </v-chip>
                </td>
              </tr>
            </tbody>
          </v-table>
          <div v-else class="text-caption text-medium-emphasis">{{ $t('node.control.patchAssessment.allRulesSatisfied') }}</div>
        </div>
      </template>
      <v-alert v-else density="compact" type="info" variant="tonal">{{ $t('node.control.patchAssessment.messages.noAssessments') }}</v-alert>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.node-patch-assessment__body { display: grid; gap: 12px; }
.node-patch-assessment__actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.node-patch-assessment__distribution { display: grid; gap: 4px; font-size: 13px; color: rgba(var(--v-theme-on-surface), .72); }
.node-patch-assessment__select { min-width: 180px; max-width: 280px; }
</style>
