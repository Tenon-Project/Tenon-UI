<template>
  <section class="sm-page sm-page--wide federation-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-vector-link</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('federation.title') }}</h1>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="loadAll">
          {{ $t('common.actions.refresh') }}
        </v-btn>
        <v-btn v-if="canEdit" color="primary" prepend-icon="mdi-plus" @click="openFederationDialog()">
          {{ $t('federation.createFederation') }}
        </v-btn>
      </div>
    </header>

    <section class="sm-panel">
      <div class="sm-panel__body">
        <v-data-table
          class="sm-list-table--page"
          :headers="headers"
          :items="federations"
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
              illustration="no-clusters"
            />
          </template>
          <template #item.abort_policy="{ item }">
            <v-chip size="small" variant="tonal">
              {{ abortPolicyText(item.abort_policy) }}
            </v-chip>
          </template>
          <template #item.members="{ item }">
            <div class="member-chips">
              <v-chip
                v-for="member in item.members || []"
                :key="`${item.uuid}-${member.group_id}`"
                size="small"
                variant="tonal"
              >
                {{ member.order }}. {{ member.group_name }} / {{ roleText(member.role) }}
              </v-chip>
              <span v-if="!(item.members || []).length" class="text-medium-emphasis">-</span>
            </div>
          </template>
          <template #item.actions="{ item }">
            <div class="table-actions">
              <v-btn
                v-if="canExecute"
                icon="mdi-play"
                size="small"
                variant="text"
                color="primary"
                :title="$t('federation.actions.execute')"
                @click="openExecuteDialog(item)"
              />
              <v-btn
                v-if="canEdit"
                icon="mdi-pencil"
                size="small"
                variant="text"
                :title="$t('common.actions.edit')"
                @click="openFederationDialog(item)"
              />
              <v-btn
                v-if="canEdit"
                icon="mdi-delete"
                size="small"
                variant="text"
                color="error"
                :title="$t('common.actions.delete')"
                @click="deleteFederation(item)"
              />
            </div>
          </template>
        </v-data-table>
      </div>
    </section>

    <v-dialog v-model="federationDialog" width="calc(100vw - 24px)" max-width="920" scrollable>
      <v-card>
        <v-card-title>{{ federationForm.uuid ? $t('federation.editTitle') : $t('federation.createFederation') }}</v-card-title>
        <v-card-text>
          <v-row dense>
            <v-col cols="12" md="6">
              <v-text-field
                v-model="federationForm.name"
                required
                :label="$t('federation.fields.name')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                :error-messages="federationErrors.name"
                @update:model-value="federationErrors.name = []"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-select
                v-model="federationForm.abort_policy"
                :items="abortPolicyItems"
                :label="$t('federation.fields.abortPolicy')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="12">
              <v-text-field v-model="federationForm.description" :label="$t('federation.fields.description')" variant="outlined" density="comfortable" hide-details="auto" />
            </v-col>
          </v-row>

          <div class="members-heading">
            <h2>{{ $t('federation.fields.memberClusters') }}</h2>
            <v-btn size="small" variant="tonal" prepend-icon="mdi-plus" @click="addMember">
              {{ $t('federation.members.add') }}
            </v-btn>
          </div>

          <div v-if="federationForm.members.length" class="members-list">
            <div v-for="(member, index) in federationForm.members" :key="member.localId" class="member-row">
              <v-select
                v-model="member.group_id"
                required
                :items="groupOptions"
                item-title="title"
                item-value="value"
                :label="$t('federation.fields.cluster')"
                variant="outlined"
                density="compact"
                hide-details="auto"
                :error-messages="memberErrors[index]?.group_id || []"
                @update:model-value="clearMemberError(index, 'group_id')"
              />
              <v-select
                v-model="member.role"
                :items="roleItems"
                :label="$t('federation.fields.role')"
                variant="outlined"
                density="compact"
                hide-details
              />
              <v-text-field
                v-model.number="member.order"
                :label="$t('federation.fields.order')"
                type="number"
                min="0"
                variant="outlined"
                density="compact"
                hide-details
              />
              <v-btn icon="mdi-delete" size="small" variant="text" color="error" @click="removeMember(index)" />
            </div>
          </div>
          <AppEmptyState v-else compact illustration="no-clusters" :title="$t('federation.members.empty')" />
          <v-alert v-if="federationErrors.members.length" type="error" variant="tonal" density="compact" class="mt-3">
            {{ federationErrors.members[0] }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="federationDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="saving" @click="saveFederation">{{ $t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="executeDialog" width="calc(100vw - 24px)" max-width="760" scrollable>
      <v-card>
        <v-card-title>{{ $t('federation.executeTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field v-model="executeForm.base_path" :label="$t('federation.fields.executionDir')" variant="outlined" density="compact" />
          <ClusterCommand
            v-model="executeForm.shell"
            :label="$t('federation.fields.shellCommand')"
            label-icon="mdi-console-line"
            :min-height="260"
            :max-height="420"
            :error-messages="executeErrors.shell"
            @update:model-value="executeErrors.shell = []"
          />
          <CodeEditor
            v-model="executeForm.strategyText"
            language="json"
            schema-id="federation-strategy"
            :label="$t('federation.fields.executionStrategy')"
            :height="150"
            :error-messages="executeErrors.strategyText"
            @update:model-value="executeErrors.strategyText = []"
          />
          <v-switch v-model="executeForm.abort_on_failure" :label="$t('federation.fields.abortOnFailure')" color="primary" hide-details />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="executeDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="executing" @click="executeFederation">
            {{ $t('federation.actions.execute') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="executeResultDialog" width="calc(100vw - 24px)" max-width="980" scrollable>
      <v-card>
        <v-card-title>{{ $t('federation.resultTitle') }}</v-card-title>
        <v-card-text v-if="executeResult">
          <div class="run-summary">
            <v-chip :color="phaseColor(executeResult.phase)" variant="tonal">{{ executeResult.phase }}</v-chip>
            <span>{{ $t('federation.result.members', { completed: executeResult.completed_groups, total: executeResult.total_groups }) }}</span>
            <span>{{ $t('federation.result.duration', { ms: executeResult.duration_ms }) }}</span>
            <span v-if="executeResult.abort_reason">{{ $t('federation.result.abortReason', { reason: executeResult.abort_reason }) }}</span>
          </div>
          <v-table density="compact">
            <thead>
              <tr>
                <th class="text-left">{{ $t('federation.result.cluster') }}</th>
                <th class="text-left">{{ $t('federation.result.role') }}</th>
                <th class="text-left">{{ $t('federation.result.phase') }}</th>
                <th class="text-left">{{ $t('federation.result.success') }}</th>
                <th class="text-left">{{ $t('federation.result.failure') }}</th>
                <th class="text-left">{{ $t('federation.result.task') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="member in executeResult.members || []" :key="`${member.group_id}-${member.task_uuid}`">
                <td>{{ member.group_name }}</td>
                <td>{{ roleText(member.role) }}</td>
                <td>{{ member.phase }}</td>
                <td>{{ member.succeeded }}</td>
                <td>{{ member.failed }}</td>
                <td class="mono-cell">{{ member.task_uuid || '-' }}</td>
              </tr>
            </tbody>
          </v-table>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="executeResultDialog = false">{{ $t('common.actions.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </section>
</template>

<script setup lang="ts">
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { hasPermission } from '@/shared/session/user'
import AppTableState from '@/components/common/AppTableState.vue'
import { federationApi } from '@/shared/api/federation'
import ClusterCommand from '@/components/cluster/form/ClusterCommand.vue'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import { useClusterWorkspaceContext } from '@/modules/groups/workspace/context'
import { PollingClient } from '@/shared/polling'
import type {
  Federation,
  FederationAbortPolicy,
  FederationExecutionResult,
  FederationMember,
  FederationRole,
} from '@/types/federation'

interface MemberForm {
  localId: string
  group_id: number | null
  role: FederationRole
  order: number
}

interface ApiResponse<T> {
  data?: T
}

type FederationItem = Partial<Federation>

type StrategyPayload = Record<string, unknown>

const { t } = useI18n()
const workspace = useClusterWorkspaceContext()

const loading = ref(false)
const saving = ref(false)
const executing = ref(false)
const federations = ref<FederationItem[]>([])
const selectedFederation = ref<FederationItem | null>(null)
const executeResult = ref<FederationExecutionResult | null>(null)
const federationDialog = ref(false)
const executeDialog = ref(false)
const executeResultDialog = ref(false)
const executeRequestId = ref('')
let executionPoller: PollingClient | null = null

const federationForm = reactive<{
  uuid: string
  name: string
  description: string
  abort_policy: FederationAbortPolicy
  members: MemberForm[]
}>({
  uuid: '',
  name: '',
  description: '',
  abort_policy: 'on_failure',
  members: [],
})

const executeForm = reactive({
  shell: '',
  base_path: '',
  strategyText: '{}',
  abort_on_failure: true,
})

const federationErrors = reactive({
  name: [] as string[],
  members: [] as string[],
})
const memberErrors = ref<Array<{ group_id: string[] }>>([])
const executeErrors = reactive({
  shell: [] as string[],
  strategyText: [] as string[],
})

const canEdit = computed(() => hasPermission('cluster.federation.write'))
const canExecute = computed(() => hasPermission('cluster.federation.execute'))
const headers = computed(() => [
  { title: t('federation.fields.name'), key: 'name', minWidth: 180 },
  { title: t('federation.fields.description'), key: 'description', minWidth: 220 },
  { title: t('federation.fields.abortPolicy'), key: 'abort_policy', width: 140 },
  { title: t('federation.fields.memberClusters'), key: 'members', minWidth: 320 },
  { title: t('common.fields.actions'), key: 'actions', sortable: false, width: 150 },
])

const roleItems = computed(() => [
  { title: t('federation.roles.canary'), value: 'canary' },
  { title: t('federation.roles.staging'), value: 'staging' },
  { title: t('federation.roles.production'), value: 'production' },
])
const abortPolicyItems = computed(() => [
  { title: t('federation.abortPolicies.onFailure'), value: 'on_failure' },
  { title: t('federation.abortPolicies.continue'), value: 'continue' },
])

const groupOptions = computed(() =>
  workspace.groups.value.map(item => ({ title: item.name, value: item.id }))
)
const workspaceTargetGroupId = computed(() => workspace.selectedGroupId.value)

function roleText(value?: string) {
  return roleItems.value.find(item => item.value === value)?.title || value || '-'
}

function abortPolicyText(value?: string) {
  return abortPolicyItems.value.find(item => item.value === value)?.title || value || '-'
}

function phaseColor(value?: string) {
  if (value === 'completed') return 'green'
  if (value === 'failed' || value === 'aborted') return 'red'
  if (value === 'running') return 'primary'
  return 'orange'
}

function textValue(value: unknown, fallback = ''): string {
  if (value === undefined || value === null) return fallback
  return String(value)
}

function parseJsonObject(text: string): StrategyPayload {
  const parsed = JSON.parse((text || '{}').trim() || '{}')
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('strategy must be object')
  }
  return parsed as StrategyPayload
}

async function loadFederations() {
  const res = await federationApi.list() as ApiResponse<{ federations?: FederationItem[] }>
  federations.value = res.data?.federations || []
}

async function loadAll() {
  loading.value = true
  try {
    await loadFederations()
  } catch (error) {
    showRequestError(message, null, error, t('federation.messages.dataLoadFailed'))
  } finally {
    loading.value = false
  }
}

function memberFromApi(member: FederationMember, index: number): MemberForm {
  return {
    localId: `${Date.now()}-${index}-${Math.random()}`,
    group_id: member?.group_id || null,
    role: member?.role || 'production',
    order: Number(member?.order ?? index),
  }
}

function openFederationDialog(item: FederationItem | null = null) {
  clearFederationErrors()
  federationForm.uuid = item?.uuid || ''
  federationForm.name = item?.name || ''
  federationForm.description = item?.description || ''
  federationForm.abort_policy = item?.abort_policy || 'on_failure'
  federationForm.members = Array.isArray(item?.members) ? item.members.map(memberFromApi) : []
  if (!federationForm.members.length && groupOptions.value[0]?.value) addMember()
  federationDialog.value = true
}

function clearFederationErrors() {
  federationErrors.name = []
  federationErrors.members = []
  memberErrors.value = federationForm.members.map(() => ({ group_id: [] }))
}

function ensureMemberError(index: number) {
  if (!memberErrors.value[index]) {
    memberErrors.value[index] = { group_id: [] }
  }
  return memberErrors.value[index]
}

function clearMemberError(index: number, field: 'group_id') {
  ensureMemberError(index)[field] = []
}

function addMember() {
  federationForm.members.push({
    localId: `${Date.now()}-${Math.random()}`,
    group_id: workspaceTargetGroupId.value,
    role: 'production',
    order: federationForm.members.length,
  })
  memberErrors.value.push({ group_id: [] })
}

function removeMember(index: number) {
  federationForm.members.splice(index, 1)
  memberErrors.value.splice(index, 1)
}

function serializeMembers() {
  if (!federationForm.members.length) {
    federationErrors.members = [t('federation.validation.memberRequired')]
    throw new Error('Federation requires at least one member')
  }
  const selectedGroupIds = new Set<number>()
  return federationForm.members.map((member, index) => {
    if (!member.group_id) {
      ensureMemberError(index).group_id = [t('federation.validation.selectCluster')]
      throw new Error('Every member must have a cluster selected')
    }
    if (selectedGroupIds.has(member.group_id)) {
      ensureMemberError(index).group_id = [t('federation.validation.duplicateCluster')]
      throw new Error('Federation members must be unique')
    }
    selectedGroupIds.add(member.group_id)
    return {
      group_id: member.group_id,
      role: member.role,
      order: Number(member.order ?? index),
    }
  })
}

async function saveFederation() {
  clearFederationErrors()
  if (!federationForm.name.trim()) {
    federationErrors.name = [t('federation.validation.nameRequired')]
    return
  }
  let members: Array<{ group_id: number, role: FederationRole, order: number }>
  try {
    members = serializeMembers()
  } catch (error) {
    return
  }
  saving.value = true
  const payload = {
    name: federationForm.name,
    description: federationForm.description,
    abort_policy: federationForm.abort_policy,
    members,
  }
  try {
    const res = federationForm.uuid
      ? await federationApi.update(federationForm.uuid, payload)
      : await federationApi.create(payload)
    message.showApiSuccess(null, res, 'common.feedback.success')
    federationDialog.value = false
    await loadFederations()
  } catch (error) {
    showRequestError(message, null, error, t('federation.messages.saveFailed'))
  } finally {
    saving.value = false
  }
}

async function deleteFederation(item: FederationItem) {
  if (!item?.uuid) return
  saving.value = true
  try {
    const res = await federationApi.delete(item.uuid)
    message.showApiSuccess(null, res, 'common.feedback.success')
    await loadFederations()
  } catch (error) {
    showRequestError(message, null, error, t('federation.messages.deleteFailed'))
  } finally {
    saving.value = false
  }
}

function openExecuteDialog(item: FederationItem) {
  executionPoller?.stop()
  clearExecuteErrors()
  selectedFederation.value = item
  executeForm.shell = ''
  executeForm.base_path = ''
  executeForm.strategyText = '{}'
  executeForm.abort_on_failure = item?.abort_policy !== 'continue'
  executeRequestId.value = createRequestId()
  executeDialog.value = true
}

function createRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return '00000000-0000-4000-8000-' + Math.random().toString(16).slice(2).padEnd(12, '0').slice(0, 12)
}

function isExecutionTerminal(result: FederationExecutionResult): boolean {
  return ['completed', 'failed', 'aborted'].includes(String(result.phase || result.status || ''))
}

function startExecutionPolling(federationUuid: string, taskId: string) {
  executionPoller?.stop()
  executionPoller = new PollingClient(async (signal) => {
    const response = await federationApi.executionStatus(federationUuid, taskId, signal) as ApiResponse<FederationExecutionResult>
    if (response.data) executeResult.value = response.data
    if (response.data && isExecutionTerminal(response.data)) {
      executionPoller?.stop()
      return
    }
    // PollingClient 将待完成状态视为可恢复等待并指数退避；终态会在上面停止。
    throw new Error('federation execution pending')
  }, {
    interval: 750,
    backoffMultiplier: 1.6,
    maxInterval: 5000,
    enabled: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  })
  executionPoller.start()
}

function clearExecuteErrors() {
  executeErrors.shell = []
  executeErrors.strategyText = []
}

async function executeFederation() {
  clearExecuteErrors()
  if (!selectedFederation.value?.uuid || !executeForm.shell.trim()) {
    executeErrors.shell = [t('federation.validation.shellRequired')]
    return
  }
  let strategy: StrategyPayload
  try {
    strategy = parseJsonObject(executeForm.strategyText)
  } catch {
    executeErrors.strategyText = [t('federation.validation.strategyObject')]
    return
  }
  executing.value = true
  try {
    const res = await federationApi.execute(selectedFederation.value.uuid, {
      shell: executeForm.shell,
      base_path: executeForm.base_path,
      strategy,
      abort_on_failure: executeForm.abort_on_failure,
      idempotency_key: executeRequestId.value || createRequestId(),
    }) as ApiResponse<FederationExecutionResult>
    message.showApiSuccess(null, res, 'common.feedback.success')
    executeDialog.value = false
    executeResult.value = res.data || null
    executeResultDialog.value = true
    if (res.data?.task_id && selectedFederation.value?.uuid) {
      startExecutionPolling(selectedFederation.value.uuid, res.data.task_id)
    }
  } catch (error) {
    showRequestError(message, null, error, t('federation.messages.executeFailed'))
  } finally {
    executing.value = false
  }
}

onMounted(loadAll)
watch(executeResultDialog, open => {
  if (!open) executionPoller?.stop()
})
onBeforeUnmount(() => executionPoller?.stop())
</script>

<style scoped>
.federation-page {
  gap: 16px;
}

.member-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 0;
}

.table-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.members-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 12px 0;
}

.members-heading h2 {
  margin: 0;
  font-size: 16px;
}

.members-list {
  display: grid;
  gap: 10px;
}

.member-row {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(140px, 0.6fr) 110px 40px;
  gap: 8px;
  align-items: center;
}

.run-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.mono-cell {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 760px) {
  .member-row {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 768px) {
  .members-heading {
    flex-direction: column;
    align-items: flex-start;
  }

  .member-chips {
    gap: 4px;
  }

  .run-summary {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
}

@media (max-width: 480px) {
  .table-actions {
    flex-direction: column;
    gap: 2px;
  }

  .mono-cell {
    max-width: 140px;
  }
}
</style>
