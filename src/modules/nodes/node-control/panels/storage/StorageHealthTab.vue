<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  storageHealthColor,
  type StorageDevice,
  type StorageHealthSample,
} from './types'

const props = defineProps<{
  devices: StorageDevice[]
  healthByFingerprint: Record<string, StorageHealthSample>
}>()

const { t } = useI18n()

function healthColor(fingerprint: string): string {
  return storageHealthColor(props.healthByFingerprint[fingerprint]?.status)
}

function healthLabel(fingerprint: string): string {
  const status = props.healthByFingerprint[fingerprint]?.status
  if (!status || status === 'unknown') return t('node.storage.health.unknown')
  return t(`node.storage.health.${status}`)
}

function deviceUsage(fingerprint: string): number | null {
  const sample = props.healthByFingerprint[fingerprint]
  const value = sample?.wear_level_percent
  return typeof value === 'number' ? value : null
}
</script>

<template>
  <div>
    <v-table density="compact">
      <thead>
        <tr>
          <th>{{ $t('node.storage.columns.model') }}</th>
          <th>{{ $t('node.storage.columns.status') }}</th>
          <th>{{ $t('node.storage.columns.temperature') }}</th>
          <th>{{ $t('node.storage.columns.wear') }}</th>
          <th>{{ $t('node.storage.columns.powerOnHours') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="device in devices" :key="device.device_path || device.fingerprint">
          <td>{{ device.model || device.device_path }}</td>
          <td>
            <v-chip :color="healthColor(device.fingerprint)" size="small" variant="tonal">
              {{ healthLabel(device.fingerprint) }}
            </v-chip>
          </td>
          <td>{{ healthByFingerprint[device.fingerprint]?.temperature_c ?? '-' }}</td>
          <td>
            {{ deviceUsage(device.fingerprint) === null
              ? $t('node.storage.health.wearUnknown')
              : `${deviceUsage(device.fingerprint)}%` }}
          </td>
          <td>{{ healthByFingerprint[device.fingerprint]?.power_on_hours ?? '-' }}</td>
        </tr>
      </tbody>
    </v-table>
    <div v-if="!devices.length" class="storage-empty">
      {{ $t('node.storage.messages.empty') }}
    </div>
  </div>
</template>

<style scoped>
.storage-empty {
  padding: 24px;
  text-align: center;
  color: rgb(var(--v-theme-on-surface-variant));
}
</style>
