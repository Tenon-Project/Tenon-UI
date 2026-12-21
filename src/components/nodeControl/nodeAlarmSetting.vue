<script setup lang="ts">
// @ts-nocheck
import { computed, ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import message from "@/scripts/utils/message"
import NodePanelState from '@/components/nodeControl/NodePanelState.vue'
import { getNodeDisksApi, getNodeAlarmApi, updateNodeAlarmApi } from "@/shared/api/node_manager"
import { usePanelRefresh } from '@/modules/nodes/node-control/composables/usePanelRefresh'

const { t } = useI18n()

const props = defineProps<{
  node_uuid: string
}>()

interface DiskRule {
  device: string | null
  threshold: number
}

interface AlarmSettings {
  enable: boolean
  delay_seconds: number
  interval: number
  cpu: { enable: boolean; threshold: number }
  memory: { enable: boolean; threshold: number }
  network: {
    enable: boolean
    send_threshold: number
    send_threshold_unit: string
    receive_threshold: number
    receive_threshold_unit: string
  }
  disk: DiskRule[]
}

const NETWORK_RATE_UNIT_OPTIONS = [
  { title: 'B/s', value: 'B/s', factor: 1 },
  { title: 'KiB/s', value: 'KiB/s', factor: 1024 },
  { title: 'MiB/s', value: 'MiB/s', factor: 1024 ** 2 },
  { title: 'GiB/s', value: 'GiB/s', factor: 1024 ** 3 },
  { title: 'TiB/s', value: 'TiB/s', factor: 1024 ** 4 },
]

function normalizeNetworkUnit(unit: string | null | undefined) {
  return NETWORK_RATE_UNIT_OPTIONS.some((item) => item.value === unit) ? unit : 'B/s'
}

function getNetworkUnitFactor(unit: string | null | undefined) {
  return NETWORK_RATE_UNIT_OPTIONS.find((item) => item.value === normalizeNetworkUnit(unit))?.factor ?? 1
}

function normalizeAlarmSetting(data: any): AlarmSettings {
  const network = data?.network || {}
  return {
    enable: Boolean(data?.enable),
    delay_seconds: Number(data?.delay_seconds ?? 360),
    interval: Number(data?.interval ?? 60),
    cpu: {
      enable: Boolean(data?.cpu?.enable),
      threshold: Number(data?.cpu?.threshold ?? 80),
    },
    memory: {
      enable: Boolean(data?.memory?.enable),
      threshold: Number(data?.memory?.threshold ?? 80),
    },
    network: {
      enable: Boolean(network.enable),
      send_threshold: Number(network.send_threshold ?? 6000000),
      send_threshold_unit: normalizeNetworkUnit(network.send_threshold_unit),
      receive_threshold: Number(network.receive_threshold ?? 6000000),
      receive_threshold_unit: normalizeNetworkUnit(network.receive_threshold_unit),
    },
    disk: Array.isArray(data?.disk) ? data.disk : [{ device: null, threshold: 70 }],
  }
}

const settings = ref<AlarmSettings>({
  enable: true, delay_seconds: 360, interval: 60,
  cpu: { enable: true, threshold: 80 },
  memory: { enable: true, threshold: 80 },
  network: {
    enable: true,
    send_threshold: 6000000,
    send_threshold_unit: 'B/s',
    receive_threshold: 6000000,
    receive_threshold_unit: 'B/s',
  },
  disk: [{ device: null, threshold: 70 }]
})

const disk_partition = ref<string[]>([])
const loading = ref(false)
const saving = ref(false)
const alarmEnabled = computed(() => settings.value.enable)
const hasDiskPartitions = computed(() => disk_partition.value.length > 0)

/** 服务端最后一次下发的配置快照，用于判断用户是否有未保存的修改。 */
const savedSettingsSnapshot = ref<string>(JSON.stringify(settings.value))

const isDirty = (): boolean => JSON.stringify(settings.value) !== savedSettingsSnapshot.value
const dirty = computed(() => isDirty())

function load_disk_partition_list() {
  return getNodeDisksApi(props.node_uuid).then((response: any) => {
    disk_partition.value = Array.isArray(response?.data?.disk_partition)
      ? response.data.disk_partition
      : []
  }).catch(() => {
    disk_partition.value = []
  })
}

function load_alarm_setting() {
  return getNodeAlarmApi(props.node_uuid).then((response: any) => {
    settings.value = normalizeAlarmSetting(response.data)
    savedSettingsSnapshot.value = JSON.stringify(settings.value)
  }).catch((err) => { console.warn('加载告警配置失败:', err) })
}

async function loadAll() {
  loading.value = true
  try {
    await Promise.all([load_disk_partition_list(), load_alarm_setting()])
  } finally {
    loading.value = false
  }
}

function reset_alarm_setting() {
  try {
    settings.value = normalizeAlarmSetting(JSON.parse(savedSettingsSnapshot.value))
  } catch {
    void load_alarm_setting()
  }
}

function save_alarm_setting() {
  const submitted = JSON.stringify(settings.value)
  saving.value = true
  updateNodeAlarmApi(props.node_uuid, { setting: settings.value })
    .then((response: any) => {
      savedSettingsSnapshot.value = submitted
      message.showApiSuccess(null, response, 'api.node.alarmUpdated')
    })
    .catch((err) => { message.showApiError(null, err) })
    .finally(() => { saving.value = false })
}

function update_network_unit(field: 'send_threshold' | 'receive_threshold', unitField: 'send_threshold_unit' | 'receive_threshold_unit', nextUnit: string) {
  const currentUnit = normalizeNetworkUnit(settings.value.network[unitField])
  const nextNormalizedUnit = normalizeNetworkUnit(nextUnit)
  const currentFactor = getNetworkUnitFactor(currentUnit)
  const nextFactor = getNetworkUnitFactor(nextNormalizedUnit)
  const currentValue = Number(settings.value.network[field] ?? 0)
  const currentBytes = currentValue * currentFactor
  settings.value.network[field] = Math.round(currentBytes / nextFactor)
  settings.value.network[unitField] = nextNormalizedUnit
}

function add_disk_rule() {
  if (!hasDiskPartitions.value) {
    message.showWarning(null, t('node.control.alarm.empty.noDisks'))
    return
  }
  settings.value.disk.push({ device: null, threshold: 70 })
}

function delete_disk_rule(index: number) { settings.value.disk.splice(index, 1) }

onMounted(() => { void loadAll() })

// 告警配置是可编辑表单：面板被缓存后重新启用时，只有用户没有未保存修改
// 才按陈旧阈值重取，避免覆盖正在编辑的内容。
usePanelRefresh(() => {
  if (!isDirty()) load_alarm_setting()
}, { staleMs: 60_000 })
</script>

<template>
  <section class="alarm-setting">
    <div class="alarm-setting__toolbar">
      <div class="alarm-setting__chips">
        <v-chip :color="alarmEnabled ? 'success' : 'warning'" size="small" variant="tonal">
          {{ alarmEnabled ? $t('node.control.alarm.status.enabled') : $t('node.control.alarm.status.disabled') }}
        </v-chip>
      </div>
      <v-btn color="primary" prepend-icon="mdi-content-save" variant="flat" :loading="saving" @click="save_alarm_setting()">
        {{ $t('common.actions.save') }}
      </v-btn>
    </div>

    <div v-if="loading" class="alarm-setting__skeleton" data-testid="alarm-loading-skeleton">
      <v-skeleton-loader type="heading, list-item-two-line, list-item-two-line, list-item-two-line" />
    </div>

    <template v-else>
    <section class="alarm-card alarm-card--base">
      <div class="alarm-card__header">
        <div class="alarm-card__title-row">
          <div class="alarm-card__icon alarm-card__icon--base">
            <v-icon icon="mdi-shield-alert-outline" />
          </div>
          <div>
            <div class="alarm-card__title">{{ $t('node.control.alarm.sections.thresholds') }}</div>
          </div>
        </div>
      </div>
      <div class="alarm-card__body">
        <div class="alarm-base-stack">
          <div class="alarm-field alarm-field--switch alarm-field--switch--wide alarm-switch-panel">
            <v-switch
              v-model="settings.enable"
              color="primary"
              density="compact"
              :label="$t('node.control.alarm.fields.enableNode')"
            />
          </div>
          <div class="alarm-grid alarm-grid--basic" :class="{ 'alarm-section--dimmed': !alarmEnabled }">
            <v-text-field
              v-model.number="settings.delay_seconds"
              :disabled="!alarmEnabled"
              type="number"
              variant="outlined"
              density="compact"
              :label="$t('node.control.alarm.fields.delaySeconds')"
            />
            <v-text-field
              v-model.number="settings.interval"
              :disabled="!alarmEnabled"
              type="number"
              variant="outlined"
              density="compact"
              :label="$t('node.control.alarm.fields.intervalSeconds')"
            />
          </div>
        </div>
      </div>
    </section>

    <section class="alarm-card alarm-card--metrics">
      <div class="alarm-card__header">
        <div class="alarm-card__title-row">
          <div class="alarm-card__icon alarm-card__icon--metrics">
            <v-icon icon="mdi-chart-box-outline" />
          </div>
          <div>
            <div class="alarm-card__title">{{ $t('node.control.alarm.sections.metrics') }}</div>
          </div>
        </div>
      </div>
      <div class="alarm-card__body alarm-card__body--tight" :class="{ 'alarm-section--dimmed': !alarmEnabled }">
        <div class="alarm-metric-stack">
          <div class="alarm-metric-row alarm-metric-row--cpu">
            <div class="alarm-metric-row__head">
              <div class="alarm-metric-row__badge alarm-metric-row__badge--cpu">
                <v-icon icon="mdi-cpu-64-bit" size="18" />
              </div>
              <div class="alarm-metric-row__copy">
                <strong>{{ $t('node.control.alarm.metrics.cpu') }}</strong>
              </div>
            </div>
            <div class="alarm-metric-row__controls">
              <div class="alarm-metric-row__switch">
                <v-switch
                  v-model="settings.cpu.enable"
                  :disabled="!alarmEnabled"
                  color="primary"
                  density="compact"
                  :label="$t('node.control.alarm.fields.enable')"
                />
              </div>
              <v-text-field
                v-model.number="settings.cpu.threshold"
                :disabled="!alarmEnabled || !settings.cpu.enable"
                type="number"
                variant="outlined"
                density="compact"
                hide-details="auto"
                :label="$t('node.control.alarm.fields.thresholdPercent')"
              />
            </div>
          </div>

          <v-divider />

          <div class="alarm-metric-row alarm-metric-row--memory">
            <div class="alarm-metric-row__head">
              <div class="alarm-metric-row__badge alarm-metric-row__badge--memory">
                <v-icon icon="mdi-memory" size="18" />
              </div>
              <div class="alarm-metric-row__copy">
                <strong>{{ $t('node.control.alarm.metrics.memory') }}</strong>
              </div>
            </div>
            <div class="alarm-metric-row__controls">
              <div class="alarm-metric-row__switch">
                <v-switch
                  v-model="settings.memory.enable"
                  :disabled="!alarmEnabled"
                  color="primary"
                  density="compact"
                  :label="$t('node.control.alarm.fields.enable')"
                />
              </div>
              <v-text-field
                v-model.number="settings.memory.threshold"
                :disabled="!alarmEnabled || !settings.memory.enable"
                type="number"
                variant="outlined"
                density="compact"
                hide-details="auto"
                :label="$t('node.control.alarm.fields.thresholdPercent')"
              />
            </div>
          </div>

          <v-divider />

          <div class="alarm-metric-row alarm-metric-row--network">
            <div class="alarm-metric-row__head">
              <div class="alarm-metric-row__badge alarm-metric-row__badge--network">
                <v-icon icon="mdi-lan" size="18" />
              </div>
              <div class="alarm-metric-row__copy">
                <strong>{{ $t('node.control.alarm.metrics.network') }}</strong>
              </div>
            </div>
            <div class="alarm-metric-row__controls alarm-metric-row__controls--network">
              <div class="alarm-metric-row__switch">
                <v-switch
                  v-model="settings.network.enable"
                  data-testid="alarm-network-enable"
                  :disabled="!alarmEnabled"
                  color="primary"
                  density="compact"
                  :label="$t('node.control.alarm.fields.enable')"
                />
              </div>
              <div class="alarm-rate-group">
                <div class="alarm-rate-group__label">{{ $t('node.control.alarm.metrics.sendThreshold') }}</div>
                <div class="alarm-rate-group__control">
                  <v-text-field
                    v-model.number="settings.network.send_threshold"
                    :disabled="!alarmEnabled || !settings.network.enable"
                    type="number"
                    variant="outlined"
                    density="compact"
                    hide-details="auto"
                    :label="$t('node.control.alarm.fields.value')"
                  />
                  <v-select
                    :items="NETWORK_RATE_UNIT_OPTIONS"
                    item-title="title"
                    item-value="value"
                    :disabled="!alarmEnabled || !settings.network.enable"
                    :model-value="settings.network.send_threshold_unit"
                    density="compact"
                    variant="outlined"
                    hide-details="auto"
                    :label="$t('node.control.alarm.fields.unit')"
                    @update:model-value="(value) => update_network_unit('send_threshold', 'send_threshold_unit', value)"
                  />
                </div>
              </div>
              <div class="alarm-rate-group">
                <div class="alarm-rate-group__label">{{ $t('node.control.alarm.metrics.receiveThreshold') }}</div>
                <div class="alarm-rate-group__control">
                  <v-text-field
                    v-model.number="settings.network.receive_threshold"
                    :disabled="!alarmEnabled || !settings.network.enable"
                    type="number"
                    variant="outlined"
                    density="compact"
                    hide-details="auto"
                    :label="$t('node.control.alarm.fields.value')"
                  />
                  <v-select
                    :items="NETWORK_RATE_UNIT_OPTIONS"
                    item-title="title"
                    item-value="value"
                    :disabled="!alarmEnabled || !settings.network.enable"
                    :model-value="settings.network.receive_threshold_unit"
                    density="compact"
                    variant="outlined"
                    hide-details="auto"
                    :label="$t('node.control.alarm.fields.unit')"
                    @update:model-value="(value) => update_network_unit('receive_threshold', 'receive_threshold_unit', value)"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="alarm-card alarm-card--disk">
      <div class="alarm-card__header alarm-card__header--row">
        <div class="alarm-card__title-row">
          <div class="alarm-card__icon alarm-card__icon--disk">
            <v-icon icon="mdi-harddisk" />
          </div>
          <div>
            <div class="alarm-card__title">{{ $t('node.control.alarm.sections.diskRules') }}</div>
          </div>
        </div>
        <v-btn
          :disabled="!alarmEnabled || !hasDiskPartitions"
          color="primary"
          prepend-icon="mdi-plus"
          size="small"
          variant="tonal"
          @click="add_disk_rule"
        >
          {{ $t('node.control.alarm.actions.addRule') }}
        </v-btn>
      </div>
      <div class="alarm-card__body" :class="{ 'alarm-section--dimmed': !alarmEnabled }">
        <node-panel-state
          v-if="!hasDiskPartitions"
          kind="empty"
          compact
          :description="$t('node.control.alarm.empty.noDisks')"
        />
        <template v-else>
          <v-table class="alarm-table">
            <thead>
            <tr>
              <th class="text-left">
                {{ $t('node.control.alarm.fields.diskColumn') }}
              </th>
              <th class="text-left">
                {{ $t('node.control.alarm.fields.threshold') }}
              </th>
              <th class="text-left">
                {{ $t('common.fields.actions') }}
              </th>
            </tr>
            </thead>
            <tbody>
            <tr
              v-for="(item, index) in settings.disk"
              :key="`${index}-${item.device || 'disk-rule'}`"
            >
              <td>
                <v-select
                  v-model="item.device"
                  :disabled="!alarmEnabled"
                  variant="outlined"
                  density="compact"
                  :items="disk_partition"
                  :label="$t('node.control.alarm.fields.diskDevice')"
                />
              </td>
              <td>
                <v-text-field
                  v-model.number="item.threshold"
                  :disabled="!alarmEnabled"
                  type="number"
                  variant="outlined"
                  density="compact"
                  :label="$t('node.control.alarm.fields.thresholdPercent')"
                />
              </td>
              <td class="alarm-table__actions">
                <v-btn
                  :disabled="!alarmEnabled"
                  :title="$t('node.control.alarm.actions.deleteRule')"
                  color="error"
                  icon
                  size="small"
                  variant="text"
                  @click="delete_disk_rule(index)"
                >
                  <v-icon icon="mdi-close" />
                </v-btn>
              </td>
            </tr>
            </tbody>
          </v-table>
        </template>
      </div>
    </section>

    <div class="alarm-setting__footer" data-testid="alarm-sticky-footer">
      <div class="alarm-setting__footer-status">
        <v-chip
          v-if="dirty"
          data-testid="alarm-unsaved-badge"
          color="warning"
          size="small"
          variant="tonal"
          prepend-icon="mdi-circle-medium"
        >
          {{ $t('node.control.alarm.status.unsavedChanges') }}
        </v-chip>
      </div>
      <div class="alarm-setting__footer-actions">
        <v-btn
          data-testid="alarm-reset-btn"
          variant="text"
          size="small"
          :disabled="!dirty || saving"
          @click="reset_alarm_setting"
        >
          {{ $t('node.control.alarm.actions.reset') }}
        </v-btn>
        <v-btn
          data-testid="alarm-footer-save-btn"
          color="primary"
          prepend-icon="mdi-content-save"
          size="small"
          variant="flat"
          :loading="saving"
          :disabled="!dirty && !saving"
          @click="save_alarm_setting()"
        >
          {{ $t('common.actions.save') }}
        </v-btn>
      </div>
    </div>
    </template>
  </section>
</template>

<style scoped>
.alarm-setting {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 0 2px 8px;
}

.alarm-section--dimmed {
  opacity: 0.55;
  transition: opacity 150ms ease;
}

.alarm-setting__skeleton {
  padding: 12px 0;
}

.alarm-setting__footer {
  position: sticky;
  bottom: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
  padding: 10px 14px;
  border-top: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface), 0.96);
  backdrop-filter: blur(6px);
}

