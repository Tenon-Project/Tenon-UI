<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  formatStorageBytes,
  type StorageDevice,
  type StorageReservation,
} from './types'

const props = withDefaults(defineProps<{
  reservations: StorageReservation[]
  devices: StorageDevice[]
  online?: boolean
  submitting?: boolean
}>(), {
  online: false,
  submitting: false,
})

const emit = defineEmits<{
  (e: 'submit-reservation', payload: {
    mount_point: string
    owner_plugin: string
    reserved_bytes: number
    onSuccess: () => void
  }): void
  (e: 'release-reservation', reservationId: string): void
}>()

const reservationDialog = ref(false)
const reservationMountPoint = ref('')
const reservationOwner = ref('')
const reservationBytes = ref<number>(10)

const availableMountPoints = computed(() => (
  props.devices
    .flatMap((device) => device.partitions || [])
    .filter((part) => part.mount_point)
    .map((part) => part.mount_point)
))

function openReservationDialog(): void {
  reservationMountPoint.value = availableMountPoints.value[0] || ''
  reservationOwner.value = ''
  reservationBytes.value = 10
  reservationDialog.value = true
}

function submitReservation(): void {
  if (props.submitting) return
  emit('submit-reservation', {
    mount_point: reservationMountPoint.value,
    owner_plugin: reservationOwner.value,
    reserved_bytes: Math.floor(reservationBytes.value * 1024 ** 3),
    onSuccess: () => {
      reservationDialog.value = false
    },
  })
}
</script>

<template>
  <div>
    <div class="reservation-toolbar">
      <v-btn
        prepend-icon="mdi-plus"
        variant="tonal"
        :disabled="!online"
        @click="openReservationDialog"
      >
        {{ $t('node.storage.actions.createReservation') }}
      </v-btn>
    </div>

    <v-table density="compact">
      <thead>
        <tr>
          <th>{{ $t('node.storage.columns.mountPoint') }}</th>
          <th>{{ $t('node.storage.columns.owner') }}</th>
          <th>{{ $t('node.storage.columns.reserved') }}</th>
          <th>{{ $t('node.storage.columns.used') }}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in reservations" :key="row.reservation_id">
          <td>{{ row.mount_point }}</td>
          <td>{{ row.owner_plugin }}<span v-if="row.owner_ref"> / {{ row.owner_ref }}</span></td>
          <td>{{ formatStorageBytes(row.reserved_bytes) }}</td>
          <td>{{ formatStorageBytes(row.used_bytes) }}</td>
          <td class="text-right">
            <v-btn size="small" variant="text" @click="emit('release-reservation', row.reservation_id)">
              {{ $t('node.storage.actions.release') }}
            </v-btn>
          </td>
        </tr>
      </tbody>
    </v-table>

    <div v-if="!reservations.length" class="storage-empty">
      {{ $t('node.storage.messages.noReservations') }}
    </div>

    <v-dialog v-model="reservationDialog" max-width="520">
      <v-card>
        <v-card-title>{{ $t('node.storage.dialogs.reservationTitle') }}</v-card-title>
        <v-card-text>
          <v-select
            v-model="reservationMountPoint"
            :items="availableMountPoints"
            :label="$t('node.storage.fields.mountPoint')"
            class="mb-4"
          />
          <v-text-field
            v-model="reservationOwner"
            :label="$t('node.storage.fields.owner')"
            class="mb-4"
          />
          <v-text-field
            v-model.number="reservationBytes"
            :label="$t('node.storage.fields.reservedGb')"
            type="number"
            min="1"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="reservationDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn :loading="submitting" color="primary" @click="submitReservation">
            {{ $t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.reservation-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}

.storage-empty {
  padding: 24px;
  text-align: center;
  color: rgb(var(--v-theme-on-surface-variant));
}
</style>
