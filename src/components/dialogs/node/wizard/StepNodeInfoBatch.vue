<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SelectNodeGroup from '@/components/input/selectNodeGroup.vue'
import UploadFiles from '@/components/input/uploadFiles.vue'
import { apiNodesPath } from '@/shared/api/paths'
import { withDownloadTicket } from '@/shared/realtime/client'
import nodeGroupApi from '@/shared/api/node_group'
import validate from '@/scripts/utils/validate'
import type { BatchNodeDraft } from '@/components/dialogs/node/wizard/types'

interface GroupOption {
  title: string
  value: number
}

interface ParsedStructuredRow {
  node_name?: string
  node_tags?: string[]
  description?: string
  group_name?: string | null
  node_group?: number | null
  node_auth_restrictions?: {
    enable?: boolean
    method?: number | null
    value?: string | null
  }
  errors?: string[]
}

const props = defineProps<{
  modelValue: BatchNodeDraft[]
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', rows: BatchNodeDraft[]): void
}>()

const { t } = useI18n()

const sourceMode = ref<'quick' | 'excel'>('quick')
const groupOptions = ref<GroupOption[]>([])
const listError = ref('')
let rowSeq = 0

const gen = reactive({
  namePattern: 'node-{n}',
  count: 3,
  startIndex: 1,
  zeroPad: 2,
  groupId: null as number | string | null,
  hostPattern: '',
  hostStart: 10,
  bindIpRestriction: false,
})

const importUploadBaseUrl = computed(() => apiNodesPath('/import'))

const hostPatternLooksLikeIp = computed(() => {
  const sample = gen.hostPattern.trim().replace(/\{(?:n|ip|i)\}/gi, String(gen.hostStart || 1))
  return Boolean(sample) && validate.validateIpAddress(sample)
})

const rows = computed({
  get: () => props.modelValue,
  set: (next: BatchNodeDraft[]) => emit('update:modelValue', next),
})

function nextRowId(): string {
  rowSeq += 1
  return `batch-row-${Date.now()}-${rowSeq}`
}

function groupNameById(id: number | null): string {
  if (!id) return ''
  return groupOptions.value.find((g) => g.value === id)?.title || ''
}

onMounted(async () => {
  try {
    const res = await nodeGroupApi.getNodeGroupListApi({ page: 1, pageSize: 1000 }) as { data?: { list?: unknown[] } }
    const list = Array.isArray(res?.data?.list) ? res.data.list : []
    groupOptions.value = list.flatMap((item): GroupOption[] => {
      if (!item || typeof item !== 'object') return []
      const g = item as { group_id?: unknown; group_name?: unknown }
      return typeof g.group_id === 'number' && typeof g.group_name === 'string'
        ? [{ title: g.group_name, value: g.group_id }]
        : []
    })
  } catch {
    groupOptions.value = []
  }
})

function formatIndex(num: number, pad: number): string {
  const width = Math.min(Math.max(Number(pad) || 0, 0), 6)
  return width > 0 ? String(num).padStart(width, '0') : String(num)
}

function generateRows() {
  listError.value = ''
  const count = Math.min(Math.max(Math.trunc(Number(gen.count) || 1), 1), 100)
  const start = Math.trunc(Number(gen.startIndex) || 1)
  const hostStart = Math.trunc(Number(gen.hostStart) || 1)
  const pattern = (gen.namePattern || 'node-{n}').trim()
  const hostPattern = gen.hostPattern.trim()
  const groupNum = gen.groupId === null || gen.groupId === '' ? null : Number(gen.groupId)
  const resolvedGroupId = groupNum !== null && Number.isFinite(groupNum) ? groupNum : null
  const bindIp = gen.bindIpRestriction && hostPatternLooksLikeIp.value

  const created: BatchNodeDraft[] = Array.from({ length: count }, (_, idx) => {
    const seq = formatIndex(start + idx, gen.zeroPad)
    const nodeName = /\{(?:n|i)\}/i.test(pattern) ? pattern.replace(/\{(?:n|i)\}/gi, seq) : `${pattern}-${seq}`
    const sshHost = hostPattern
      ? (/\{(?:n|ip|i)\}/i.test(hostPattern) ? hostPattern.replace(/\{(?:n|ip|i)\}/gi, String(hostStart + idx)) : hostPattern)
      : ''
    const isIp = Boolean(sshHost) && validate.validateIpAddress(sshHost)
    return {
      id: nextRowId(),
      nodeName,
      nodeTags: [],
      description: '',
      groupId: resolvedGroupId,
      groupName: groupNameById(resolvedGroupId),
      authRestrictions: bindIp && isIp
        ? { enable: true, method: 2, value: sshHost }
        : { enable: false, method: 1, value: null },
      sshHost,
      sshPort: 22,
      sshUsername: 'root',
      error: '',
    }
  })

  rows.value = created
}

