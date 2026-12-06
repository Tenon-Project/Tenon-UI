<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import type { PermissionGroupSummary, PermissionTrack } from '@/types/permission'

const props = defineProps<{
  allGroups: PermissionGroupSummary[]
}>()

const { t, te } = useI18n()

const tracks = ref<PermissionTrack[]>([])
const loading = ref(false)
const dialogOpen = ref(false)
const editingId = ref<number | null>(null)
const trackName = ref('')
const trackKey = ref('')
const trackDesc = ref('')
const trackGroupIds = ref<number[]>([])

const moveUserId = ref<number | null>(null)

async function loadTracks(): Promise<void> {
  loading.value = true
  try {
    tracks.value = await permissionApi.listTracks()
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    loading.value = false
  }
}

function openCreate(): void {
  editingId.value = null
  trackName.value = ''
  trackKey.value = ''
  trackDesc.value = ''
  trackGroupIds.value = []
  dialogOpen.value = true
}

function openEdit(track: PermissionTrack): void {
  editingId.value = track.id
  trackName.value = track.name
  trackKey.value = track.key
  trackDesc.value = track.description || ''
  trackGroupIds.value = track.steps.map((s) => s.groupId)
  dialogOpen.value = true
}

async function saveTrack(): Promise<void> {
  try {
    if (editingId.value) {
      await permissionApi.updateTrack(editingId.value, {
        name: trackName.value.trim(),
        description: trackDesc.value.trim(),
        groupIds: trackGroupIds.value,
      })
    } else {
      await permissionApi.createTrack({
        name: trackName.value.trim(),
        key: trackKey.value.trim() || undefined,
        description: trackDesc.value.trim(),
        groupIds: trackGroupIds.value,
      })
    }
    dialogOpen.value = false
    message.showSuccess(null, t('common.feedback.operationSuccess'))
    await loadTracks()
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }
}

async function removeTrack(track: PermissionTrack): Promise<void> {
  try {
    await permissionApi.deleteTrack(track.id)
    message.showSuccess(null, t('common.feedback.operationSuccess'))
    await loadTracks()
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }
}

async function moveUser(track: PermissionTrack, direction: 'promote' | 'demote'): Promise<void> {
  if (!moveUserId.value) {
    message.showWarning(null, t('permissionManagement.validation.userIdRequired'))
    return
  }
  try {
    if (direction === 'promote') {
      await permissionApi.promoteUser(track.id, moveUserId.value)
    } else {
      await permissionApi.demoteUser(track.id, moveUserId.value)
    }
    message.showSuccess(null, t('common.feedback.operationSuccess'))
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }
}

onMounted(() => {
  void loadTracks()
})
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-center justify-space-between ga-2 mb-3">
      <v-btn color="primary" prepend-icon="mdi-plus" @click="openCreate">
        {{ t('permissionManagement.tracks.create') }}
      </v-btn>
      <v-text-field
        v-model.number="moveUserId"
        type="number"
        :label="t('permissionManagement.tracks.targetUserId')"
        density="compact"
        variant="outlined"
        hide-details
        style="max-width: 220px"
      />
    </div>

    <v-progress-linear v-if="loading" indeterminate class="mb-2" />

    <v-row dense>
      <v-col v-for="track in tracks" :key="track.id" cols="12">
        <v-card variant="outlined">
          <v-card-title class="d-flex align-center justify-space-between">
            <div>
              <span>{{ track.nameKey && te(track.nameKey) ? t(track.nameKey) : track.name }}</span>
              <v-chip size="x-small" class="ml-2" variant="tonal">{{ track.key }}</v-chip>
            </div>
            <div class="d-flex ga-1">
              <v-btn size="small" variant="tonal" color="success" prepend-icon="mdi-arrow-up-bold" @click="moveUser(track, 'promote')">
                {{ t('permissionManagement.tracks.promote') }}
              </v-btn>
              <v-btn size="small" variant="tonal" color="warning" prepend-icon="mdi-arrow-down-bold" @click="moveUser(track, 'demote')">
                {{ t('permissionManagement.tracks.demote') }}
              </v-btn>
              <v-btn size="small" icon="mdi-pencil-outline" variant="text" @click="openEdit(track)" />
              <v-btn v-if="!track.builtin" size="small" icon="mdi-delete-outline" variant="text" color="error" @click="removeTrack(track)" />
            </div>
          </v-card-title>
          <v-card-text>
            <div v-if="track.description" class="text-caption text-medium-emphasis mb-2">{{ track.description }}</div>
            <div class="d-flex flex-wrap align-center ga-2">
              <template v-for="(step, idx) in track.steps" :key="step.groupId">
                <v-chip :color="step.badgeColor || 'primary'" variant="tonal" size="small">
                  {{ step.groupName }} (w:{{ step.weight }})
                </v-chip>
                <v-icon v-if="idx < track.steps.length - 1" size="small">mdi-arrow-right</v-icon>
              </template>
            </div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="dialogOpen" max-width="560">
      <v-card>
        <v-card-title>{{ editingId ? t('permissionManagement.tracks.edit') : t('permissionManagement.tracks.create') }}</v-card-title>
        <v-card-text>
          <v-text-field v-model="trackName" :label="t('permissionManagement.fields.name')" density="compact" variant="outlined" class="mb-2" />
          <v-text-field v-if="!editingId" v-model="trackKey" :label="t('permissionManagement.fields.groupKey')" density="compact" variant="outlined" class="mb-2" />
          <v-text-field v-model="trackDesc" :label="t('permissionManagement.fields.description')" density="compact" variant="outlined" class="mb-2" />
          <v-autocomplete
            v-model="trackGroupIds"
            :items="props.allGroups"
            item-title="name"
            item-value="id"
            :label="t('permissionManagement.tracks.steps')"
            multiple
            chips
            closable-chips
            density="compact"
            variant="outlined"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialogOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" @click="saveTrack">{{ t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
