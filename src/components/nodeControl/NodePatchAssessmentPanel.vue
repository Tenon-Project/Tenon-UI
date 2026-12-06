<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import message from '@/scripts/utils/message'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import { hasPermission } from '@/shared/session/user'
import { createNodePatchAssessmentApi, createPatchBaselineApi, getNodePatchAssessmentsApi, getPatchPostureApi, listPatchBaselinesApi, type NodePatchAssessment, type NodePatchPosture, type PatchBaseline, type PatchBaselineRule } from '@/shared/api/node_manager'

const props = defineProps<{ nodeUuid: string }>()
const router = useRouter()
const baselines = ref<PatchBaseline[]>([])
const assessments = ref<NodePatchAssessment[]>([])
const posture = ref<NodePatchPosture | null>(null)
const selectedBaselineId = shallowRef('')
const loading = shallowRef(false)
const assessing = shallowRef(false)
const baselineDialogOpen = shallowRef(false)
const savingBaseline = shallowRef(false)
const baselineName = shallowRef('')
const baselineDescription = shallowRef('')
const baselinePlatform = shallowRef('')
const baselinePackageManager = shallowRef('')
const baselineGroupIds = shallowRef('')
const baselineRequiredTags = shallowRef('')
const baselineMinimumKernel = shallowRef('')
const baselineMinimumAgent = shallowRef('')
const baselineOsSupportEndsAt = shallowRef('')
const baselineMaintenanceGraceUntil = shallowRef('')
const baselineRulesJson = shallowRef('[\n  {"name":"", "version":"", "source":""}\n]')
const baselineProhibitedRulesJson = shallowRef('[]')
const selectedBaseline = computed(() => baselines.value.find(item => item.baseline_id === selectedBaselineId.value))
const canManageBaseline = computed(() => hasPermission('node.patch.manage'))
const canCreateRollingRemediation = computed(() => hasPermission('cluster.maintenance.execute') && (selectedBaseline.value?.required_packages || []).some(item => item.name))