function addEmptyRow() {
  listError.value = ''
  rows.value = [
    ...rows.value,
    {
      id: nextRowId(),
      nodeName: '',
      nodeTags: [],
      description: '',
      groupId: null,
      groupName: '',
      authRestrictions: { enable: false, method: 1, value: null },
      sshHost: '',
      sshPort: 22,
      sshUsername: 'root',
      error: '',
    },
  ]
}

function removeRow(id: string) {
  rows.value = rows.value.filter((item) => item.id !== id)
}

function clearRows() {
  listError.value = ''
  rows.value = []
}

function updateRowName(row: BatchNodeDraft, value: string) {
  row.nodeName = value
  row.error = ''
  row.importError = ''
}

function updateRowHost(row: BatchNodeDraft, value: string) {
  const prevHost = row.sshHost.trim()
  row.sshHost = value
  const next = value.trim()
  // 联动：若该行已启用 IP 登录限制且与旧主机同步，则同步更新限制 IP
  if (
    row.authRestrictions.enable
    && row.authRestrictions.method === 2
    && validate.validateIpAddress(next)
    && (!row.authRestrictions.value || row.authRestrictions.value === prevHost)
  ) {
    row.authRestrictions.value = next
  }
}

function updateRowGroup(row: BatchNodeDraft, groupId: number | null) {
  row.groupId = groupId
  row.groupName = groupNameById(groupId)
  row.importError = ''
}

function clearRowAuth(row: BatchNodeDraft) {
  row.authRestrictions = { enable: false, method: 1, value: null }
  row.error = ''
  row.importError = ''
}

function validateRowAuthRestrictions(row: BatchNodeDraft): string {
  const auth = row.authRestrictions
  if (!auth.enable) return ''
  if (![1, 2, 3].includes(auth.method)) return t('node.validation.authMethodRequired')
  const val = String(auth.value || '').trim()
  if (!val) return t('node.validation.authValueRequired')
  if (auth.method === 1 && !validate.validateSubnetMask(val)) return t('node.validation.subnetInvalid')
  if (auth.method === 2 && !validate.validateIpAddress(val)) return t('node.validation.ipInvalid')
  if (auth.method === 3 && !validate.validate_MAC(val)) return t('node.validation.macInvalid')
  return ''
}

async function downloadTemplate() {
  try {
    const url = await withDownloadTicket(apiNodesPath('/import/template'))
    window.open(url, '_blank', 'noopener,noreferrer')
  } catch {
    listError.value = t('common.feedback.operationFailed')
  }
}

