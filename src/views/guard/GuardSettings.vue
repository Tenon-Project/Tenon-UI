<template>
  <v-container fluid :class="embedded ? 'guard-settings pa-0' : 'guard-settings pa-4 pa-md-6'">
    <div v-if="!embedded" class="d-flex align-center flex-wrap ga-3 mb-4">
      <div class="text-h5">{{ t('guard.settings.title') }}</div>
      <v-spacer />
      <v-btn variant="text" prepend-icon="mdi-arrow-left" :to="{ name: 'guardCenter' }">
        {{ t('guard.settings.back') }}
      </v-btn>
    </div>

    <v-alert v-if="loadError" type="error" variant="tonal" class="mb-4">
      {{ loadError }}
      <template #append>
        <v-btn variant="text" @click="load">{{ t('common.actions.retry') }}</v-btn>
      </template>
    </v-alert>

    <v-skeleton-loader v-if="loading" type="article" />

    <template v-else>
      <v-card class="mb-4" variant="outlined">
        <v-card-title>{{ t('guard.settings.presetTitle') }}</v-card-title>
        <v-card-text>
          <div class="d-flex flex-wrap ga-3 align-center">
            <v-select
              v-model="selectedPreset"
              :items="presetItems"
              :label="t('guard.settings.preset')"
              density="comfortable"
              variant="outlined"
              hide-details
              class="guard-settings__select"
            />
            <v-btn
              variant="tonal"
              prepend-icon="mdi-compare"
              :disabled="!selectedPreset || selectedPreset === settings.preset"
              @click="previewPreset"
            >
              {{ t('guard.settings.previewPreset') }}
            </v-btn>
            <v-btn
              color="primary"
              prepend-icon="mdi-check"
              :disabled="!selectedPreset || selectedPreset === settings.preset"
              @click="presetDialog = true"
            >
              {{ t('guard.settings.applyPreset') }}
            </v-btn>
          </div>
          <div class="text-caption text-medium-emphasis mt-2">
            {{ t('guard.settings.presetHint') }}
          </div>
        </v-card-text>
      </v-card>

      <v-card variant="outlined">
        <v-card-title>{{ t('guard.settings.runtimeTitle') }}</v-card-title>
        <v-card-text>
          <v-form ref="formRef" @submit.prevent="save">
            <div class="guard-settings__grid guard-settings__runtime-grid">
              <v-text-field
                v-model.number="form.receipt_ttl_seconds"
                type="number"
                min="30"
                max="900"
                :label="t('guard.settings.receiptTtl')"
                :hint="t('guard.settings.receiptTtlHint')"
                persistent-hint
                variant="outlined"
              />
              <v-text-field
                v-model.number="form.challenge_ttl_seconds"
                type="number"
                min="60"
                max="3600"
                :label="t('guard.settings.challengeTtl')"
                :hint="t('guard.settings.challengeTtlHint')"
                persistent-hint
                variant="outlined"
              />
              <v-text-field
                v-model.number="form.offline_ticket_ttl_seconds"
                type="number"
                min="300"
                max="3600"
                :label="t('guard.settings.offlineTtl')"
                :hint="t('guard.settings.offlineTtlHint')"
                persistent-hint
                variant="outlined"
              />
              <v-text-field
                v-model.number="form.cooldown_default_seconds"
                type="number"
                min="0"
                max="300"
                :label="t('guard.settings.cooldown')"
                :hint="t('guard.settings.cooldownHint')"
                persistent-hint
                variant="outlined"
              />
              <v-text-field
                v-model.number="form.grant_suggest_threshold"
                type="number"
                min="2"
                max="20"
                :label="t('guard.settings.grantSuggest')"
                variant="outlined"
              />
              <v-switch
                v-if="settings.preset === 'personal'"
                v-model="form.personal_approval_force_mfa"
                :label="t('guard.settings.personalApprovalForceMfa')"
                :hint="t('guard.settings.personalApprovalForceMfaHint')"
                color="primary"
                persistent-hint
                data-test="personal-approval-force-mfa"
                class="guard-settings__runtime-mfa"
              />
              <template v-if="settings.preset !== 'personal'">
                <v-text-field
                  v-model.number="form.nudge_interval_minutes"
                  type="number"
                  min="5"
                  max="1440"
                  :label="t('guard.settings.nudgeInterval')"
                  variant="outlined"
                />
                <v-text-field
                  v-model="form.daily_digest_time"
                  :label="t('guard.settings.dailyDigest')"
                  placeholder="09:00"
                  variant="outlined"
                />
                <v-text-field
                  v-model="form.approval_backend"
                  :label="t('guard.settings.approvalBackend')"
                  variant="outlined"
                />
              </template>
            </div>

            <v-divider class="my-4" />
            <div class="text-subtitle-1 mb-2">{{ t('guard.settings.shellTitle') }}</div>
            <div class="guard-settings__grid guard-settings__risk-grid">
              <v-select
                v-model="form.shell_danger_command_mode"
                :items="shellModeItems"
                :label="t('guard.settings.shellMode')"
                variant="outlined"
              />
              <v-switch
                v-model="form.agent_risk_bump"
                :label="t('guard.settings.agentRiskBump')"
                color="primary"
                hide-details
              />
              <v-switch
                :model-value="form.shell_ai_enabled"
                :label="t('guard.settings.aiEnabled')"
                color="primary"
                hide-details
                @update:model-value="onAiEnabledChange"
              />
              <v-select
                v-if="form.shell_ai_enabled"
                :model-value="form.shell_ai_connector"
                :items="aiProviderItems"
                :loading="aiProvidersLoading"
                :error-messages="aiProvidersError"
                :label="t('guard.settings.aiConnector')"
                :hint="t('guard.settings.aiConnectorHint')"
                :no-data-text="t('guard.settings.aiProvidersEmpty')"
                item-title="title"
                item-value="value"
                persistent-hint
                variant="outlined"
                data-test="ai-provider-select"
                @update:menu="onAiProviderMenu"
                @update:model-value="onAiProviderChange"
              />
              <v-select
                v-if="form.shell_ai_enabled"
                :model-value="form.shell_ai_model"
                :items="aiModelItems"
                :loading="aiModelsLoading"
                :error-messages="aiModelsError"
                :disabled="!form.shell_ai_connector"
                :label="t('guard.settings.aiModel')"
                :hint="t('guard.settings.aiModelHint')"
                :no-data-text="form.shell_ai_connector ? t('guard.settings.aiModelsEmpty') : t('guard.settings.aiModelNeedsProvider')"
                item-title="title"
                item-value="value"
                clearable
                persistent-hint
                variant="outlined"
                data-test="ai-model-select"
                @update:menu="onAiModelMenu"
                @update:model-value="onAiModelChange"
              />
              <v-text-field
                v-if="form.shell_ai_enabled"
                v-model.number="form.shell_ai_threshold"
                type="number"
                step="0.05"
                min="0"
                max="1"
                :label="t('guard.settings.aiThreshold')"
                variant="outlined"
              />
              <v-text-field
                v-if="form.shell_ai_enabled"
                v-model.number="form.shell_ai_timeout_s"
                type="number"
                min="1"
                max="30"
                :label="t('guard.settings.aiTimeout')"
                variant="outlined"
              />
            </div>

            <div class="d-flex justify-end ga-2 mt-4">
              <v-btn variant="text" :disabled="saving" @click="load">
                {{ t('common.actions.refresh') }}
              </v-btn>
              <v-btn type="submit" color="primary" :loading="saving">
                {{ t('common.actions.save') }}
              </v-btn>
            </div>
          </v-form>
        </v-card-text>
      </v-card>

      <v-card class="mt-4" variant="outlined">
        <v-card-title>{{ t('guard.settings.policyTitle') }}</v-card-title>
        <v-card-text>
          <div class="guard-settings__grid">
            <v-autocomplete
              v-model="policyEditor.kind_id"
              :items="kindOptions"
              item-title="label"
              item-value="id"
              :label="t('guard.settings.policyKind')"
              variant="outlined"
            />
            <v-select
              v-model.number="policyEditor.risk"
              :items="riskOptions"
              :label="t('guard.settings.policyRisk')"
              variant="outlined"
            />
            <v-select
              v-model="policyEditor.scope_kind"
              :items="scopeOptions"
              :label="t('guard.settings.policyScope')"
              variant="outlined"
            />
            <v-autocomplete
              v-if="policyEditor.scope_kind === 'group'"
              v-model="policyEditor.group_id"
              :items="groupOptions"
              item-title="name"
              item-value="id"
              :label="t('guard.settings.policyGroup')"
              variant="outlined"
            />
            <v-select
              v-model="policyEditor.outcome"
              :items="outcomeOptions"
              :label="t('guard.settings.policyOutcome')"
              variant="outlined"
            />
            <v-select
              v-if="policyEditor.outcome === 'confirm'"
              v-model="policyEditor.confirm_strength"
              :items="strengthOptions"
              :label="t('guard.settings.policyStrength')"
              variant="outlined"
            />
            <v-select
              v-if="policyEditor.outcome === 'approval'"
              v-model="policyEditor.reviewer_source"
              :items="reviewerOptions"
              :label="t('guard.settings.policyReviewer')"
              variant="outlined"
            />
            <v-text-field
              v-if="policyEditor.outcome === 'approval'"
              v-model.number="policyEditor.required"
              type="number"
              min="1"
              max="20"
              :label="t('guard.settings.policyRequired')"
              variant="outlined"
            />
            <v-text-field
              v-if="policyEditor.outcome === 'confirm'"
              v-model.number="policyEditor.cooldown_seconds"
              type="number"
              min="0"
              max="300"
              :label="t('guard.settings.policyCooldown')"
              variant="outlined"
            />
            <v-switch
              v-model="policyEditor.step_up_required"
              :label="t('guard.settings.policyStepUp')"
              color="primary"
              hide-details
            />
            <v-switch
              v-model="policyEditor.grantable"
              :label="t('guard.settings.policyGrantable')"
              color="primary"
              hide-details
            />
          </div>
          <div class="d-flex justify-end ga-2 mt-4">
            <v-btn variant="text" :disabled="policySaving" @click="loadPolicies">
              {{ t('common.actions.refresh') }}
            </v-btn>
            <v-btn color="primary" :loading="policySaving" @click="savePolicy">
              {{ t('guard.settings.policySave') }}
            </v-btn>
          </div>
          <v-table v-if="policyOverrides.length" density="compact" class="mt-4">
            <thead>
              <tr>
                <th>{{ t('guard.settings.policyKind') }}</th>
                <th>{{ t('guard.settings.policyRisk') }}</th>
                <th>{{ t('guard.settings.policyScope') }}</th>
                <th>{{ t('guard.settings.policyOutcome') }}</th>
                <th>{{ t('guard.settings.policyVersion') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in policyOverrides" :key="row.id">
                <td>{{ kindLabel(row.kind_id) }}</td>
                <td>{{ riskLabel(row.risk) }}</td>
                <td>{{ row.scope_kind ? `${row.scope_kind}:${row.scope_id}` : t('guard.settings.policyScopeGlobal') }}</td>
                <td>{{ outcomeLabel(row.policy.outcome) }}</td>
                <td>v{{ row.version }}</td>
              </tr>
            </tbody>
          </v-table>
          <div v-else class="text-medium-emphasis mt-4">{{ t('guard.settings.policyEmpty') }}</div>
        </v-card-text>
      </v-card>
    </template>

    <v-dialog v-model="presetDialog" max-width="560">
      <v-card>
        <v-card-title>{{ t('guard.settings.applyPreset') }}</v-card-title>
        <v-card-text>
          <v-alert type="warning" variant="tonal" class="mb-3">
            {{ t('guard.settings.applyPresetWarning') }}
          </v-alert>
          <v-table v-if="presetDiffRows.length" density="compact" class="mb-3 guard-settings__diff">
            <thead>
              <tr>
                <th>{{ t('guard.settings.diffKind') }}</th>
                <th>{{ t('guard.settings.diffRisk') }}</th>
                <th>{{ t('guard.settings.diffBefore') }}</th>
                <th>{{ t('guard.settings.diffAfter') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in presetDiffRows" :key="`${row.kind_id}-${row.risk}`">
                <td>{{ row.kind_id }}</td>
                <td>{{ row.risk }}</td>
                <td>{{ row.before }}</td>
                <td>{{ row.after }}</td>
              </tr>
            </tbody>
          </v-table>
          <v-select
            v-model="stepUpMethod"
            :items="stepUpMethods"
            :label="t('guard.settings.stepUpMethod')"
            variant="outlined"
          />
          <v-text-field
            v-model="stepUpCode"
            :label="t('guard.settings.stepUpCode')"
            variant="outlined"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="presetDialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="applyingPreset" @click="applyPreset">
            {{ t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="saveDialog" max-width="520">
      <v-card>
        <v-card-title>{{ t('guard.settings.saveStepUpTitle') }}</v-card-title>
        <v-card-text>
          <v-alert type="warning" variant="tonal" class="mb-3">
            {{ t('guard.settings.saveStepUpWarning') }}
          </v-alert>
          <v-select
            v-model="stepUpMethod"
            :items="stepUpMethods"
            :label="t('guard.settings.stepUpMethod')"
            variant="outlined"
          />
          <v-text-field
            v-model="stepUpCode"
            :label="t('guard.settings.stepUpCode')"
            variant="outlined"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="saveDialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="saving" @click="applyRuntimeSave">
            {{ t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="policyStepUpDialog" max-width="520">
      <v-card>
        <v-card-title>{{ t('guard.settings.policyStepUpTitle') }}</v-card-title>
        <v-card-text>
          <v-alert type="warning" variant="tonal" class="mb-3">
            {{ t('guard.settings.policyStepUpWarning') }}
          </v-alert>
          <v-select
            v-model="stepUpMethod"
            :items="stepUpMethods"
            :label="t('guard.settings.stepUpMethod')"
            variant="outlined"
          />
          <v-text-field
            v-model="stepUpCode"
            :label="t('guard.settings.stepUpCode')"
            variant="outlined"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="policyStepUpDialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="policySaving" @click="applyPolicySave">
            {{ t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'

withDefaults(defineProps<{ embedded?: boolean }>(), {
  embedded: false,
})
import message from '@/scripts/utils/message'
import nodeGroupApi from '@/shared/api/node_group'
import { useLlmProviderModels } from './composables/useLlmProviderModels'
import {
  guardApplyPreset,
  guardPolicies,
  guardPresetDiff,
  guardPresets,
  guardRuntimeSettings,
  guardSavePolicy,
  guardUpdateRuntimeSettings,
  type GuardKindOption,
  type GuardPolicyOverride,
  type GuardPresetDiffRow,
  type GuardRuntimeSettings,
} from '@/shared/api/guard'

const { t } = useI18n()

const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const applyingPreset = ref(false)
const presetDialog = ref(false)
const saveDialog = ref(false)
const stepUpCode = ref('')
const stepUpMethod = ref('totp')
const stepUpMethods = computed(() => [
  { title: t('guard.settings.methodTotp'), value: 'totp' },
  { title: t('guard.settings.methodEmail'), value: 'email' },
])

const presets = ref<string[]>([])
const selectedPreset = ref('')
const presetDiffRows = ref<GuardPresetDiffRow[]>([])
const policySaving = ref(false)
const policyStepUpDialog = ref(false)
const kindOptions = ref<Array<{ id: string; label: string }>>([])
const policyOverrides = ref<GuardPolicyOverride[]>([])
const groupOptions = ref<Array<{ id: number; name: string }>>([])
const policyEditor = reactive({
  kind_id: '',
  risk: 3,
  scope_kind: 'global',
  group_id: null as number | null,
  outcome: 'approval',
  confirm_strength: 'click',
  reviewer_source: 'permission:guard.review',
  required: 1,
  cooldown_seconds: 0,
  step_up_required: false,
  grantable: false,
})
const settings = reactive<GuardRuntimeSettings>({
  preset: 'personal',
  receipt_ttl_seconds: 120,
  challenge_ttl_seconds: 600,
  offline_ticket_ttl_seconds: 900,
  cooldown_default_seconds: 10,
  personal_approval_force_mfa: false,
  agent_risk_bump: false,
  grant_suggest_threshold: 3,
  nudge_interval_minutes: 30,
  daily_digest_time: '09:00',
  approval_backend: 'builtin',
  approval_backend_by_kind: {},
  shell_danger_command_mode: 'off',
  shell_ai_enabled: false,
  shell_ai_connector: '',
  shell_ai_model: '',
  shell_ai_threshold: 0.6,
  shell_ai_timeout_s: 8,
})
const form = reactive({ ...settings })

const {
  providers: aiProviders,
  models: aiModels,
  providersLoading: aiProvidersLoading,
  modelsLoading: aiModelsLoading,
  providersError: aiProvidersError,
  modelsError: aiModelsError,
  reload: reloadAiOptions,
  reloadModels: reloadAiModels,
  handleProviderChange: loadAiModelsForProvider,
} = useLlmProviderModels({
  providerKey: () => form.shell_ai_connector,
  onProviderChanged: () => {
    form.shell_ai_model = ''
  },
})

const aiProviderItems = computed(() => {
  const items = aiProviders.value.map((provider) => ({
    title: provider.title,
    value: provider.value,
  }))
  const current = form.shell_ai_connector
  if (current && !items.some((item) => item.value === current)) {
    items.unshift({ title: current, value: current })
  }
  return items
})

const aiModelItems = computed(() => {
  const items = aiModels.value.map((model) => ({
    title: model.title,
    value: model.value,
  }))
  const current = form.shell_ai_model
  if (current && !items.some((item) => item.value === current)) {
    items.unshift({ title: current, value: current })
  }
  return items
})

function onAiEnabledChange(value: unknown): void {
  form.shell_ai_enabled = Boolean(value)
  if (form.shell_ai_enabled && aiProviders.value.length === 0) {
    void reloadAiOptions()
  }
}

function onAiProviderMenu(open: boolean): void {
  if (open) void reloadAiOptions()
}

function onAiModelMenu(open: boolean): void {
  if (open && form.shell_ai_connector) {
    void reloadAiModels(form.shell_ai_connector)
  }
}

async function onAiProviderChange(value: unknown): Promise<void> {
  const next = typeof value === 'string' ? value : ''
  if (next === form.shell_ai_connector) return
  form.shell_ai_connector = next
  await loadAiModelsForProvider(next)
}

function onAiModelChange(value: unknown): void {
  form.shell_ai_model = typeof value === 'string' ? value : ''
}

const presetItems = computed(() =>
  presets.value.map((preset) => ({
    title: t(`guard.settings.presets.${preset}`),
    value: preset,
  })),
)
const shellModeItems = computed(() => [
  { title: t('guard.settings.shellModes.off'), value: 'off' },
  { title: t('guard.settings.shellModes.warn'), value: 'warn' },
  { title: t('guard.settings.shellModes.block'), value: 'block' },
  { title: t('guard.settings.shellModes.ai'), value: 'ai' },
])
const riskOptions = computed(() =>
  [1, 2, 3, 4].map((risk) => ({ title: t(`guard.risk.${risk}`), value: risk })),
)
const scopeOptions = computed(() => [
  { title: t('guard.settings.policyScopeGlobal'), value: 'global' },
  { title: t('guard.settings.policyScopeGroup'), value: 'group' },
])
const outcomeOptions = computed(() => [
  { title: t('guard.settings.policyOutcomes.pass'), value: 'pass' },
  { title: t('guard.settings.policyOutcomes.confirm'), value: 'confirm' },
  { title: t('guard.settings.policyOutcomes.approval'), value: 'approval' },
])
const strengthOptions = computed(() => [
  { title: t('guard.settings.policyStrengths.click'), value: 'click' },
  { title: t('guard.settings.policyStrengths.type_phrase'), value: 'type_phrase' },
  { title: t('guard.settings.policyStrengths.step_up'), value: 'step_up' },
])
const reviewerOptions = computed(() => [
  { title: t('guard.settings.policyReviewers.scopeReviewers'), value: 'scope_reviewers' },
  { title: t('guard.settings.policyReviewers.admin'), value: 'role:admin' },
  { title: t('guard.settings.policyReviewers.superAdmin'), value: 'role:super_admin' },
  { title: t('guard.settings.policyReviewers.reviewPermission'), value: 'permission:guard.review' },
])

function kindLabel(kindId: string): string {
  const key = `guard.kindLabels.${kindId}`
  return t(key) === key ? kindId : t(key)
}

function riskLabel(risk: number): string {
  return t(`guard.risk.${risk}`)
}

function outcomeLabel(outcome: unknown): string {
  const value = String(outcome || '')
  return ['pass', 'confirm', 'approval'].includes(value)
    ? t(`guard.settings.policyOutcomes.${value}`)
    : value
}

function parseReviewerSource(value: string): { kind: string; value: string } {
  const [kind, ...rest] = value.split(':')
  return { kind, value: rest.join(':') }
}

function assign(source: GuardRuntimeSettings): void {
  Object.assign(settings, source)
  Object.assign(form, source)
  selectedPreset.value = source.preset
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = ''
  try {
    const [runtime, presetData] = await Promise.all([guardRuntimeSettings(), guardPresets()])
    assign(runtime)
    presets.value = presetData.items.map((item) => item.id)
    if (!presets.value.includes(runtime.preset)) presets.value.push(runtime.preset)
    await Promise.all([
      loadPolicies(),
      runtime.shell_ai_enabled ? reloadAiOptions() : Promise.resolve(),
    ])
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : String(error)
  } finally {
    loading.value = false
  }
}

async function loadPolicies(): Promise<void> {
  try {
    const policyData = await guardPolicies()
    kindOptions.value = (policyData.kinds ?? []).map((kind: GuardKindOption) => ({
      id: kind.id,
      label: kindLabel(kind.id),
    }))
    policyOverrides.value = policyData.items ?? []
    try {
      const groupData = (await nodeGroupApi.getNodeGroupListApi({
        page: 1,
        pageSize: 500,
      })) as { data?: { list?: Array<{ id: number; name: string }> } }
      groupOptions.value = (groupData?.data?.list ?? []).map((group) => ({
        id: Number(group.id),
        name: String(group.name),
      }))
    } catch {
      // 无集群读取权限时仍允许编辑全局策略；集群范围选项不可用。
      groupOptions.value = []
    }
  } catch (error) {
    message.showError(null, error instanceof Error ? error.message : String(error))
  }
}

function buildPolicyPayload(): Record<string, unknown> {
  const stages =
    policyEditor.outcome === 'approval'
      ? [
          {
            sources: [parseReviewerSource(policyEditor.reviewer_source)],
            quorum: 'n',
            required: Number(policyEditor.required) || 1,
          },
        ]
      : []
  return {
    outcome: policyEditor.outcome,
    confirm_strength:
      policyEditor.outcome === 'confirm' ? policyEditor.confirm_strength : 'click',
    step_up_required: policyEditor.step_up_required,
    cooldown_seconds: Number(policyEditor.cooldown_seconds) || 0,
    stages,
    degrade: 'full',
    break_glass: true,
    grantable: policyEditor.grantable,
    allow_self_approval: false,
    transfer: 'readonly_ok',
  }
}

async function savePolicy(): Promise<void> {
  if (!policyEditor.kind_id) {
    message.showWarning(null, t('guard.settings.policyKindRequired'))
    return
  }
  if (policyEditor.scope_kind === 'group' && !policyEditor.group_id) {
    message.showWarning(null, t('guard.settings.policyGroupRequired'))
    return
  }
  if (policyEditor.risk === 4 && policyEditor.grantable) {
    policyStepUpDialog.value = true
    return
  }
  await applyPolicySave()
}

async function applyPolicySave(): Promise<void> {
  policySaving.value = true
  try {
    await guardSavePolicy({
      kind_id: policyEditor.kind_id,
      risk: policyEditor.risk,
      scope:
        policyEditor.scope_kind === 'group' && policyEditor.group_id
          ? { kind: 'group', id: String(policyEditor.group_id) }
          : null,
      policy: buildPolicyPayload(),
      step_up_code: stepUpCode.value,
      step_up_method: stepUpMethod.value,
    })
    policyStepUpDialog.value = false
    stepUpCode.value = ''
    message.showSuccess(null, t('guard.settings.policySaved'))
    await loadPolicies()
  } catch (error) {
    message.showError(null, error instanceof Error ? error.message : String(error))
  } finally {
    policySaving.value = false
  }
}

async function previewPreset(): Promise<void> {
  try {
    presetDiffRows.value = await guardPresetDiff(selectedPreset.value)
    if (!presetDiffRows.value.length) {
      message.showInfo(null, t('guard.settings.noPresetDiff'))
      return
    }
    presetDialog.value = true
  } catch (error) {
    message.showError(null, error instanceof Error ? error.message : String(error))
  }
}

async function applyPreset(): Promise<void> {
  if (!stepUpCode.value.trim()) {
    message.showWarning(null, t('guard.settings.stepUpRequired'))
    return
  }
  applyingPreset.value = true
  try {
    await guardApplyPreset(selectedPreset.value, {
      step_up_code: stepUpCode.value.trim(),
      step_up_method: stepUpMethod.value,
    })
    presetDialog.value = false
    stepUpCode.value = ''
    presetDiffRows.value = []
    message.showSuccess(null, t('guard.settings.presetApplied'))
    await load()
  } catch (error) {
    message.showError(null, error instanceof Error ? error.message : String(error))
  } finally {
    applyingPreset.value = false
  }
}

function save(): void {
  stepUpCode.value = ''
  saveDialog.value = true
}

async function applyRuntimeSave(): Promise<void> {
  if (!stepUpCode.value.trim()) {
    message.showWarning(null, t('guard.settings.stepUpRequired'))
    return
  }
  saving.value = true
  try {
    const payload = {
      ...form,
      step_up_code: stepUpCode.value.trim(),
      step_up_method: stepUpMethod.value,
    }
    delete (payload as { preset?: string }).preset
    const updated = await guardUpdateRuntimeSettings(
      payload as Parameters<typeof guardUpdateRuntimeSettings>[0],
    )
    assign(updated)
    saveDialog.value = false
    stepUpCode.value = ''
    message.showSuccess(null, t('guard.settings.saved'))
  } catch (error) {
    message.showError(null, error instanceof Error ? error.message : String(error))
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.guard-settings__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
}
.guard-settings__runtime-grid {
  align-items: start;
}
.guard-settings__runtime-mfa {
  grid-column: 1 / -1;
}
.guard-settings__risk-grid {
  align-items: start;
}
.guard-settings__risk-grid :deep(.v-switch .v-selection-control) {
  min-height: 48px;
}
.guard-settings__select {
  min-width: 220px;
  max-width: 320px;
}
.guard-settings__diff {
  max-height: 280px;
  overflow: auto;
}
</style>