.alarm-setting__footer-status {
  display: flex;
  align-items: center;
  min-height: 24px;
}

.alarm-setting__footer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.alarm-card {
  overflow: hidden;
  background: transparent;
}

/* 工具栏只保留状态与保存动作，说明文字与统计交给控件本身表达。 */
.alarm-setting__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 4px 0 18px;
}

.alarm-setting__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.alarm-card {
  position: relative;
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
}

.alarm-card__header {
  padding: 18px 0 0;
}

.alarm-card__header--row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.alarm-card__title-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.alarm-card__icon {
  display: grid;
  flex: 0 0 32px;
  width: 32px;
  height: 32px;
  place-items: center;
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.alarm-card__icon--metrics {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.alarm-metric-row__badge--cpu {
  background: rgba(var(--v-theme-info), 0.12);
  color: rgb(var(--v-theme-info));
}

.alarm-metric-row__badge--memory {
  background: rgba(var(--v-theme-success), 0.12);
  color: rgb(var(--v-theme-success));
}

.alarm-metric-row__badge--network {
  background: rgba(var(--v-theme-cyan), 0.12);
  color: rgb(var(--v-theme-cyan));
}

.alarm-card__icon--disk {
  background: rgba(var(--v-theme-warning), 0.12);
  color: rgb(var(--v-theme-warning));
}

.alarm-card__title {
  color: rgb(var(--v-theme-on-surface));
  font-size: 15px;
  font-weight: 800;
  line-height: 1.35;
}

.alarm-card__body {
  padding: 14px 0 18px;
}

.alarm-card__body--tight {
  padding-top: 10px;
}

.alarm-base-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.alarm-grid {
  display: grid;
  gap: 14px;
  align-items: start;
}

.alarm-grid--basic {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@container (max-width: 560px) {
  .alarm-grid--basic {
    grid-template-columns: minmax(0, 1fr);
  }
}

.alarm-field {
  min-width: 0;
}

.alarm-field--switch {
  display: flex;
  align-items: center;
  min-height: 48px;
}

.alarm-field--switch :deep(.v-switch) {
  margin-inline-start: 0;
}

.alarm-field--switch--wide {
  padding: 10px 12px;
  min-height: 44px;
  border: 1px solid rgba(var(--v-border-color), 0.08);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.08);
}

.alarm-rate-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.alarm-rate-group__label {
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
}

.alarm-rate-group__control {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 116px;
  gap: 10px;
  align-items: start;
}

.alarm-rate-group__control :deep(.v-field__input) {
  min-height: 44px;
}

.alarm-metric-stack {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.08);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.08);
}