function dataOf<T>(response: unknown): T | null { const data = (response as { data?: unknown })?.data; return data && typeof data === 'object' && 'data' in data ? (data as { data?: T }).data || null : data as T || null }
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
async function refresh() {
  if (!props.nodeUuid) return
  loading.value = true
  try {
    const [baselineResponse, assessmentResponse, postureResponse] = await Promise.all([listPatchBaselinesApi(), getNodePatchAssessmentsApi(props.nodeUuid), getPatchPostureApi()])
    baselines.value = dataOf<{ items?: PatchBaseline[] }>(baselineResponse)?.items || []
    assessments.value = dataOf<{ items?: NodePatchAssessment[] }>(assessmentResponse)?.items || []
    posture.value = normalizePosture(dataOf<NodePatchPosture>(postureResponse))
    if (!selectedBaselineId.value) selectedBaselineId.value = baselines.value.find(item => item.enabled)?.baseline_id || ''
  } catch (error: any) { message.showError(null, error?.response?.data?.message || '无法读取补丁态势') } finally { loading.value = false }
}
async function assess() {
  if (!props.nodeUuid || !selectedBaselineId.value) return
  assessing.value = true
  try {
    const result = dataOf<NodePatchAssessment>(await createNodePatchAssessmentApi(props.nodeUuid, selectedBaselineId.value))
    if (result) assessments.value = [...assessments.value.filter(item => item.baseline_id !== result.baseline_id), result]
    message.showSuccess(null, '补丁基线评估已完成')
  } catch (error: any) { message.showError(null, error?.response?.data?.message || '补丁评估失败，请先采集软件包清单') } finally { assessing.value = false }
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
function openBaselineForm() {
  baselineName.value = ''
  baselineDescription.value = ''
  baselinePlatform.value = ''
  baselinePackageManager.value = ''
  baselineGroupIds.value = ''
  baselineRequiredTags.value = ''
  baselineMinimumKernel.value = ''
  baselineMinimumAgent.value = ''
  baselineOsSupportEndsAt.value = ''
  baselineMaintenanceGraceUntil.value = ''
  baselineRulesJson.value = '[\n  {"name":"", "version":"", "source":""}\n]'
  baselineProhibitedRulesJson.value = '[]'
  baselineDialogOpen.value = true
}
async function saveBaseline() {
  let rules: PatchBaselineRule[]
  let prohibitedRules: PatchBaselineRule[]
  try {
    const parsed = JSON.parse(baselineRulesJson.value)
    if (!Array.isArray(parsed) || !parsed.length) throw new Error('rules')
    rules = parsed as PatchBaselineRule[]
    const prohibitedParsed = JSON.parse(baselineProhibitedRulesJson.value)
    if (!Array.isArray(prohibitedParsed) || prohibitedParsed.some(item => !item || typeof item.name !== 'string' || !item.version)) throw new Error('prohibited_rules')
    prohibitedRules = prohibitedParsed as PatchBaselineRule[]
  } catch {
    message.showError(null, '最低版本规则必须为非空 JSON 数组；禁止版本规则必须是含 version 的 JSON 数组')
    return
  }
  savingBaseline.value = true
  try {
    const targetGroupIds = baselineGroupIds.value.split(',').map(item => item.trim()).filter(Boolean).map(Number)
    const requiredTags = baselineRequiredTags.value.split(',').map(item => item.trim()).filter(Boolean)
    if (targetGroupIds.some(item => !Number.isInteger(item) || item < 1)) throw new Error('group_ids')
    const baseline = dataOf<PatchBaseline>(await createPatchBaselineApi({
      name: baselineName.value.trim(), description: baselineDescription.value.trim(),
      platform: baselinePlatform.value.trim(), package_manager: baselinePackageManager.value.trim(), required_packages: rules, prohibited_packages: prohibitedRules,
      target_group_ids: targetGroupIds, required_tags: requiredTags,
      minimum_kernel_version: baselineMinimumKernel.value.trim(), minimum_agent_version: baselineMinimumAgent.value.trim(),
      os_support_ends_at: baselineOsSupportEndsAt.value || null, maintenance_grace_until: baselineMaintenanceGraceUntil.value || null, enabled: true,
    }))
    if (baseline) {
      baselines.value = [...baselines.value, baseline].sort((left, right) => left.name.localeCompare(right.name))
      selectedBaselineId.value = baseline.baseline_id
    }
    baselineDialogOpen.value = false
    message.showSuccess(null, '补丁基线已创建')
  } catch (error: any) { message.showError(null, error?.response?.data?.message || (error?.message === 'group_ids' ? '分组 ID 必须为正整数列表' : '补丁基线创建失败')) } finally { savingBaseline.value = false }
}
onMounted(refresh)
</script>

<template>
  <v-card class="node-patch-assessment" variant="tonal"><v-card-title class="text-subtitle-1">补丁态势</v-card-title><v-card-text class="node-patch-assessment__body">
    <div class="node-patch-assessment__actions"><v-select v-model="selectedBaselineId" class="node-patch-assessment__select" density="compact" hide-details :items="baselines.filter(item => item.enabled).map(item => ({ title: item.name, value: item.baseline_id }))" label="补丁基线"/><v-btn v-if="canManageBaseline" data-testid="patch-assessment-run" color="primary" :disabled="!selectedBaseline" :loading="assessing" @click="assess">评估当前快照</v-btn><v-btn v-if="canCreateRollingRemediation" data-testid="patch-remediation-create" variant="tonal" @click="createRollingRemediation">创建滚动修复</v-btn><v-btn v-if="canManageBaseline" data-testid="patch-baseline-create" icon="mdi-plus" size="small" variant="text" title="新建补丁基线" @click="openBaselineForm"/><v-btn variant="tonal" :loading="loading" @click="refresh">刷新</v-btn></div>
    <v-alert v-if="posture" data-testid="patch-posture-summary" density="compact" type="info" variant="tonal">可见节点 {{ posture.totals.nodes }} 台；评估 {{ posture.totals.assessments }} 项；符合 {{ posture.totals.compliant }}、不符合 {{ posture.totals.noncompliant }}、覆盖不足 {{ posture.totals.unknown }}；待重启 {{ posture.totals.reboot_required }}、OS 已到期 {{ posture.totals.os_support_ended }}。</v-alert>
    <div v-if="posture" class="node-patch-assessment__distribution"><span>节点组：{{ posture.group_distribution.map(item => `${item.group_name} ${item.count}`).join('；') || '暂无' }}</span><span>操作系统：{{ posture.platform_distribution.map(item => `${item.platform} ${item.count}`).join('；') || '暂无' }}</span><span>差异：{{ posture.finding_status_distribution.map(item => `${item.status} ${item.count}`).join('；') || '无' }}</span></div>
    <v-alert v-if="!baselines.length" density="compact" type="info" variant="tonal">尚未配置可用补丁基线。</v-alert>
    <v-list v-else density="compact"><v-list-item v-for="item in assessments" :key="item.assessment_id" :title="`${item.status}：${item.summary.finding_count || 0} 项差异`" :subtitle="item.findings.map(finding => `${finding.name} ${finding.status}${finding.maintenance_deferred ? '（维护宽限期内）' : ''}`).join('；') || '当前规则均满足'"/></v-list>
  </v-card-text></v-card>
  <v-dialog v-if="canManageBaseline" v-model="baselineDialogOpen" max-width="620"><v-card><v-card-title class="text-subtitle-1">新建补丁基线</v-card-title><v-card-text class="node-patch-assessment__form"><v-text-field v-model="baselineName" label="名称" maxlength="128"/><v-text-field v-model="baselineDescription" label="说明" maxlength="512"/><v-text-field v-model="baselinePlatform" label="平台（可选）" maxlength="32"/><v-text-field v-model="baselinePackageManager" label="包管理器（可选）" maxlength="32"/><v-text-field v-model="baselineGroupIds" label="适用分组 ID（逗号分隔，可选）"/><v-text-field v-model="baselineRequiredTags" label="必需节点标签（逗号分隔，可选）" maxlength="640"/><v-text-field v-model="baselineMinimumKernel" label="最低内核版本（可选）" maxlength="256"/><v-text-field v-model="baselineMinimumAgent" label="最低 Agent 版本（可选）" maxlength="64"/><v-text-field v-model="baselineOsSupportEndsAt" label="OS 支持到期日（YYYY-MM-DD，可选）"/><v-text-field v-model="baselineMaintenanceGraceUntil" label="维护宽限期（ISO 8601，可选）"/><CodeEditor v-model="baselineRulesJson" language="json" schema-id="patch-baseline-rules" label="受限 JSON 软件包规则（version 为最低版本）" :height="180"/><CodeEditor v-model="baselineProhibitedRulesJson" language="json" schema-id="patch-baseline-rules" label="禁止版本 JSON（每项必须含 version）" :height="140"/></v-card-text><v-card-actions><v-spacer/><v-btn variant="text" @click="baselineDialogOpen = false">取消</v-btn><v-btn color="primary" :disabled="!baselineName.trim()" :loading="savingBaseline" @click="saveBaseline">创建</v-btn></v-card-actions></v-card></v-dialog>
</template>

<style scoped>.node-patch-assessment__body, .node-patch-assessment__form { display: grid; gap: 12px; }.node-patch-assessment__actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }.node-patch-assessment__distribution { display: grid; gap: 4px; font-size: 13px; color: rgba(var(--v-theme-on-surface), .72); }.node-patch-assessment__select { min-width: 180px; max-width: 280px; }</style>