function handleExcelMerged(data: {
  results?: {
    rows?: ParsedStructuredRow[]
    datas?: Array<[string, string[], string | null, string | null, boolean, string | null, string | null]>
    errors?: boolean[][]
    error_msgs?: string[][]
  }
}) {
  listError.value = ''
  const structured = data?.results?.rows
  if (Array.isArray(structured) && structured.length > 0) {
    rows.value = structured.map((item) => {
      const auth = item.node_auth_restrictions || {}
      const authEnable = Boolean(auth.enable)
      const authValue = auth.value ? String(auth.value) : null
      const ipHost = authEnable && auth.method === 2 && authValue && validate.validateIpAddress(authValue) ? authValue : ''
      return {
        id: nextRowId(),
        nodeName: String(item.node_name || '').trim(),
        nodeTags: Array.isArray(item.node_tags) ? item.node_tags : [],
        description: String(item.description || ''),
        groupId: typeof item.node_group === 'number' ? item.node_group : null,
        groupName: String(item.group_name || ''),
        authRestrictions: {
          enable: authEnable,
          method: authEnable ? (auth.method ?? 1) : 1,
          value: authEnable ? authValue : null,
        },
        sshHost: ipHost,
        sshPort: 22,
        sshUsername: 'root',
        error: '',
        importError: Array.isArray(item.errors) && item.errors.length ? item.errors[0] : '',
      }
    })
    return
  }

  // 兼容旧响应结构
  const legacy = data?.results?.datas || []
  const errors = data?.results?.errors || []
  const errorMsgs = data?.results?.error_msgs || []
  rows.value = legacy.map((item, idx) => {
    const rowErr = (errors[idx] || []).map((flag, col) => (flag ? errorMsgs[idx]?.[col] : '')).find(Boolean) || ''
    const groupName = item[3] ? String(item[3]) : ''
    const matchedGroup = groupOptions.value.find((g) => g.title === groupName)
    const authEnable = Boolean(item[4])
    const methodNum = item[5] === '限制MAC' ? 3 : item[5] === '限制IP' ? 2 : 1
    const authVal = item[6] ? String(item[6]) : null
    return {
      id: nextRowId(),
      nodeName: String(item[0] || '').trim(),
      nodeTags: Array.isArray(item[1]) ? item[1] : [],
      description: String(item[2] || ''),
      groupId: matchedGroup?.value ?? null,
      groupName,
      authRestrictions: {
        enable: authEnable,
        method: methodNum,
        value: authEnable ? authVal : null,
      },
      sshHost: authEnable && methodNum === 2 && authVal && validate.validateIpAddress(authVal) ? authVal : '',
      sshPort: 22,
      sshUsername: 'root',
      error: '',
      importError: rowErr,
    }
  })
}

function validateRows(): boolean {
  listError.value = ''
  if (rows.value.length === 0) {
    listError.value = t('node.control.install.wizard.batch.emptyList')
    return false
  }
  const seen = new Set<string>()
  let valid = true
  for (const row of rows.value) {
    const name = row.nodeName.trim()
    const authErr = validateRowAuthRestrictions(row)
    if (!name) {
      row.error = t('node.control.install.wizard.batch.nameRequired')
      valid = false
    } else if (seen.has(name)) {
      row.error = t('node.control.install.wizard.batch.duplicateName')
      valid = false
    } else if (authErr) {
      row.error = authErr
      valid = false
    } else {
      seen.add(name)
      row.error = ''
    }
    if (row.importError) {
      valid = false
    }
  }
  return valid
}

function applyBackendNameErrors(duplicates: string[], invalid: Record<string, string>) {
  const dupSet = new Set(duplicates)
  for (const row of rows.value) {
    const name = row.nodeName.trim()
    if (invalid[name]) {
      row.error = invalid[name]
    } else if (dupSet.has(name)) {
      row.error = t('node.control.install.wizard.batch.duplicateName')
    }
  }
}

defineExpose({ validate: validateRows, applyBackendNameErrors })
</script>