.alarm-metric-row {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(0, 1.5fr);
  gap: 18px;
  align-items: center;
  padding: 16px 18px;
}

.alarm-metric-row__head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.alarm-metric-row__badge {
  display: grid;
  flex: 0 0 34px;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 10px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}

.alarm-metric-row__copy {
  min-width: 0;
}

.alarm-metric-row__copy strong {
  display: block;
  color: rgb(var(--v-theme-on-surface));
  font-size: 14px;
  font-weight: 800;
  line-height: 1.35;
}

.alarm-metric-row__copy span {
  display: block;
  margin-top: 4px;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
  line-height: 1.45;
}

.alarm-metric-row__controls {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.alarm-metric-row__controls--network {
  grid-template-columns: minmax(0, 1fr);
}

.alarm-metric-row__switch {
  display: flex;
  align-items: center;
  min-height: 56px;
}

.alarm-metric-row__switch :deep(.v-switch) {
  margin-inline-start: 0;
}

.alarm-metric-stack :deep(.v-divider) {
  opacity: 0.6;
}

.alarm-table {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.08);
  border-radius: 8px;
}

.alarm-table :deep(table) {
  width: 100%;
}

.alarm-table :deep(thead th) {
  height: 48px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  background: rgba(var(--v-theme-surface-variant), 0.18);
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.alarm-table :deep(tbody td) {
  padding-top: 16px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.06);
  vertical-align: top;
}

.alarm-table :deep(tbody tr:last-child td) {
  border-bottom: 0;
}

.alarm-table__actions {
  width: 72px;
  text-align: center;
}

@media screen and (max-width: 1100px) {
  .alarm-metric-row,
  .alarm-metric-row__controls {
    grid-template-columns: minmax(0, 1fr);
  }

  .alarm-rate-group__control {
    grid-template-columns: minmax(0, 1fr);
  }

  .alarm-setting__toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .alarm-card__header--row {
    flex-direction: column;
  }
}

@media screen and (max-width: 640px) {
  .alarm-setting {
    gap: 12px;
    padding: 0;
  }

  .alarm-setting__toolbar,
  .alarm-card__body,
  .alarm-card__header {
    padding-left: 0;
    padding-right: 0;
  }

  .alarm-metric-row {
    gap: 12px;
    padding: 14px;
  }

  .alarm-table :deep(thead th),
  .alarm-table :deep(tbody td) {
    padding-left: 10px;
    padding-right: 10px;
  }
}
</style>
