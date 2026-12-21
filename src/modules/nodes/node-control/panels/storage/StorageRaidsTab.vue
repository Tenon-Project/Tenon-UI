<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  RAID_KIND_LABELS,
  canDestroyRaid,
  raidConfirmationCode,
  type StorageRaidRow,
} from './types'

const props = withDefaults(defineProps<{
  raids: StorageRaidRow[]
  submitting?: boolean
}>(), {
  submitting: false,
})

const emit = defineEmits<{
  (e: 'destroy-raid', payload: {
    target: { name: string; uniqueId: string; kind: string; members: string[] }
    confirmation: string
    code: string
    onSuccess: () => void
  }): void
}>()

const { t } = useI18n()

const raidDestroyDialog = ref(false)
const raidDestroyTarget = ref<{ name: string; uniqueId: string; kind: string; members: string[] } | null>(null)
const raidDestroyCode = ref('')
const raidDestroyOtp = ref('')
const raidDestroyError = ref('')

function openRaidDestroy(raid: StorageRaidRow): void {
  raidDestroyTarget.value = {
    name: raid.name,
    uniqueId: raid.uniqueId,
    kind: raid.kind,
    members: raid.members,
  }
  raidDestroyCode.value = ''
  raidDestroyOtp.value = ''
  raidDestroyError.value = ''
  raidDestroyDialog.value = true
}

function submitRaidDestroy(): void {
  const target = raidDestroyTarget.value
  if (!target || props.submitting) return
  const expected = raidConfirmationCode(target.name)
  if (raidDestroyCode.value.trim().toUpperCase() !== expected) {
    raidDestroyError.value = t('node.storage.raids.confirmationMismatch')
    return
  }
  raidDestroyError.value = ''
  emit('destroy-raid', {
    target,
    confirmation: expected,
    code: raidDestroyOtp.value,
    onSuccess: () => {
      raidDestroyDialog.value = false
    },
  })
}
</script>

<template>
  <div>
    <v-alert
      v-if="!raids.length"
      type="info"
      variant="tonal"
      density="compact"
      class="mb-4"
    >
      {{ $t('node.storage.raids.empty') }}
    </v-alert>
    <v-table v-else density="compact">
      <thead>
        <tr>
          <th>{{ $t('node.storage.columns.raidName') }}</th>
          <th>{{ $t('node.storage.columns.raidKind') }}</th>
          <th>{{ $t('node.storage.columns.raidState') }}</th>
          <th>{{ $t('node.storage.columns.raidMembers') }}</th>
          <th class="text-right">{{ $t('node.storage.columns.actions') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="raid in raids" :key="raid.key">
          <td class="storage-config__value">{{ raid.name }}</td>
          <td>{{ raid.kindLabel }}</td>
          <td>
            <v-chip size="small" variant="tonal">{{ raid.state || '—' }}</v-chip>
          </td>
          <td class="storage-config__value">{{ raid.membersLabel }}</td>
          <td class="text-right">
            <v-btn
              size="small"
              color="error"
              variant="text"
              :disabled="!canDestroyRaid(raid)"
              @click="openRaidDestroy(raid)"
            >
              {{ $t('node.storage.operations.destroyRaid') }}
            </v-btn>
          </td>
        </tr>
      </tbody>
    </v-table>

    <v-dialog v-model="raidDestroyDialog" max-width="640">
      <v-card v-if="raidDestroyTarget">
        <v-card-title>{{ $t('node.storage.raids.destroyTitle') }}</v-card-title>
        <v-card-text>
          <v-alert type="error" variant="tonal" density="compact" class="mb-4">
            {{ $t('node.storage.raids.destroyWarning') }}
          </v-alert>
          <div class="storage-config__row">
            <span class="storage-config__label">{{ $t('node.storage.columns.raidName') }}</span>
            <span class="storage-config__value">{{ raidDestroyTarget.name }}</span>
          </div>
          <div class="storage-config__row">
            <span class="storage-config__label">{{ $t('node.storage.columns.raidKind') }}</span>
            <span class="storage-config__value">{{ RAID_KIND_LABELS[raidDestroyTarget.kind] || raidDestroyTarget.kind }}</span>
          </div>
          <div class="storage-config__row">
            <span class="storage-config__label">{{ $t('node.storage.columns.raidMembers') }}</span>
            <span class="storage-config__value">
              {{ raidDestroyTarget.members.join(', ') || '—' }}
            </span>
          </div>
          <v-text-field
            v-model="raidDestroyCode"
            class="mt-4"
            density="compact"
            variant="outlined"
            :label="$t('node.storage.raids.confirmationLabel')"
            :hint="$t('node.storage.raids.confirmationHint', { code: raidConfirmationCode(raidDestroyTarget.name) })"
            persistent-hint
          />
          <v-text-field
            v-model="raidDestroyOtp"
            class="mt-2"
            density="compact"
            variant="outlined"
            :label="$t('node.storage.fields.stepUpCode')"
            :hint="$t('node.storage.fields.stepUpCodeHint')"
            persistent-hint
          />
          <v-alert v-if="raidDestroyError" type="error" variant="tonal" density="compact" class="mt-2">
            {{ raidDestroyError }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="raidDestroyDialog = false">{{ $t('common.actions.cancel') }}</v-btn>
          <v-btn
            color="error"
            :loading="submitting"
            @click="submitRaidDestroy"
          >
            {{ $t('node.storage.operations.destroyRaid') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.storage-config__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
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