<template>
  <div class="step-batch" data-testid="step-node-info-batch">
    <!-- 顶部输入源切换 -->
    <div class="step-batch__source-bar">
      <v-btn-toggle
        v-model="sourceMode"
        mandatory
        divided
        variant="outlined"
        density="compact"
        color="primary"
      >
        <v-btn value="quick" size="small" data-testid="batch-source-quick">
          {{ t('node.control.install.wizard.batch.sourceQuick') }}
        </v-btn>
        <v-btn value="excel" size="small" data-testid="batch-source-excel">
          {{ t('node.control.install.wizard.batch.sourceExcel') }}
        </v-btn>
      </v-btn-toggle>

      <div class="step-batch__table-tools">
        <v-chip v-if="rows.length" size="x-small" variant="tonal" color="primary">
          {{ t('node.control.install.wizard.batch.summaryTotal', { count: rows.length }) }}
        </v-chip>
        <v-btn
          size="x-small"
          variant="tonal"
          prepend-icon="mdi-plus"
          data-testid="batch-add-row-btn"
          @click="addEmptyRow"
        >
          {{ t('node.control.install.wizard.batch.addRow') }}
        </v-btn>
        <v-btn
          v-if="rows.length"
          size="x-small"
          variant="text"
          @click="clearRows"
        >
          {{ t('node.control.install.wizard.batch.clearList') }}
        </v-btn>
      </div>
    </div>

    <!-- 快捷批量生成 -->
    <div v-if="sourceMode === 'quick'" class="step-batch__generator" data-testid="batch-quick-generator">
      <div class="step-batch__gen-grid">
        <v-text-field
          v-model="gen.namePattern"
          class="step-batch__col-6"
          data-testid="batch-gen-name-pattern"
          density="compact"
          variant="outlined"
          hide-details
          :label="t('node.control.install.wizard.batch.namePattern')"
          placeholder="gpu-{n}"
        />
        <v-text-field
          v-model.number="gen.count"
          class="step-batch__col-2"
          data-testid="batch-gen-count"
          type="number"
          min="1"
          max="100"
          density="compact"
          variant="outlined"
          hide-details
          :label="t('node.control.install.wizard.batch.count')"
        />
        <v-text-field
          v-model.number="gen.startIndex"
          class="step-batch__col-2"
          type="number"
          density="compact"
          variant="outlined"
          hide-details
          :label="t('node.control.install.wizard.batch.startIndex')"
        />
        <v-text-field
          v-model.number="gen.zeroPad"
          class="step-batch__col-2"
          type="number"
          min="0"
          max="6"
          density="compact"
          variant="outlined"
          hide-details
          :label="t('node.control.install.wizard.batch.zeroPad')"
        />

        <SelectNodeGroup
          v-model="gen.groupId"
          class="step-batch__col-6"
          density="compact"
          variant="outlined"
          hide-details
        />
        <v-text-field
          v-model="gen.hostPattern"
          :class="gen.hostPattern.trim() ? 'step-batch__col-4' : 'step-batch__col-6'"
          data-testid="batch-gen-host-pattern"
          density="compact"
          variant="outlined"
          hide-details
          :label="t('node.control.install.wizard.batch.hostPattern')"
          placeholder="10.0.0.{ip}"
        />
        <v-text-field
          v-if="gen.hostPattern.trim()"
          v-model.number="gen.hostStart"
          class="step-batch__col-2"
          type="number"
          density="compact"
          variant="outlined"
          hide-details
          :label="t('node.control.install.wizard.batch.hostStart')"
        />
      </div>

      <div class="step-batch__gen-footer">
        <v-checkbox
          v-if="hostPatternLooksLikeIp"
          v-model="gen.bindIpRestriction"
          density="compact"
          hide-details
          color="primary"
          :label="t('node.control.install.wizard.batch.bindIpRestriction')"
        />
        <v-btn
          class="step-batch__gen-submit"
          color="primary"
          variant="tonal"
          size="small"
          prepend-icon="mdi-auto-fix"
          data-testid="batch-generate-btn"
          @click="generateRows"
        >
          {{ t('node.control.install.wizard.batch.generate') }}
        </v-btn>
      </div>
    </div>

    <!-- Excel 导入 -->
    <div v-else class="step-batch__excel" data-testid="batch-excel-importer">
      <div class="step-batch__excel-top">
        <v-btn
          size="small"
          variant="tonal"
          color="primary"
          prepend-icon="mdi-download"
          @click="downloadTemplate"
        >
          {{ t('node.create.downloadTemplate') }}
        </v-btn>
      </div>
      <UploadFiles
        :label="t('node.create.uploadList')"
        accept=".xlsx"
        auto_upload
        :base_url="importUploadBaseUrl"
        merge_path="merge"
        prepend_icon="mdi-table-arrow-up"
        :success_callback="handleExcelMerged"
        hide_progress
      />
    </div>

    <!-- 统一可编辑预览表 -->
    <div v-if="rows.length > 0" class="step-batch__table-wrap" data-testid="batch-preview-table">
      <v-table density="compact" class="step-batch__table">
        <thead>
          <tr>
            <th class="step-batch__col-idx">#</th>
            <th>{{ t('node.fields.name') }}</th>
            <th>{{ t('node.fields.group') }}</th>
            <th>{{ t('node.control.install.form.host') }}</th>
            <th>{{ t('node.security.title') }}</th>
            <th class="step-batch__col-act"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in rows" :key="row.id" :data-testid="`batch-row-${index}`">
            <td class="step-batch__cell-idx text-caption text-medium-emphasis">{{ index + 1 }}</td>
            <td>
              <v-text-field
                :model-value="row.nodeName"
                density="compact"
                variant="outlined"
                hide-details="auto"
                :error-messages="(row.error || row.importError) ? [row.error || row.importError || ''] : []"
                @update:model-value="(val) => updateRowName(row, val)"
              />
            </td>
            <td>
              <v-select
                :model-value="row.groupId"
                :items="groupOptions"
                density="compact"
                variant="outlined"
                hide-details
                clearable
                @update:model-value="(val) => updateRowGroup(row, val)"
              />
            </td>
            <td>
              <v-text-field
                :model-value="row.sshHost"
                density="compact"
                variant="outlined"
                hide-details
                placeholder="10.0.0.10"
                @update:model-value="(val) => updateRowHost(row, val)"
              />
            </td>
            <td>
              <v-chip
                v-if="row.authRestrictions.enable"
                size="x-small"
                :color="validateRowAuthRestrictions(row) ? 'error' : 'warning'"
                variant="tonal"
                closable
                data-testid="batch-row-auth-chip"
                @click:close="clearRowAuth(row)"
              >
                {{ row.authRestrictions.value?.trim() || t('node.validation.authValueRequired') }}
              </v-chip>
              <span v-else class="text-caption text-medium-emphasis">—</span>
            </td>
            <td class="text-right">
              <v-btn
                icon="mdi-close"
                size="x-small"
                variant="text"
                :aria-label="t('common.actions.delete')"
                @click="removeRow(row.id)"
              />
            </td>
          </tr>
        </tbody>
      </v-table>
    </div>

    <div v-if="listError" class="step-batch__error" data-testid="batch-list-error">
      <v-icon icon="mdi-alert-circle-outline" size="14" />
      <span>{{ listError }}</span>
    </div>
  </div>
