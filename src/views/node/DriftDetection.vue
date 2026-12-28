<template>
  <section class="sm-page sm-page--wide drift-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-file-compare</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('drift.title') }}</h1>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="loadAll">
          {{ $t('common.actions.refresh') }}
        </v-btn>
        <v-btn v-if="canWrite" color="primary" prepend-icon="mdi-plus" @click="openProfileDialog()">
          {{ $t('drift.actions.createProfile') }}
        </v-btn>
      </div>
    </header>

    <section class="sm-panel">
      <div class="sm-panel__body">
        <div class="sm-toolbar drift-toolbar">
          <v-select
            v-model="selectedGroup"
            :items="groupFilterItems"
            item-title="title"
            item-value="value"
            class="drift-filter"
            density="compact"
            variant="outlined"
            hide-details
            :label="$t('drift.fields.cluster')"
          />
        </div>

        <v-tabs v-model="activeTab" density="comfortable">
          <v-tab value="profiles">{{ $t('drift.tabs.profiles') }}</v-tab>
          <v-tab value="orphaned">{{ $t('drift.tabs.orphaned') }}</v-tab>
          <v-tab value="runs">{{ $t('drift.tabs.runs') }}</v-tab>
        </v-tabs>

        <v-window v-model="activeTab" class="drift-window">
          <v-window-item value="profiles">
            <v-data-table
              class="sm-list-table--page"
              :headers="profileHeaders"
              :items="profiles"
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
                  illustration="no-inspections"
                />
              </template>
              <template #item.enabled="{ item }">
                <v-chip :color="item.enabled ? 'green' : 'grey'" size="small" variant="tonal">
                  {{ item.enabled ? $t('drift.status.enabled') : $t('drift.status.disabled') }}
                </v-chip>
              </template>
              <template #item.group="{ item }">
                {{ item.group?.name || '-' }}
              </template>
              <template #item.probe_count="{ item }">
                <v-chip size="small" variant="tonal">{{ item.probe_count ?? 0 }}</v-chip>
              </template>
              <template #item.actions="{ item }">
                <div class="table-actions">
                  <v-btn
                    icon="mdi-eye"
                    size="small"
                    variant="text"
                    :title="$t('common.actions.detail')"
                    @click="openProfileDetail(item)"
                  />
                  <v-btn
                    v-if="canWrite"
                    icon="mdi-play"
                    size="small"
                    variant="text"
                    color="primary"
                    :loading="runningProfile === item.uuid"
                    :title="$t('drift.actions.run')"
                    @click="runProfile(item)"
                  />
                  <v-btn
                    v-if="canWrite"
                    icon="mdi-pencil"
                    size="small"
                    variant="text"
                    :title="$t('common.actions.edit')"
                    @click="openProfileDialog(item)"
                  />
                  <v-btn
                    v-if="canWrite"
                    icon="mdi-delete"
                    size="small"
                    variant="text"
                    color="error"
                    :title="$t('common.actions.delete')"
                    @click="deleteProfile(item)"
                  />
                </div>
              </template>
            </v-data-table>
          </v-window-item>

          <v-window-item value="orphaned">
            <v-alert type="warning" variant="tonal" density="comfortable" class="mb-3">
              {{ $t('drift.warnings.orphanedProfiles') }}
            </v-alert>
            <v-data-table
              class="sm-list-table--page"
              :headers="orphanedProfileHeaders"
              :items="orphanedProfiles"
              hide-no-data
              item-value="uuid"
              density="comfortable"
            >
              <template #thead="{ columns, items: visibleRows }">
                <AppTableState
                  :columns="columns"
                  :empty="visibleRows.length === 0"
                  :loading="loading"
                  :rows="4"
                  illustration="no-inventory"
                />
              </template>
              <template #item.enabled="{ item }">
                <v-chip :color="item.enabled ? 'green' : 'grey'" size="small" variant="tonal">
                  {{ item.enabled ? $t('drift.status.enabled') : $t('drift.status.disabled') }}
                </v-chip>
              </template>
              <template #item.group="{ item }">
                {{ item.group?.name || '-' }}
              </template>
              <template #item.created_by="{ item }">
                <span>{{ item.created_by?.username || $t('drift.status.creatorMissing') }}</span>
                <v-chip
                  v-if="item.created_by?.is_disabled"
                  color="warning"
                  size="x-small"
                  variant="tonal"
                  class="ml-2"
                >
                  {{ $t('drift.status.creatorDisabled') }}
                </v-chip>
              </template>
              <template #item.probe_count="{ item }">
                <v-chip size="small" variant="tonal">{{ item.probe_count ?? 0 }}</v-chip>
              </template>
              <template #item.actions="{ item }">
                <div class="table-actions">
                  <v-btn
                    icon="mdi-eye"
                    size="small"
                    variant="text"
                    :title="$t('common.actions.detail')"
                    @click="openProfileDetail(item)"
                  />
                  <v-btn
                    v-if="canWrite"
                    icon="mdi-pencil"
                    size="small"
                    variant="text"
                    :title="$t('common.actions.edit')"
                    @click="openProfileDialog(item)"
                  />
                  <v-btn
                    v-if="canWrite"
                    icon="mdi-delete"
                    size="small"
                    variant="text"
                    color="error"
                    :title="$t('common.actions.delete')"
                    @click="deleteProfile(item)"
                  />
                </div>
              </template>
            </v-data-table>
          </v-window-item>

          <v-window-item value="runs">
            <v-data-table
              class="sm-list-table--page"
              :headers="runHeaders"
              :items="runs"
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
                  illustration="no-data"
                />
              </template>
              <template #item.profile="{ item }">
                {{ item.profile?.name || '-' }}
              </template>
              <template #item.status="{ item }">
                <v-chip :color="runStatusColor(item.status)" size="small" variant="tonal">{{ item.status }}</v-chip>
              </template>
              <template #item.started_at="{ item }">
                <span class="text-caption text-medium-emphasis">{{ displayBrowserDateTime(item.started_at, '-') }}</span>
              </template>
              <template #item.actions="{ item }">
                <div class="table-actions">
                  <v-btn
                    icon="mdi-text-box-search-outline"
                    size="small"
                    variant="text"
                    color="primary"
                    :title="$t('drift.actions.viewFindings')"
                    @click="openRunDetail(item.uuid)"
                  />
                </div>
              </template>
            </v-data-table>
          </v-window-item>
        </v-window>
      </div>
    </section>

    <v-dialog v-model="profileDialog" width="calc(100vw - 24px)" max-width="620" scrollable>
      <v-card>
        <v-card-title>{{ profileForm.uuid ? $t('drift.profile.editTitle') : $t('drift.profile.createTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="profileForm.name"
            required
            :label="$t('drift.fields.name')"
            variant="outlined"
            hide-details="auto"
            :error-messages="profileErrors.name"
            @update:model-value="profileErrors.name = []"
          />
          <v-select
            v-model="profileForm.group_id"
            required
            :items="groupOptions"
            item-title="title"
            item-value="value"
            :label="$t('drift.fields.targetCluster')"
            variant="outlined"
            hide-details="auto"
            :disabled="!!profileForm.uuid"
            :error-messages="profileErrors.group_id"
            @update:model-value="profileErrors.group_id = []"
          />
          <v-text-field
            v-model.number="profileForm.interval_minutes"
            :label="$t('drift.fields.detectionInterval')"
            type="number"
            min="1"
            variant="outlined"
          />
          <v-switch v-model="profileForm.enabled" :label="$t('drift.fields.enabled')" color="primary" hide-details />
          <v-select
            v-if="!profileForm.uuid"
            v-model="profileForm.probes"
            :items="probeTypeItems"
            item-title="title"
            item-value="value"
            :label="$t('drift.fields.initialProbes')"
            multiple
            chips
            variant="outlined"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="profileDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="saving" @click="saveProfile">{{ $t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="profileDetailDialog" width="calc(100vw - 24px)" max-width="980" scrollable>
      <v-card>
        <v-card-title class="dialog-title">
          <span>{{ selectedProfileDetail?.name || $t('drift.profile.detailFallback') }}</span>
          <v-spacer />
          <v-btn v-if="canWrite" size="small" variant="tonal" prepend-icon="mdi-plus" @click="openProbeDialog()">
            {{ $t('drift.actions.createProbe') }}
          </v-btn>
        </v-card-title>
        <v-card-text>
          <v-alert
            v-if="selectedProfileDetail?.created_by?.is_disabled"
            type="warning"
            variant="tonal"
            density="comfortable"
            class="mb-4"
          >
            {{ $t('drift.warnings.creatorDisabled') }}
          </v-alert>

          <div class="text-subtitle-2 mb-4">
            {{ $t('drift.fields.createdBy') }}:
            <span>{{ selectedProfileDetail?.created_by?.username || '-' }}</span>
            <v-chip
              v-if="selectedProfileDetail?.created_by?.is_disabled"
              color="warning"
              size="x-small"
              variant="tonal"
              class="ml-2"
            >
              {{ $t('drift.status.creatorDisabled') }}
            </v-chip>
          </div>

          <v-table density="compact">
            <thead>
              <tr>
                <th class="text-left">{{ $t('drift.fields.name') }}</th>
                <th class="text-left">{{ $t('drift.fields.type') }}</th>
                <th class="text-left">{{ $t('drift.fields.severity') }}</th>
                <th class="text-left">{{ $t('drift.fields.comparator') }}</th>
                <th class="text-left">{{ $t('drift.fields.baseline') }}</th>
                <th class="text-left">{{ $t('common.fields.actions') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="probe in selectedProfileDetail?.probes || []" :key="probe.uuid">
                <td>{{ probe.name }}</td>
                <td>{{ probeTypeText(probe.probe_type) }}</td>
                <td>{{ severityText(probe.severity) }}</td>
                <td>{{ comparatorText(probe.comparator) }}</td>
                <td>
                  <v-chip :color="probe.has_baseline ? 'green' : 'orange'" size="x-small" variant="tonal">
                    {{ probe.has_baseline ? $t('drift.status.set') : $t('drift.status.unset') }}
                  </v-chip>
                </td>
                <td>
                  <div class="table-actions">
                    <v-btn
                      v-if="canWrite"
                      icon="mdi-crosshairs-gps"
                      size="small"
                      variant="text"
                      color="primary"
                      :title="$t('drift.actions.collectBaseline')"
                      @click="openBaselineDialog(probe)"
                    />
                    <v-btn
                      v-if="canWrite"
                      icon="mdi-pencil"
                      size="small"
                      variant="text"
                      :title="$t('common.actions.edit')"
                      @click="openProbeDialog(probe)"
                    />
                    <v-btn
                      v-if="canWrite"
                      icon="mdi-delete"
                      size="small"
                      variant="text"
                      color="error"
                      :title="$t('common.actions.delete')"
                      @click="deleteProbe(probe)"
                    />
                  </div>
                </td>
              </tr>
            </tbody>
          </v-table>
          <AppEmptyState
            v-if="!(selectedProfileDetail?.probes || []).length"
            compact illustration="no-inventory"
            :title="$t('drift.probe.empty')"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="profileDetailDialog = false">{{ $t('common.actions.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="probeDialog" width="calc(100vw - 24px)" max-width="720" scrollable>
      <v-card>
        <v-card-title>{{ probeForm.uuid ? $t('drift.probe.editTitle') : $t('drift.probe.createTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="probeForm.name"
            required
            :label="$t('drift.fields.name')"
            variant="outlined"
            hide-details="auto"
            :error-messages="probeErrors.name"
            @update:model-value="probeErrors.name = []"
          />
          <v-select
            v-model="probeForm.probe_type"
            :items="probeTypeItems"
            item-title="title"
            item-value="value"
            :label="$t('drift.fields.type')"
            variant="outlined"
            :disabled="!!probeForm.uuid"
          />
          <v-row dense>
            <v-col cols="12" md="6">
              <v-select
                v-model="probeForm.severity"
                :items="severityItems"
                :label="$t('drift.fields.severity')"
                variant="outlined"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-select
                v-model="probeForm.comparator"
                :items="comparatorItems"
                :label="$t('drift.fields.comparator')"
                variant="outlined"
              />
            </v-col>
          </v-row>
          <CodeEditor
            v-model="probeForm.configText"
            language="json"
            schema-id="drift-probe-config"
            :label="$t('drift.fields.probeConfig')"
            :height="200"
            :error-messages="probeErrors.configText"
            @update:model-value="probeErrors.configText = []"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="probeDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="saving" @click="saveProbe">{{ $t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="baselineDialog" width="calc(100vw - 24px)" max-width="560" scrollable>
      <v-card>
        <v-card-title>{{ $t('drift.baseline.title') }}</v-card-title>
        <v-card-text>
          <v-select
            v-model="baselineForm.node_uuid"
            required
            :items="nodeOptions"
            item-title="title"
            item-value="value"
            :label="$t('drift.fields.referenceNode')"
            variant="outlined"
            hide-details="auto"
            :error-messages="baselineErrors.node_uuid"
            @update:model-value="baselineErrors.node_uuid = []"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="baselineDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :loading="saving" @click="requestBaseline">{{ $t('drift.actions.collect') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="runDetailDialog" width="calc(100vw - 24px)" max-width="1000" scrollable>
      <v-card>
        <v-card-title>{{ $t('drift.findings.title') }}</v-card-title>
        <v-card-text v-if="runDetail">
          <div class="run-summary">
            <v-chip :color="runStatusColor(runDetail.status)" variant="tonal">{{ runDetail.status }}</v-chip>
            <span>{{ runDetail.profile?.name }}</span>
            <span>{{ $t('drift.runDetail.totalNodes', { count: runDetail.total_nodes }) }}</span>
            <span>{{ $t('drift.runDetail.totalFindings', { count: runDetail.total_findings }) }}</span>
          </div>

          <h2 class="section-title">{{ $t('drift.runDetail.nodeStatus') }}</h2>
          <v-table density="compact" class="mb-4">
            <thead>
              <tr>
                <th class="text-left">{{ $t('drift.runDetail.node') }}</th>
                <th class="text-left">{{ $t('drift.fields.status') }}</th>
                <th class="text-left">{{ $t('drift.runDetail.receivedAt') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="node in runDetail.node_statuses || []" :key="node.node_uuid">
                <td>{{ node.node_name }}</td>
                <td>{{ node.status }}</td>
                <td>{{ displayBrowserDateTime(node.received_at, '-') }}</td>
              </tr>
            </tbody>
          </v-table>

          <h2 class="section-title">{{ $t('drift.findings.title') }}</h2>
          <v-table density="compact">
            <thead>
              <tr>
                <th class="text-left">{{ $t('drift.runDetail.node') }}</th>
                <th class="text-left">{{ $t('drift.fields.probes') }}</th>
                <th class="text-left">{{ $t('drift.findings.expected') }}</th>
                <th class="text-left">{{ $t('drift.findings.actual') }}</th>
                <th class="text-left">{{ $t('drift.findings.severity') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="finding in runDetail.findings || []" :key="finding.uuid">
                <td>{{ finding.node?.name || '-' }}</td>
                <td>{{ finding.probe?.name || '-' }}</td>
                <td class="value-cell">{{ finding.baseline_value }}</td>
                <td class="value-cell">{{ finding.actual_value }}</td>
                <td>
                  <v-chip :color="severityColor(finding.severity)" size="x-small" variant="tonal">
                    {{ severityText(finding.severity) }}
                  </v-chip>
                </td>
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
  </section>
</template>

<script setup lang="ts">
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import AppTableState from '@/components/common/AppTableState.vue'
import { hasPermission } from '@/shared/session/user'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { driftApi } from '@/shared/api/drift'
import node_manager from '@/shared/api/node_manager'
import { useClusterWorkspaceContext } from '@/modules/groups/workspace/context'

type JsonObject = Record<string, unknown>

interface ApiResponse<T> {
  data?: T
}

interface PageResult<T> {
  list?: T[]
}

interface NodeOption {
  uuid: string
  name?: string
}

interface DriftUserRef {
  username?: string
  is_disabled?: boolean
}

interface DriftGroupRef {
  id?: number
  name?: string
}

interface DriftProbe {
  uuid: string
  name?: string
  probe_type?: string
  severity?: string
  comparator?: string
  config?: JsonObject
  has_baseline?: boolean
}

interface DriftProfile {
  uuid: string
  name?: string
  group?: DriftGroupRef
  enabled?: boolean
  interval_minutes?: number
  probe_count?: number
  probes?: DriftProbe[]
  created_by?: DriftUserRef
}

interface DriftFinding {
  uuid?: string
  node?: { name?: string }
  probe?: { name?: string }
  baseline_value?: unknown
  actual_value?: unknown
  severity?: string
}

interface DriftRunDetailNodeStatus {
  node_uuid?: string
  node_name?: string
  status?: string
  received_at?: string
}

interface DriftRun {
  uuid: string
  profile?: { name?: string }
  status?: string
  total_nodes?: number
  drifted_nodes?: number
  total_findings?: number
  started_at?: string
  node_statuses?: DriftRunDetailNodeStatus[]
  findings?: DriftFinding[]
}

const { t } = useI18n()
const workspace = useClusterWorkspaceContext()

const activeTab = ref('profiles')
const loading = ref(false)
const saving = ref(false)
const selectedGroup = computed<number | null>({
  get: () => workspace.selectedGroupId.value,
  set: value => { workspace.selectedGroupId.value = value },
})
const profiles = ref<DriftProfile[]>([])
const orphanedProfiles = ref<DriftProfile[]>([])
const runs = ref<DriftRun[]>([])
const nodes = ref<NodeOption[]>([])
const runningProfile = ref<string | null>(null)
const selectedProfileDetail = ref<DriftProfile | null>(null)
const selectedProbe = ref<DriftProbe | null>(null)
const runDetail = ref<DriftRun | null>(null)
let profileLoadGeneration = 0

const profileDialog = ref(false)
const profileDetailDialog = ref(false)
const probeDialog = ref(false)
const baselineDialog = ref(false)
const runDetailDialog = ref(false)

const profileForm = reactive({
  uuid: '',
  name: '',
  group_id: null as number | null,
  enabled: true,
  interval_minutes: 60,
  probes: ['file_hash', 'service_status'] as string[],
})

const probeForm = reactive({
  uuid: '',
  name: '',
  probe_type: 'file_hash',
  severity: 'warning',
  comparator: 'strict',
  configText: '{\n  "path": "/etc/hosts"\n}',
})

const baselineForm = reactive({
  probe_uuid: '',
  node_uuid: '',
})

const profileErrors = reactive({
  name: [] as string[],
  group_id: [] as string[],
})
const probeErrors = reactive({
  name: [] as string[],
  configText: [] as string[],
})
const baselineErrors = reactive({
  node_uuid: [] as string[],
})

const canWrite = computed(() => hasPermission('drift.write'))

const probeTypeItems = computed(() => [
  { title: t('drift.probeTypes.serviceStatus'), value: 'service_status' },
  { title: t('drift.probeTypes.fileHash'), value: 'file_hash' },
  { title: t('drift.probeTypes.packageVersion'), value: 'package_version' },
  { title: t('drift.probeTypes.kernelParam'), value: 'kernel_param' },
  { title: t('drift.probeTypes.customCommand'), value: 'custom_command' },
])
const severityItems = computed(() => [
  { title: t('drift.severityLevels.info'), value: 'info' },
  { title: t('drift.severityLevels.warning'), value: 'warning' },
  { title: t('drift.severityLevels.critical'), value: 'critical' },
])
const comparatorItems = computed(() => [
  { title: t('drift.comparators.strict'), value: 'strict' },
  { title: t('drift.comparators.normalize'), value: 'normalize' },
  { title: t('drift.comparators.version'), value: 'version' },
])

const profileHeaders = computed(() => [
  { title: t('drift.fields.name'), key: 'name', minWidth: 180 },
  { title: t('drift.fields.cluster'), key: 'group', minWidth: 160 },
  { title: t('drift.fields.status'), key: 'enabled', width: 100 },
  { title: t('drift.fields.intervalMinutes'), key: 'interval_minutes', width: 130 },
  { title: t('drift.fields.probes'), key: 'probe_count', width: 100 },
  { title: t('common.fields.actions'), key: 'actions', sortable: false, width: 180 },
])

const orphanedProfileHeaders = computed(() => [
  { title: t('drift.fields.name'), key: 'name', minWidth: 180 },
  { title: t('drift.fields.cluster'), key: 'group', minWidth: 160 },
  { title: t('drift.fields.createdBy'), key: 'created_by', minWidth: 180 },
  { title: t('drift.fields.status'), key: 'enabled', width: 100 },
  { title: t('drift.fields.probes'), key: 'probe_count', width: 100 },
  { title: t('common.fields.actions'), key: 'actions', sortable: false, width: 150 },
])

const runHeaders = computed(() => [
  { title: t('drift.fields.profile'), key: 'profile', minWidth: 180 },
  { title: t('drift.fields.status'), key: 'status', width: 120 },
  { title: t('drift.fields.totalNodes'), key: 'total_nodes', width: 110 },
  { title: t('drift.fields.driftedNodes'), key: 'drifted_nodes', width: 120 },
  { title: t('drift.fields.totalFindings'), key: 'total_findings', width: 110 },
  { title: t('drift.fields.startedAt'), key: 'started_at', minWidth: 180 },
  { title: t('common.fields.actions'), key: 'actions', sortable: false, width: 100 },
])

const groupOptions = computed(() =>
  workspace.groups.value.map(item => ({ title: item.name, value: item.id }))
)

const groupFilterItems = computed(() => [
  { title: t('drift.filter.allClusters'), value: null },
  ...groupOptions.value,
])

const nodeOptions = computed(() =>
  nodes.value.map(item => ({ title: item.name, value: item.uuid }))
)

function paginatedList<T>(data: PageResult<T> | undefined): T[] {
  if (Array.isArray(data?.list)) return data.list
  return []
}

function optionText(items: Array<{ title: string; value: string }>, value?: string) {
  return items.find(item => item.value === value)?.title || value || '-'
}

function probeTypeText(value?: string) {
  return optionText(probeTypeItems.value, value)
}

function severityText(value?: string) {
  return optionText(severityItems.value, value)
}

function comparatorText(value?: string) {
  return optionText(comparatorItems.value, value)
}

function severityColor(value?: string) {
  if (value === 'critical') return 'red'
  if (value === 'warning') return 'orange'
  return 'blue-grey'
}

function runStatusColor(value?: string) {
  if (value === 'completed') return 'green'
  if (value === 'aborted' || value === 'failed') return 'red'
  if (value === 'collecting' || value === 'running') return 'primary'
  return 'orange'
}

function defaultConfig(probeType: string) {
  const configs: Record<string, JsonObject> = {
    service_status: { service_name: '' },
    file_hash: { path: '/etc/hosts' },
    package_version: { package: '' },
    kernel_param: { param: '' },
    custom_command: { command_id: '', args: {} },
  }
  return configs[probeType] || {}
}

function parseJsonObject(text: string): JsonObject {
  const parsed: unknown = JSON.parse((text || '{}').trim() || '{}')
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('not object')
  }
  return parsed as JsonObject
}

async function loadNodes() {
  const res = await node_manager.get_base_node_list('', 1, 100) as ApiResponse<PageResult<NodeOption>>
  nodes.value = paginatedList(res.data)
}

async function loadProfiles() {
  const generation = ++profileLoadGeneration
  const targetGroupId = selectedGroup.value
  const params = targetGroupId ? { group_id: targetGroupId, pageSize: 100 } : { pageSize: 100 }
  const res = await driftApi.getProfiles(params) as ApiResponse<PageResult<DriftProfile>>
  if (generation === profileLoadGeneration) profiles.value = paginatedList(res.data)
}

async function loadOrphanedProfiles() {
  const res = await driftApi.getOrphanedProfiles({ pageSize: 100 }) as ApiResponse<PageResult<DriftProfile>>
  orphanedProfiles.value = paginatedList(res.data)
}

async function loadRuns() {
  const res = await driftApi.getRuns(undefined, { pageSize: 100 }) as ApiResponse<PageResult<DriftRun>>
  runs.value = paginatedList(res.data)
}

async function loadAll() {
  loading.value = true
  try {
    await Promise.all([loadNodes(), loadProfiles(), loadOrphanedProfiles(), loadRuns()])
  } catch (error) {
    showRequestError(message, null, error, t('drift.messages.dataLoadFailed'))
  } finally {
    loading.value = false
  }
}

function openProfileDialog(item: DriftProfile | null = null) {
  clearProfileErrors()
  profileForm.uuid = item?.uuid || ''
  profileForm.name = item?.name || ''
  profileForm.group_id = item?.group?.id || selectedGroup.value || groupOptions.value[0]?.value || null
  profileForm.enabled = item?.enabled ?? true
  profileForm.interval_minutes = item?.interval_minutes || 60
  profileForm.probes = ['file_hash', 'service_status']
  profileDialog.value = true
}

function clearProfileErrors() {
  profileErrors.name = []
  profileErrors.group_id = []
}

async function saveProfile() {
  clearProfileErrors()
  let valid = true
  if (!profileForm.name.trim() || !profileForm.group_id) {
    if (!profileForm.name.trim()) profileErrors.name = [t('drift.validation.nameRequired')]
    if (!profileForm.group_id) profileErrors.group_id = [t('drift.validation.selectTargetCluster')]
    valid = false
  }
  if (!valid) {
    return
  }
  saving.value = true
  try {
    const payload = {
      name: profileForm.name,
      group_id: profileForm.group_id,
      enabled: profileForm.enabled,
      interval_minutes: profileForm.interval_minutes,
      probes: profileForm.probes,
    }
    const res = profileForm.uuid
      ? await driftApi.updateProfile(profileForm.uuid, {
        name: payload.name,
        enabled: payload.enabled,
        interval_minutes: payload.interval_minutes,
      })
      : await driftApi.createProfile(payload)
    message.showApiSuccess(null, res, 'common.feedback.success')
    profileDialog.value = false
    await Promise.all([loadProfiles(), loadOrphanedProfiles(), loadRuns()])
  } catch (error) {
    showRequestError(message, null, error, t('drift.messages.profileSaveFailed'))
  } finally {
    saving.value = false
  }
}

async function deleteProfile(item: DriftProfile) {
  if (!item?.uuid) return
  saving.value = true
  try {
    const res = await driftApi.deleteProfile(item.uuid)
    message.showApiSuccess(null, res, 'common.feedback.success')
    await Promise.all([loadProfiles(), loadOrphanedProfiles(), loadRuns()])
  } catch (error) {
    showRequestError(message, null, error, t('drift.messages.profileDeleteFailed'))
  } finally {
    saving.value = false
  }
}

async function openProfileDetail(item: DriftProfile) {
  try {
    const res = await driftApi.getProfile(item.uuid) as ApiResponse<DriftProfile>
    selectedProfileDetail.value = res.data || null
    profileDetailDialog.value = true
  } catch (error) {
    showRequestError(message, null, error, t('drift.messages.profileDetailLoadFailed'))
  }
}

function openProbeDialog(item: DriftProbe | null = null) {
  clearProbeErrors()
  selectedProbe.value = item
  probeForm.uuid = item?.uuid || ''
  probeForm.name = item?.name || ''
  probeForm.probe_type = item?.probe_type || 'file_hash'
  probeForm.severity = item?.severity || 'warning'
  probeForm.comparator = item?.comparator || 'strict'
  probeForm.configText = JSON.stringify(item?.config || defaultConfig(probeForm.probe_type), null, 2)
  probeDialog.value = true
}

function clearProbeErrors() {
  probeErrors.name = []
  probeErrors.configText = []
}

async function saveProbe() {
  clearProbeErrors()
  if (!selectedProfileDetail.value?.uuid || !probeForm.name.trim()) {
    probeErrors.name = [t('drift.validation.probeNameRequired')]
    return
  }
  let config: JsonObject
  try {
    config = parseJsonObject(probeForm.configText)
  } catch {
    probeErrors.configText = [t('drift.validation.probeConfigObject')]
    return
  }
  saving.value = true
  try {
    const payload = {
      name: probeForm.name,
      probe_type: probeForm.probe_type,
      config,
      severity: probeForm.severity,
      comparator: probeForm.comparator,
    }
    const res = probeForm.uuid
      ? await driftApi.updateProbe(probeForm.uuid, {
        name: payload.name,
        config: payload.config,
        severity: payload.severity,
        comparator: payload.comparator,
      })
      : await driftApi.createProbe(selectedProfileDetail.value.uuid, payload)
    message.showApiSuccess(null, res, 'common.feedback.success')
    probeDialog.value = false
    await refreshProfileDetail()
  } catch (error) {
    showRequestError(message, null, error, t('drift.messages.probeSaveFailed'))
  } finally {
    saving.value = false
  }
}

async function deleteProbe(item: DriftProbe) {
  if (!item?.uuid) return
  saving.value = true
  try {
    const res = await driftApi.deleteProbe(item.uuid)
    message.showApiSuccess(null, res, 'common.feedback.success')
    await refreshProfileDetail()
  } catch (error) {
    showRequestError(message, null, error, t('drift.messages.probeDeleteFailed'))
  } finally {
    saving.value = false
  }
}

async function refreshProfileDetail() {
  if (!selectedProfileDetail.value?.uuid) return
  const res = await driftApi.getProfile(selectedProfileDetail.value.uuid) as ApiResponse<DriftProfile>
  selectedProfileDetail.value = res.data || null
  await Promise.all([loadProfiles(), loadOrphanedProfiles()])
}

function openBaselineDialog(probe: DriftProbe) {
  clearBaselineErrors()
  baselineForm.probe_uuid = probe.uuid
  baselineForm.node_uuid = nodeOptions.value[0]?.value || ''
  baselineDialog.value = true
}

function clearBaselineErrors() {
  baselineErrors.node_uuid = []
}

async function requestBaseline() {
  clearBaselineErrors()
  if (!baselineForm.probe_uuid || !baselineForm.node_uuid) {
    baselineErrors.node_uuid = [t('drift.validation.selectReferenceNode')]
    return
  }
  saving.value = true
  try {
    const res = await driftApi.requestBaseline({
      probe_uuid: baselineForm.probe_uuid,
      node_uuid: baselineForm.node_uuid,
    })
    message.showApiSuccess(null, res, 'common.feedback.success')
    baselineDialog.value = false
    await refreshProfileDetail()
  } catch (error) {
    showRequestError(message, null, error, t('drift.messages.baselineRequestFailed'))
  } finally {
    saving.value = false
  }
}

async function runProfile(item: DriftProfile) {
  if (!item?.uuid) return
  runningProfile.value = item.uuid
  try {
    const res = await driftApi.runProfile(item.uuid) as ApiResponse<{ uuid?: string }>
    message.showApiSuccess(null, res, 'common.feedback.success')
    await Promise.all([loadProfiles(), loadOrphanedProfiles(), loadRuns()])
    if (res.data?.uuid) await openRunDetail(res.data.uuid)
  } catch (error) {
    showRequestError(message, null, error, t('drift.messages.runTriggerFailed'))
  } finally {
    runningProfile.value = null
  }
}

async function openRunDetail(runUuid: string) {
  try {
    const res = await driftApi.getRun(runUuid) as ApiResponse<DriftRun>
    runDetail.value = res.data || null
    runDetailDialog.value = true
  } catch (error) {
    showRequestError(message, null, error, t('drift.messages.runResultLoadFailed'))
  }
}

watch(() => workspace.selectedGroupId.value, (next, previous) => {
  if (next === previous) return
  void loadProfiles().catch(error => {
    showRequestError(message, null, error, t('drift.messages.dataLoadFailed'))
  })
})

onMounted(loadAll)
</script>

<style scoped>
.drift-page {
  gap: 16px;
}

.drift-toolbar {
  flex-wrap: wrap;
}

.drift-filter {
  max-width: 260px;
}

.drift-window {
  margin-top: 12px;
}

.table-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.dialog-title {
  display: flex;
  align-items: center;
  gap: 12px;
}

.run-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
}

.section-title {
  margin: 10px 0;
  font-size: 16px;
}

.value-cell {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
