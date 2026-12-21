<script setup lang="ts">
import { ref } from 'vue'
import type { StorageConfigView } from './types'

const props = withDefaults(defineProps<{
  storageConfig: StorageConfigView | null
  online?: boolean
  submitting?: boolean
}>(), {
  online: false,
  submitting: false,
})

const emit = defineEmits<{
  (e: 'submit-data-root', payload: { data_root: string; migrate_existing: boolean; onSuccess: () => void }): void
}>()

const dataRootDialog = ref(false)
const dataRootInput = ref('')
const dataRootMigrate = ref(false)

function openDataRootDialog(): void {
  dataRootInput.value = props.storageConfig?.applied_root || props.storageConfig?.data_root || ''
  dataRootMigrate.value = false
  dataRootDialog.value = true
}

function submitDataRoot(): void {
  if (props.submitting) return
  emit('submit-data-root', {
    data_root: dataRootInput.value.trim(),
    migrate_existing: dataRootMigrate.value,
    onSuccess: () => {
      dataRootDialog.value = false
    },
  })
}
</script>

<template>
  <div class="storage-config">
    <div>
      <div class="storage-config__label">{{ $t('node.storage.config.appliedRoot') }}</div>
      <div class="storage-config__value">{{ storageConfig?.applied_root || storageConfig?.data_root || '-' }}</div>
    </div>
    <div>
      <div class="storage-config__label">{{ $t('node.storage.config.desiredRoot') }}</div>
      <div class="storage-config__value">{{ storageConfig?.data_root || '-' }}</div>
    </div>
    <div>
      <div class="storage-config__label">{{ $t('node.storage.config.migrationState') }}</div>
      <v-chip size="small" variant="tonal">{{ storageConfig?.migration_state || 'idle' }}</v-chip>
    </div>
    <v-alert
      v-if="storageConfig?.latest_change?.error_message"
      type="error"
      variant="tonal"
    >
      {{ storageConfig.latest_change.error_message }}
    </v-alert>
    <v-btn
      prepend-icon="mdi-folder-cog-outline"
      variant="tonal"
      :disabled="!online"
      @click="openDataRootDialog"
    >
      {{ $t('node.storage.actions.changeRoot') }}
    </v-btn>

    <v-dialog v-model="dataRootDialog" max-width="560">
      <v-card>
        <v-card-title>{{ $t('node.storage.dialogs.dataRootTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="dataRootInput"
            :label="$t('node.storage.fields.dataRoot')"
            :placeholder="$t('node.storage.fields.dataRootPlaceholder')"
            class="mb-4"
          />
          <v-checkbox
            v-model="dataRootMigrate"
            :label="$t('node.storage.fields.migrateExisting')"
            hide-details
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dataRootDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn :loading="submitting" color="primary" @click="submitDataRoot">
            {{ $t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.storage-config {
  display: grid;
  gap: 16px;
  max-width: 720px;
}

.storage-config__label {
  font-size: 0.75rem;
  color: rgb(var(--v-theme-on-surface-variant));
}

.storage-config__value {
  font-family: monospace;
  word-break: break-all;
}
</style>