</template>

<style scoped>
.step-batch {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.step-batch__source-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.step-batch__table-tools {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.step-batch__generator {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.step-batch__gen-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 10px 8px;
  align-items: center;
}

.step-batch__col-6 {
  grid-column: span 6;
}

.step-batch__col-4 {
  grid-column: span 4;
}

.step-batch__col-2 {
  grid-column: span 2;
}

.step-batch__gen-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 32px;
  padding-top: 2px;
}

.step-batch__gen-submit {
  margin-left: auto;
}

.step-batch__excel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.step-batch__table-wrap {
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  max-height: 290px;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.28) transparent;
}

.step-batch__table :deep(th) {
  vertical-align: middle !important;
  white-space: nowrap;
}

.step-batch__table :deep(td) {
  height: auto !important;
  padding: 8px 10px !important;
  vertical-align: middle !important;
}

.step-batch__col-idx,
.step-batch__cell-idx {
  width: 40px;
  text-align: center;
}

.step-batch__col-act {
  width: 44px;
}

.step-batch__error {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: rgb(var(--v-theme-error));
}

@media (max-width: 680px) {
  .step-batch__gen-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }

  .step-batch__col-6,
  .step-batch__col-4 {
    grid-column: span 6;
  }

  .step-batch__col-2 {
    grid-column: span 2;
  }
}
</style>
