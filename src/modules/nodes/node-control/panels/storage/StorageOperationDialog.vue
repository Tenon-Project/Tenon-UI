<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  DESTRUCTIVE_OPERATIONS,
  REVERSIBLE_OPERATIONS,
  type SelectableStorageDevice,
  type StorageOperationSubmitPayload,
} from './types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  initialKind?: string
  initialFingerprint?: string
  initialMountPoint?: string
  platform?: string
  selectableDevices: SelectableStorageDevice[]
  submitting?: boolean
}>(), {
  initialKind: 'mount_device',
  initialFingerprint: '',
  initialMountPoint: '',
  platform: 'linux',
  submitting: false,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
  (e: 'submit', payload: StorageOperationSubmitPayload): void
}>()

const LINUX_FILESYSTEMS = ['ext4', 'xfs', 'btrfs', 'f2fs']
const WINDOWS_FILESYSTEMS = ['NTFS', 'ReFS']

const operationKind = ref('mount_device')
const operationFingerprint = ref('')
const operationMountPoint = ref('')
const operationReadOnly = ref(false)
const operationConfirmation = ref('')
const formatFilesystem = ref('ext4')
const formatLabel = ref('data')
const operationSizeGb = ref(10)
const operationPartitionNumber = ref(1)
const stepUpCode = ref('')

const dialogOpen = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const filesystemChoices = computed<string[]>(() => (
  props.platform === 'windows' ? WINDOWS_FILESYSTEMS : LINUX_FILESYSTEMS
))

const allOperations = computed(() => [...REVERSIBLE_OPERATIONS, ...DESTRUCTIVE_OPERATIONS])
const requiresFingerprint = computed(() => !['unmount_device'].includes(operationKind.value))
const isDestructive = computed(() => DESTRUCTIVE_OPERATIONS.some((item) => item.value === operationKind.value))
const showMountPoint = computed(() => ['mount_device', 'unmount_device', 'create_raid', 'mount_network'].includes(operationKind.value))
const confirmationHint = computed(() => (
  operationFingerprint.value ? operationFingerprint.value.slice(-6) : ''
))

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    operationKind.value = props.initialKind || 'mount_device'
    operationFingerprint.value = props.initialFingerprint || ''
    operationMountPoint.value = props.initialMountPoint || ''
    operationReadOnly.value = false
    operationConfirmation.value = ''
    stepUpCode.value = ''
    formatLabel.value = 'data'
    operationSizeGb.value = 10
    operationPartitionNumber.value = 1
    if (!filesystemChoices.value.includes(formatFilesystem.value)) {
      formatFilesystem.value = filesystemChoices.value[0] ?? ''
    }
  },
)

watch(filesystemChoices, (choices) => {
  if (!choices.includes(formatFilesystem.value)) {
    formatFilesystem.value = choices[0] ?? ''
  }
})

function submitOperation(): void {
  if (props.submitting) return
  const payload: Record<string, unknown> = {}
  if (['mount_device', 'format_device', 'create_partition', 'delete_partition'].includes(operationKind.value)) {
    payload.device_fingerprint = operationFingerprint.value
  }
  if (operationKind.value === 'format_device') {
    payload.filesystem = formatFilesystem.value
    payload.label = formatLabel.value.trim() || 'data'
  }
  if (operationKind.value === 'mount_device') {
    payload.mount_point = operationMountPoint.value
    payload.read_only = operationReadOnly.value
  }
  if (operationKind.value === 'unmount_device') {
    payload.mount_point = operationMountPoint.value
  }
  if (operationKind.value === 'create_partition') {
    payload.size_bytes = Math.floor(operationSizeGb.value * 1024 ** 3)
    payload.label = formatLabel.value.trim()
    payload.partition_table = 'gpt'
  }
  if (operationKind.value === 'delete_partition') {
    payload.partition_number = Math.max(1, Math.floor(operationPartitionNumber.value))
  }
  emit('submit', {
    operation: operationKind.value,
    target_fingerprint: operationFingerprint.value,
    payload,
    confirmation: isDestructive.value ? operationConfirmation.value : undefined,
    code: isDestructive.value ? stepUpCode.value : undefined,
  })
}
</script>

<template>
  <v-dialog v-model="dialogOpen" max-width="560">
    <v-card>
      <v-card-title>{{ $t('node.storage.dialogs.operationTitle') }}</v-card-title>
      <v-card-text>
        <v-alert v-if="isDestructive" type="error" variant="tonal" class="mb-4">
          {{ $t('node.storage.dialogs.destructiveWarning') }}
        </v-alert>
        <v-select
          v-model="operationKind"
          :items="allOperations"
          item-title="labelKey"
          item-value="value"
          :label="$t('node.storage.fields.operation')"
          class="mb-4"
        >
          <template #selection="{ item }">
            <span>{{ $t(item.raw.labelKey) }}</span>
          </template>
          <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :title="$t(item.raw.labelKey)" />
          </template>
        </v-select>
        <v-select
          v-if="requiresFingerprint"
          v-model="operationFingerprint"
          :items="selectableDevices"
          item-title="label"
          item-value="fingerprint"
          :label="$t('node.storage.fields.targetDevice')"
          :hint="$t('node.storage.fields.targetDeviceHint')"
          persistent-hint
          class="mb-4"
        />
        <v-text-field
          v-if="showMountPoint"
          v-model="operationMountPoint"
          data-testid="storage-op-mount-point"
          :label="$t('node.storage.fields.mountPoint')"
          :placeholder="$t('node.storage.fields.mountPointPlaceholder')"
          class="mb-4"
        />
        <v-switch
          v-if="operationKind === 'mount_device'"
          v-model="operationReadOnly"
          data-testid="storage-op-read-only"
          color="primary"
          density="compact"
          hide-details
          :label="$t('node.storage.fields.readOnly')"
          class="mb-4"
        />
        <v-select
          v-if="operationKind === 'format_device'"
          v-model="formatFilesystem"
          :items="filesystemChoices"
          :label="$t('node.storage.fields.filesystem')"
          class="mb-4"
        />
        <v-text-field
          v-if="operationKind === 'format_device' || operationKind === 'create_partition'"
          v-model="formatLabel"
          :label="$t('node.storage.fields.label')"
          :placeholder="$t('node.storage.fields.labelPlaceholder')"
          class="mb-4"
        />
        <v-text-field
          v-if="operationKind === 'create_partition'"
          v-model.number="operationSizeGb"
          :label="$t('node.storage.fields.sizeGb')"
          type="number"
          min="1"
          class="mb-4"
        />
        <v-text-field
          v-if="operationKind === 'delete_partition'"
          v-model.number="operationPartitionNumber"
          :label="$t('node.storage.fields.partitionNumber')"
          type="number"
          min="1"
          class="mb-4"
        />
        <v-text-field
          v-if="isDestructive"
          v-model="operationConfirmation"
          :hint="$t('node.storage.fields.confirmationHint', { code: confirmationHint })"
          :label="$t('node.storage.fields.confirmation')"
          persistent-hint
          class="mb-4"
        />
        <v-text-field
          v-if="isDestructive"
          v-model="stepUpCode"
          :label="$t('node.storage.fields.stepUpCode')"
          :hint="$t('node.storage.fields.stepUpCodeHint')"
          persistent-hint
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="dialogOpen = false">{{ $t('common.actions.cancel') }}</v-btn>
        <v-btn :loading="submitting" :color="isDestructive ? 'error' : 'primary'" @click="submitOperation">
          {{ $t('common.actions.confirm') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
