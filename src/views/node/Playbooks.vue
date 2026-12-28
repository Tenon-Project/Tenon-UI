<template>
  <section class="sm-page sm-page--wide playbook-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-book-play-outline</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('playbook.title') }}</h1>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="loadAll">
          {{ $t('common.actions.refresh') }}
        </v-btn>
        <v-btn v-if="canEdit" color="primary" prepend-icon="mdi-plus" @click="openTemplateDialog()">
          {{ $t('playbook.createTemplate') }}
        </v-btn>
        <v-btn v-if="canEdit" color="primary" prepend-icon="mdi-playlist-plus" @click="openPlaybookDialog()">
          {{ $t('playbook.createPlaybook') }}
        </v-btn>
      </div>
    </header>

    <section class="sm-panel">
      <div class="sm-panel__body">
        <div class="sm-toolbar playbook-toolbar">
          <v-text-field
            v-model="search"
            class="search"
            density="compact"
            variant="outlined"
            prepend-inner-icon="mdi-magnify"
            hide-details
            :placeholder="$t('common.actions.search')"
            @keyup.enter="loadAll"
          />
          <v-btn variant="tonal" prepend-icon="mdi-magnify" @click="loadAll">
            {{ $t('common.actions.search') }}
          </v-btn>
        </div>

        <v-tabs v-model="activeTab" density="comfortable">
          <v-tab value="templates">{{ $t('playbook.tabs.templates') }}</v-tab>
          <v-tab value="playbooks">{{ $t('playbook.tabs.playbooks') }}</v-tab>
        </v-tabs>

        <v-window v-model="activeTab" class="playbook-window">
          <v-window-item value="templates">
            <v-data-table
              class="sm-list-table--page"
              :headers="templateHeaders"
              :items="templates"
              hide-no-data
              item-value="uuid"
              density="comfortable"
            >
              <template #thead="{ columns, items: visibleRows }">
                <AppTableState
                  :columns="columns"
                  :empty="visibleRows.length === 0"
                  :loading="loading"
                  :rows="5"
                  :illustration="search.trim() ? 'no-search-results' : 'no-pipelines'"
                />
              </template>
              <template #item.audit_level="{ item }">
                <v-chip size="small" variant="tonal">{{ auditLevelText(item.audit_level) }}</v-chip>
              </template>
              <template #item.params_schema="{ item }">
                <v-chip size="small" variant="tonal">{{ Array.isArray(item.params_schema) ? item.params_schema.length : 0 }}</v-chip>
              </template>
              <template #item.actions="{ item }">
                <div class="table-actions">
                  <v-btn
                    v-if="canEdit"
                    icon="mdi-pencil"
                    size="small"
                    variant="text"
                    :title="$t('common.actions.edit')"
                    @click="openTemplateDialog(item)"
                  />
                  <v-btn
                    v-if="canEdit"
                    icon="mdi-delete"
                    size="small"
                    variant="text"
                    color="error"
                    :title="$t('common.actions.delete')"
                    @click="deleteTemplate(item)"
                  />
                </div>
              </template>
            </v-data-table>
          </v-window-item>

          <v-window-item value="playbooks">
            <v-data-table
              class="sm-list-table--page"
              :headers="playbookHeaders"
              :items="playbooks"
              hide-no-data
              item-value="uuid"
              density="comfortable"
            >
              <template #thead="{ columns, items: visibleRows }">
                <AppTableState
                  :columns="columns"
                  :empty="visibleRows.length === 0"
                  :loading="loading"
                  :rows="5"
                  :illustration="search.trim() ? 'no-search-results' : 'no-pipelines'"
                />
              </template>
              <template #item.steps="{ item }">
                <v-chip size="small" variant="tonal">{{ Array.isArray(item.steps) ? item.steps.length : 0 }}</v-chip>
              </template>
              <template #item.actions="{ item }">
                <div class="table-actions">
                  <v-btn
                    v-if="canRun"
                    icon="mdi-play"
                    size="small"
                    variant="text"
                    color="primary"
                    :title="$t('playbook.actions.run')"
                    @click="openRunDialog(item)"
                  />
                  <v-btn
                    v-if="canEdit"
                    icon="mdi-pencil"
                    size="small"
                    variant="text"
                    :title="$t('common.actions.edit')"
                    @click="openPlaybookDialog(item)"
                  />
                  <v-btn
                    v-if="canEdit"
                    icon="mdi-delete"
                    size="small"
                    variant="text"
                    color="error"
                    :title="$t('common.actions.delete')"
                    @click="deletePlaybook(item)"
                  />
                </div>
              </template>
            </v-data-table>
          </v-window-item>
        </v-window>
      </div>
    </section>

    <v-dialog v-model="templateDialog" width="calc(100vw - 24px)" max-width="900" scrollable>
      <v-card>
        <v-card-title>{{ templateForm.uuid ? $t('playbook.template.editTitle') : $t('playbook.createTemplate') }}</v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="12" md="6">
              <v-text-field
                v-model="templateForm.name"
                required
                :label="$t('playbook.fields.name')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                :error-messages="templateErrors.name"
                @update:model-value="templateErrors.name = []"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-select
                v-model="templateForm.audit_level"
                :items="auditLevelItems"
                :label="$t('playbook.fields.auditLevel')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="12">
              <v-text-field v-model="templateForm.description" :label="$t('playbook.fields.description')" variant="outlined" density="comfortable" hide-details="auto" />
            </v-col>
            <v-col cols="12">
              <ClusterCommand
                v-model="templateForm.body"
                :label="$t('playbook.fields.content')"
                label-icon="mdi-script-text-outline"
                :min-height="200"
                :max-height="500"
                :error-messages="templateErrors.body"
                @update:model-value="templateErrors.body = []"
              />
            </v-col>
            <v-col cols="12">
              <CodeEditor
                v-model="templateForm.paramsSchemaText"
                language="json"
                schema-id="playbook-params"
                :label="$t('playbook.fields.paramsSchema')"
                :height="180"
                :error-messages="templateErrors.paramsSchemaText"
                @update:model-value="templateErrors.paramsSchemaText = []"
              />
            </v-col>
          </v-row>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="templateDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="saving" @click="saveTemplate">{{ $t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="playbookDialog" width="calc(100vw - 24px)" max-width="1100" scrollable>
      <v-card>
        <v-card-title>{{ playbookForm.uuid ? $t('playbook.playbook.editTitle') : $t('playbook.playbook.createTitle') }}</v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="12" md="6">
              <v-text-field
                v-model="playbookForm.name"
                required
                :label="$t('playbook.fields.name')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                :error-messages="playbookErrors.name"
                @update:model-value="playbookErrors.name = []"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-text-field v-model="playbookForm.description" :label="$t('playbook.fields.description')" variant="outlined" density="comfortable" hide-details="auto" />
            </v-col>
          </v-row>

          <div class="steps-heading">
            <h2>{{ $t('playbook.steps.heading') }}</h2>
            <v-btn size="small" variant="tonal" prepend-icon="mdi-plus" @click="addStep">{{ $t('playbook.steps.add') }}</v-btn>
          </div>

          <div v-if="playbookForm.steps.length" class="steps-list">
            <div v-for="(step, index) in playbookForm.steps" :key="step.localId" class="step-row">
              <div class="step-row__index">{{ index + 1 }}</div>
              <v-text-field v-model="step.name" :label="$t('playbook.steps.name')" variant="outlined" density="compact" hide-details />
              <v-select
                v-model="step.template_uuid"
                required
                :items="templateOptions"
                item-title="title"
                item-value="value"
                :label="$t('playbook.steps.template')"
                variant="outlined"
                density="compact"
                hide-details="auto"
                :error-messages="stepErrors[index]?.template_uuid || []"
                @update:model-value="clearStepError(index, 'template_uuid')"
              />
              <v-select
                v-model="step.on_failure"
                :items="failureItems"
                :label="$t('playbook.steps.failurePolicy')"
                variant="outlined"
                density="compact"
                hide-details
              />
              <v-text-field v-model="step.register_as" :label="$t('playbook.steps.registerVar')" variant="outlined" density="compact" hide-details />
              <v-btn icon="mdi-delete" size="small" variant="text" color="error" @click="removeStep(index)" />
              <CodeEditor
                v-model="step.paramsOverrideText"
                language="json"
                schema-id="playbook-params-override"
                :label="$t('playbook.steps.paramsOverride')"
                :height="120"
                :error-messages="stepErrors[index]?.paramsOverrideText || []"
                @update:model-value="clearStepError(index, 'paramsOverrideText')"
              />
            </div>
          </div>
          <AppEmptyState v-else compact illustration="no-pipelines" :title="$t('playbook.steps.empty')" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="playbookDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="saving" @click="savePlaybook">{{ $t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="runDialog" width="calc(100vw - 24px)" max-width="620" scrollable>
      <v-card>
        <v-card-title>{{ $t('playbook.run.title') }}</v-card-title>
        <v-card-text>
          <div class="playbook-run__target" aria-live="polite">
            <span>{{ $t('clusterWorkspace.targetDomain') }}</span>
            <strong>{{ workspaceTargetGroupName || $t('clusterWorkspace.selectTarget') }}</strong>
          </div>
          <div v-if="runErrors.target_group.length" class="text-error text-caption mt-2">
            {{ runErrors.target_group[0] }}
          </div>
          <div class="run-parameters-heading">
            <div>
              <strong>{{ $t('playbook.run.variables') }}</strong>
              <p>{{ $t('playbook.run.variablesHint') }}</p>
            </div>
          </div>
          <runtime-parameter-fields
            v-if="runParameterDefinitions.length"
            v-model="runForm.variables"
            :definitions="runParameterDefinitions"
            :errors="runErrors.variables"
            @change="clearRunVariableError"
          />
          <v-alert v-else type="info" variant="tonal" density="compact" class="run-parameters-empty">
            {{ $t('playbook.run.noVariables') }}
          </v-alert>
          <div class="run-options">
            <v-switch
              v-model="runForm.dryRun"
              color="warning"
              density="comfortable"
              hide-details
              :label="$t('playbook.run.dryRun')"
            />
            <v-chip
              v-if="dangerousDetected"
              color="error"
              size="small"
              variant="tonal"
              prepend-icon="mdi-alert"
            >
              {{ $t('playbook.run.dangerousWarning') }}
            </v-chip>
          </div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="runDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="running" @click="runPlaybook">{{ $t('playbook.actions.run') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="runDetailDialog" width="calc(100vw - 24px)" max-width="900" scrollable>
      <v-card>
        <v-card-title>{{ $t('playbook.run.detailTitle') }}</v-card-title>
        <v-card-text v-if="runDetail">
          <div class="run-summary">
            <v-chip variant="tonal" color="primary">{{ runDetail.status }}</v-chip>
            <span>{{ runDetail.playbook_name }}</span>
            <span>{{ runDetail.target_group_name }}</span>
          </div>
          <v-table density="compact">
            <thead>
              <tr>
                <th class="text-left">{{ $t('playbook.runDetail.step') }}</th>
                <th class="text-left">{{ $t('playbook.runDetail.status') }}</th>
                <th class="text-left">{{ $t('playbook.runDetail.executionRecord') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="step in runDetail.step_runs || []" :key="step.uuid">
                <td>{{ step.step_order }}. {{ step.step_name }}</td>
                <td>{{ step.status }}</td>
                <td>{{ step.execute_uuid || '-' }}</td>
              </tr>
            </tbody>
          </v-table>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="runDetailDialog = false">{{ $t('common.actions.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="previewDialog" width="calc(100vw - 24px)" max-width="980" scrollable>
      <v-card>
        <v-card-title>{{ $t('playbook.run.dryRun') }}</v-card-title>
        <v-card-text v-if="dryRunPreview">
          <div class="run-summary">
            <v-chip color="primary" variant="tonal">
              {{ dryRunPreview.target.group_name }} · {{ dryRunPreview.target.node_count }}
            </v-chip>
            <v-chip
              :color="dryRunPreview.risk_summary.total > 0 ? 'error' : 'success'"
              variant="tonal"
            >
              {{ dryRunPreview.risk_summary.effective_audit_level }} · {{ dryRunPreview.risk_summary.total }}
            </v-chip>
          </div>
          <div class="preview-nodes">
            <v-chip
              v-for="node in dryRunPreview.target.nodes"
              :key="node.uuid"
              size="small"
              variant="outlined"
            >
              {{ node.name }}
            </v-chip>
          </div>
          <v-table class="preview-table" density="compact">
            <thead>
              <tr>
                <th class="text-left">{{ $t('playbook.runDetail.step') }}</th>
                <th class="text-left">{{ $t('playbook.fields.content') }}</th>
                <th class="text-left">{{ $t('playbook.run.dangerousWarning') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="step in dryRunPreview.steps" :key="step.order">
                <td>{{ step.order + 1 }}. {{ step.name }}</td>
                <td><code class="preview-command">{{ step.rendered_command }}</code></td>
                <td>
                  <div v-if="step.risks.length" class="preview-risks">
                    <v-chip
                      v-for="risk in step.risks"
                      :key="`${risk.pattern_id}:${risk.matched_line}`"
                      color="error"
                      size="small"
                      variant="tonal"
                    >
                      {{ risk.pattern_name }}
                    </v-chip>
                  </div>
                  <span v-else>-</span>
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="previewDialog = false">{{ $t('common.actions.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </section>
</template>

<script setup lang="ts">
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { hasPermission } from '@/shared/session/user'
import AppTableState from '@/components/common/AppTableState.vue'
import { playbookApi } from '@/shared/api/playbook'
import { verifyCommandApi } from '@/shared/api/clusterTask'
import ClusterCommand from '@/components/cluster/form/ClusterCommand.vue'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import RuntimeParameterFields, { type RuntimeParameterDefinition, type RuntimeParameterType } from '@/components/playbook/RuntimeParameterFields.vue'
import { useClusterWorkspaceContext } from '@/modules/groups/workspace/context'

interface StepForm {
  localId: string
  name: string
  template_uuid: string
  paramsOverrideText: string
  on_failure: string
  register_as: string
}

type JsonObject = Record<string, unknown>

interface ApiResponse<T> {
  data?: T
}

interface PageResult<T> {
  list?: T[]
}

interface PlaybookTemplate {
  uuid: string
  name?: string
  description?: string
  body?: string
  params_schema?: unknown[]
  audit_level?: string
  version?: number
}

interface PlaybookStepPayload {
  order?: number
  name?: string
  template_uuid?: string
  params_override?: JsonObject
  on_failure?: string
  register_as?: string
}

interface PlaybookItem {
  uuid: string
  name?: string
  description?: string
  owner?: string
  steps?: PlaybookStepPayload[]
}

interface ParameterSchemaItem {
  name?: unknown
  type?: unknown
  required?: unknown
  description?: unknown
  default?: unknown
  choices?: unknown
}

interface SerializedStep {
  order: number
  name: string
  template_uuid: string
  params_override: JsonObject
  on_failure: string
  register_as: string
}

interface PlaybookRunPayload extends JsonObject {
  target_group: number
  variables: JsonObject
  audit_level?: 'dry_run'
}

interface PlaybookDryRunRisk {
  pattern_id: string
  pattern_name: string
  matched_line: string
  matched_text: string
}

interface PlaybookDryRunPreview {
  mode: 'dry_run'
  playbook: { uuid: string; name: string }
  target: {
    group_id: number
    group_name: string
    node_count: number
    nodes: Array<{ uuid: string; name: string }>
  }
  steps: Array<{
    order: number
    name: string
    rendered_command: string
    risks: PlaybookDryRunRisk[]
  }>
  risk_summary: {
    total: number
    stored_audit_level: string
    effective_audit_level: string
  }
}

type RunPlaybookResponse = { run_uuid: string } | PlaybookDryRunPreview

function isDryRunPreview(
  value: RunPlaybookResponse | undefined,
): value is PlaybookDryRunPreview {
  return Boolean(value && 'mode' in value && value.mode === 'dry_run')
}

interface PlaybookStepRun {
  uuid?: string
  step_order?: number
  step_name?: string
  status?: string
  execute_uuid?: string
}

interface PlaybookRunDetail {
  status?: string
  playbook_name?: string
  target_group_name?: string
  step_runs?: PlaybookStepRun[]
}

const { t } = useI18n()
const workspace = useClusterWorkspaceContext()

const activeTab = ref('templates')
const loading = ref(false)
const saving = ref(false)
const running = ref(false)
const search = ref('')
const templates = ref<PlaybookTemplate[]>([])
const playbooks = ref<PlaybookItem[]>([])
const templateDialog = ref(false)
const playbookDialog = ref(false)
const runDialog = ref(false)
const runDetailDialog = ref(false)
const previewDialog = ref(false)
const selectedPlaybook = ref<PlaybookItem | null>(null)
const runDetail = ref<PlaybookRunDetail | null>(null)
const dryRunPreview = ref<PlaybookDryRunPreview | null>(null)

const templateForm = reactive({
  uuid: '',
  name: '',
  description: '',
  body: '',
  paramsSchemaText: '[]',
  audit_level: 'command',
})

const playbookForm = reactive<{
  uuid: string
  name: string
  description: string
  steps: StepForm[]
}>({
  uuid: '',
  name: '',
  description: '',
  steps: [],
})

const runForm = reactive({
  target_group: null as number | null,
  variables: {} as JsonObject,
  dryRun: false,
})
const dangerousDetected = ref(false)

const templateErrors = reactive({
  name: [] as string[],
  body: [] as string[],
  paramsSchemaText: [] as string[],
})
const playbookErrors = reactive({
  name: [] as string[],
})
const stepErrors = ref<Array<{ template_uuid: string[]; paramsOverrideText: string[] }>>([])
const runErrors = reactive({
  target_group: [] as string[],
  variables: {} as Record<string, string[]>,
})

const canEdit = computed(() => hasPermission('playbook.edit'))
const canRun = computed(() => hasPermission('playbook.run'))
const auditLevelItems = computed(() => [
  { title: t('playbook.auditLevels.none'), value: 'none' },
  { title: t('playbook.auditLevels.command'), value: 'command' },
  { title: t('playbook.auditLevels.full'), value: 'full' },
])
const failureItems = computed(() => [
  { title: t('playbook.failurePolicies.stop'), value: 'stop' },
  { title: t('playbook.failurePolicies.continue'), value: 'continue' },
  { title: t('playbook.failurePolicies.rollback'), value: 'rollback' },
])

const templateHeaders = computed(() => [
  { title: t('playbook.fields.name'), key: 'name', minWidth: 180 },
  { title: t('playbook.fields.description'), key: 'description', minWidth: 220 },
  { title: t('playbook.fields.params'), key: 'params_schema', width: 100 },
  { title: t('playbook.fields.audit'), key: 'audit_level', width: 130 },
  { title: t('playbook.fields.version'), key: 'version', width: 90 },
  { title: t('common.fields.actions'), key: 'actions', sortable: false, width: 120 },
])

const playbookHeaders = computed(() => [
  { title: t('playbook.fields.name'), key: 'name', minWidth: 180 },
  { title: t('playbook.fields.description'), key: 'description', minWidth: 220 },
  { title: t('playbook.fields.steps'), key: 'steps', width: 100 },
  { title: t('playbook.fields.creator'), key: 'owner', width: 130 },
  { title: t('common.fields.actions'), key: 'actions', sortable: false, width: 160 },
])

const templateOptions = computed(() =>
  templates.value.map(item => ({ title: item.name, value: item.uuid }))
)

const workspaceTargetGroupId = computed(() => workspace.selectedGroupId.value)
const workspaceTargetGroupName = computed(() => workspace.selectedGroup.value?.name || '')

const runParameterDefinitions = computed<RuntimeParameterDefinition[]>(() => {
  const definitions = new Map<string, RuntimeParameterDefinition>()
  const steps = selectedPlaybook.value?.steps || []

  steps.forEach(step => {
    const template = templates.value.find(item => item.uuid === step.template_uuid)
    const overridden = step.params_override && typeof step.params_override === 'object'
      ? step.params_override
      : {}
    if (!Array.isArray(template?.params_schema)) return

    template.params_schema.forEach((rawItem: unknown) => {
      if (!rawItem || typeof rawItem !== 'object') return
      const item = rawItem as ParameterSchemaItem
      const name = typeof item.name === 'string' ? item.name.trim() : ''
      const type = typeof item.type === 'string' ? item.type : 'string'
      if (!name || definitions.has(name) || Object.prototype.hasOwnProperty.call(overridden, name)) return
      if (!['string', 'int', 'path', 'bool', 'choice'].includes(type)) return

      definitions.set(name, {
        name,
        type: type as RuntimeParameterType,
        required: Boolean(item.required),
        description: typeof item.description === 'string' ? item.description : '',
        ...(Object.prototype.hasOwnProperty.call(item, 'default') ? { default: item.default } : {}),
        ...(Array.isArray(item.choices) ? { choices: item.choices.filter(choice => typeof choice === 'string') } : {}),
      })
    })
  })

  return Array.from(definitions.values())
})

function paginatedList<T>(data: PageResult<T> | undefined): T[] {
  if (Array.isArray(data?.list)) return data.list
  return []
}

function auditLevelText(value?: string) {
  const found = auditLevelItems.value.find(item => item.value === value)
  return found?.title || value || '-'
}

function parseJson<T>(text: string, fallback: T): T {
  const trimmed = (text || '').trim()
  if (!trimmed) return fallback
  const parsed: unknown = JSON.parse(trimmed)
  return parsed as T
}

function defaultRunVariables(): JsonObject {
  return runParameterDefinitions.value.reduce<JsonObject>((variables, definition) => {
    if (Object.prototype.hasOwnProperty.call(definition, 'default')) {
      variables[definition.name] = definition.default
    } else if (definition.type === 'bool') {
      variables[definition.name] = false
    } else {
      variables[definition.name] = ''
    }
    return variables
  }, {})
}

function isMissingRunValue(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && !value.trim())
}

function collectRunVariables(): JsonObject | null {
  const variables: JsonObject = {}
  let valid = true

  runParameterDefinitions.value.forEach(definition => {
    const value = runForm.variables[definition.name]
    if (definition.required && isMissingRunValue(value)) {
      runErrors.variables[definition.name] = [t('playbook.validation.runParameterRequired')]
      valid = false
      return
    }
    if (isMissingRunValue(value)) return
    if (definition.type === 'int' && (!Number.isInteger(Number(value)))) {
      runErrors.variables[definition.name] = [t('playbook.validation.runParameterInteger')]
      valid = false
      return
    }
    variables[definition.name] = definition.type === 'int' ? Number(value) : value
  })

  return valid ? variables : null
}

async function loadTemplates() {
  const res = await playbookApi.getTemplates({ page: 1, pageSize: 100, search: search.value }) as ApiResponse<PageResult<PlaybookTemplate>>
  templates.value = paginatedList(res.data)
}

async function loadPlaybooks() {
  const res = await playbookApi.getPlaybooks({ page: 1, pageSize: 100, search: search.value }) as ApiResponse<PageResult<PlaybookItem>>
  playbooks.value = paginatedList(res.data)
}

async function loadAll() {
  loading.value = true
  try {
    await Promise.all([loadTemplates(), loadPlaybooks()])
  } catch (error) {
    showRequestError(message, null, error, t('playbook.messages.dataLoadFailed'))
  } finally {
    loading.value = false
  }
}

function openTemplateDialog(item: PlaybookTemplate | null = null) {
  clearTemplateErrors()
  templateForm.uuid = item?.uuid || ''
  templateForm.name = item?.name || ''
  templateForm.description = item?.description || ''
  templateForm.body = item?.body || ''
  templateForm.audit_level = item?.audit_level || 'command'
  templateForm.paramsSchemaText = JSON.stringify(item?.params_schema || [], null, 2)
  templateDialog.value = true
}

function clearTemplateErrors() {
  templateErrors.name = []
  templateErrors.body = []
  templateErrors.paramsSchemaText = []
}

async function saveTemplate() {
  clearTemplateErrors()
  let valid = true
  if (!templateForm.name.trim() || !templateForm.body.trim()) {
    if (!templateForm.name.trim()) templateErrors.name = [t('playbook.validation.templateNameRequired')]
    if (!templateForm.body.trim()) templateErrors.body = [t('playbook.validation.commandContentRequired')]
    valid = false
  }
  let paramsSchema: unknown[] = []
  try {
    paramsSchema = parseJson(templateForm.paramsSchemaText, [])
    if (!Array.isArray(paramsSchema)) throw new Error('params_schema must be array')
  } catch {
    templateErrors.paramsSchemaText = [t('playbook.validation.paramsSchemaArray')]
    valid = false
  }
  if (!valid) {
    return
  }
  saving.value = true
  const payload = {
    name: templateForm.name,
    description: templateForm.description,
    body: templateForm.body,
    params_schema: paramsSchema,
    audit_level: templateForm.audit_level,
  }
  try {
    const res = templateForm.uuid
      ? await playbookApi.updateTemplate(templateForm.uuid, payload)
      : await playbookApi.createTemplate(payload)
    message.showApiSuccess(null, res, 'common.feedback.success')
    templateDialog.value = false
    await loadTemplates()
  } catch (error) {
    showRequestError(message, null, error, t('playbook.messages.templateSaveFailed'))
  } finally {
    saving.value = false
  }
}

async function deleteTemplate(item: PlaybookTemplate) {
  if (!item?.uuid) return
  saving.value = true
  try {
    const res = await playbookApi.deleteTemplate(item.uuid)
    message.showApiSuccess(null, res, 'common.feedback.success')
    await loadTemplates()
  } catch (error) {
    showRequestError(message, null, error, t('playbook.messages.templateDeleteFailed'))
  } finally {
    saving.value = false
  }
}

function stepFromApi(step: PlaybookStepPayload, index: number): StepForm {
  return {
    localId: `${Date.now()}-${index}-${Math.random()}`,
    name: step?.name || '',
    template_uuid: step?.template_uuid || '',
    paramsOverrideText: JSON.stringify(step?.params_override || {}, null, 2),
    on_failure: step?.on_failure || 'stop',
    register_as: step?.register_as || '',
  }
}

function openPlaybookDialog(item: PlaybookItem | null = null) {
  clearPlaybookErrors()
  playbookForm.uuid = item?.uuid || ''
  playbookForm.name = item?.name || ''
  playbookForm.description = item?.description || ''
  playbookForm.steps = Array.isArray(item?.steps)
    ? item.steps.map(stepFromApi)
    : []
  playbookDialog.value = true
}

function clearPlaybookErrors() {
  playbookErrors.name = []
  stepErrors.value = playbookForm.steps.map(() => ({
    template_uuid: [],
    paramsOverrideText: [],
  }))
}

function ensureStepError(index: number) {
  if (!stepErrors.value[index]) {
    stepErrors.value[index] = {
      template_uuid: [],
      paramsOverrideText: [],
    }
  }
  return stepErrors.value[index]
}

function clearStepError(index: number, field: 'template_uuid' | 'paramsOverrideText') {
  ensureStepError(index)[field] = []
}

function addStep() {
  playbookForm.steps.push({
    localId: `${Date.now()}-${Math.random()}`,
    name: '',
    template_uuid: templateOptions.value[0]?.value || '',
    paramsOverrideText: '{}',
    on_failure: 'stop',
    register_as: '',
  })
  stepErrors.value.push({
    template_uuid: [],
    paramsOverrideText: [],
  })
}

function removeStep(index: number) {
  playbookForm.steps.splice(index, 1)
  stepErrors.value.splice(index, 1)
}

function serializeSteps(): SerializedStep[] {
  return playbookForm.steps.map((step, index) => {
    if (!step.template_uuid) {
      ensureStepError(index).template_uuid = [t('playbook.validation.selectTemplate')]
      throw new Error('Every step must have a template selected')
    }
    let paramsOverride: JsonObject
    try {
      paramsOverride = parseJson<JsonObject>(step.paramsOverrideText, {})
      if (!paramsOverride || typeof paramsOverride !== 'object' || Array.isArray(paramsOverride)) {
        throw new Error('not object')
      }
    } catch {
      ensureStepError(index).paramsOverrideText = [t('playbook.validation.stepParamsObject')]
      throw new Error('Step params are not valid JSON')
    }
    return {
      order: index,
      name: step.name,
      template_uuid: step.template_uuid,
      params_override: paramsOverride,
      on_failure: step.on_failure,
      register_as: step.register_as,
    }
  })
}

async function savePlaybook() {
  clearPlaybookErrors()
  if (!playbookForm.name.trim()) {
    playbookErrors.name = [t('playbook.validation.playbookNameRequired')]
    return
  }
  let steps: SerializedStep[]
  try {
    steps = serializeSteps()
  } catch (error) {
    return
  }
  saving.value = true
  const payload = {
    name: playbookForm.name,
    description: playbookForm.description,
    steps,
  }
  try {
    const res = playbookForm.uuid
      ? await playbookApi.updatePlaybook(playbookForm.uuid, payload)
      : await playbookApi.createPlaybook(payload)
    message.showApiSuccess(null, res, 'common.feedback.success')
    playbookDialog.value = false
    await loadPlaybooks()
  } catch (error) {
    showRequestError(message, null, error, t('playbook.messages.playbookSaveFailed'))
  } finally {
    saving.value = false
  }
}

async function deletePlaybook(item: PlaybookItem) {
  if (!item?.uuid) return
  saving.value = true
  try {
    const res = await playbookApi.deletePlaybook(item.uuid)
    message.showApiSuccess(null, res, 'common.feedback.success')
    await loadPlaybooks()
  } catch (error) {
    showRequestError(message, null, error, t('playbook.messages.playbookDeleteFailed'))
  } finally {
    saving.value = false
  }
}

async function checkDangerousCommands() {
  dangerousDetected.value = false
  const steps = selectedPlaybook.value?.steps || []
  const bodies = new Set<string>()
  steps.forEach((step: PlaybookStepPayload) => {
    const template = templates.value.find(t => t.uuid === step.template_uuid)
    if (template?.body) bodies.add(template.body)
  })
  for (const command of bodies) {
    try {
      const res = await verifyCommandApi(command) as ApiResponse<boolean>
      if (res.data === false) {
        dangerousDetected.value = true
        break
      }
    } catch {
      // ignore verification errors
    }
  }
}

function openRunDialog(item: PlaybookItem) {
  clearRunErrors()
  selectedPlaybook.value = item
  runForm.target_group = workspaceTargetGroupId.value
  runForm.variables = defaultRunVariables()
  runForm.dryRun = false
  dangerousDetected.value = false
  dryRunPreview.value = null
  runDialog.value = true
  void checkDangerousCommands()
}

function clearRunErrors() {
  runErrors.target_group = []
  runErrors.variables = {}
}

function clearRunVariableError(name: string) {
  delete runErrors.variables[name]
}

async function runPlaybook() {
  clearRunErrors()
  if (!selectedPlaybook.value?.uuid || !runForm.target_group) {
    runErrors.target_group = [t('playbook.validation.selectTargetCluster')]
    return
  }
  const variables = collectRunVariables()
  if (!variables) return
  running.value = true
  try {
    const payload: PlaybookRunPayload = {
      target_group: runForm.target_group,
      variables,
    }
    if (runForm.dryRun) {
      payload.audit_level = 'dry_run'
    }
    const res = await playbookApi.runPlaybook(selectedPlaybook.value.uuid, payload) as ApiResponse<RunPlaybookResponse>
    message.showApiSuccess(null, res, 'common.feedback.success')
    runDialog.value = false
    if (isDryRunPreview(res.data)) {
      dryRunPreview.value = res.data
      previewDialog.value = true
    } else if (res.data && 'run_uuid' in res.data && res.data.run_uuid) {
      const runUuid = res.data.run_uuid
      const detail = await playbookApi.getRun(runUuid) as ApiResponse<PlaybookRunDetail>
      runDetail.value = detail.data || null
      runDetailDialog.value = true
    }
  } catch (error) {
    showRequestError(message, null, error, t('playbook.messages.runFailed'))
  } finally {
    running.value = false
  }
}

watch(workspaceTargetGroupId, value => {
  runForm.target_group = value
})

onMounted(loadAll)
</script>

<style scoped>
.playbook-run__target {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-left: 3px solid rgb(var(--v-theme-primary));
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-primary), 0.06);
}

.playbook-run__target span {
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 700;
}

.playbook-run__target strong {
  min-width: 0;
  overflow: hidden;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.playbook-page {
  gap: 16px;
}

.playbook-toolbar {
  flex-wrap: wrap;
}

.playbook-window {
  margin-top: 12px;
}

.table-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.steps-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 12px 0;
}

.steps-heading h2 {
  margin: 0;
  font-size: 16px;
}

.steps-list {
  display: grid;
  gap: 10px;
}

.step-row {
  display: grid;
  grid-template-columns: 40px minmax(150px, 1fr) minmax(180px, 1.2fr) minmax(150px, 0.8fr) minmax(120px, 0.7fr) 40px;
  gap: 8px;
  align-items: start;
  padding: 10px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 8px;
}

.step-row__index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
  font-weight: 700;
}

.step-row__json {
  grid-column: 2 / -1;
}

.run-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.run-options {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.run-parameters-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-top: 4px;
}

.run-parameters-heading strong {
  font-size: 14px;
}

.run-parameters-heading p {
  margin: 2px 0 0;
  color: var(--sm-muted);
  font-size: 12px;
  line-height: 1.45;
}

.run-parameters-empty {
  margin: 8px 0 16px;
}

.preview-nodes,
.preview-risks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.preview-table {
  margin-top: 14px;
}

.preview-command {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 960px) {
  .step-row {
    grid-template-columns: 36px 1fr;
  }

  .step-row__json {
    grid-column: 1 / -1;
  }
}

@media (max-width: 768px) {
  .playbook-toolbar {
    flex-direction: column;
    gap: 8px;
  }

  .playbook-toolbar .search {
    width: 100%;
  }

  .steps-heading {
    flex-direction: column;
    align-items: flex-start;
  }
}

@media (max-width: 480px) {
  .step-row {
    padding: 6px;
    gap: 6px;
  }

  .table-actions {
    flex-direction: column;
    gap: 2px;
  }
}
</style>
