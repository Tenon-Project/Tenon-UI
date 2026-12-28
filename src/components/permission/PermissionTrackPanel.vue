<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { getApiErrorMessage, showRequestError } from '@/scripts/utils/apiError'
import { isNodeExpired } from '@/shared/auth/permissionEditor'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppErrorState from '@/components/common/AppErrorState.vue'
import UserSelector from '@/components/users/UserSelector.vue'
import type { PermissionGroupSummary, PermissionTrack } from '@/types/permission'

const props = withDefaults(defineProps<{
  allGroups: PermissionGroupSummary[]
  canManageTracks?: boolean
  canMoveUsers?: boolean
}>(), {
  canManageTracks: true,
  canMoveUsers: true,
})

const { t, te } = useI18n()

const tracks = ref<PermissionTrack[]>([])
const loading = ref(false)
const loadError = ref('')

const dialogOpen = ref(false)
const saving = ref(false)
const editingId = ref<number | null>(null)
const trackName = ref('')
const trackNameError = ref('')
const trackKey = ref('')
const trackDesc = ref('')
const trackGroupIds = ref<number[]>([])

const deleteDialogOpen = ref(false)
const deletingTrack = ref<PermissionTrack | null>(null)
const deleting = ref(false)

const selectedUserId = ref<number | null>(null)
const selectedUserGroupIds = ref<Set<number>>(new Set())
const userGroupsLoading = ref(false)
const movingKey = ref('')
let userGroupSeq = 0

const groupById = computed(() => new Map(props.allGroups.map((g) => [g.id, g])))

function resolveGroupName(group: Pick<PermissionGroupSummary, 'name' | 'nameKey'>): string {
  if (group.nameKey && te(group.nameKey)) return t(group.nameKey)
  return group.name
}

function resolveTrackName(track: PermissionTrack): string {
  if (track.nameKey && te(track.nameKey)) return t(track.nameKey)
  return track.name
}

function currentStepIndex(track: PermissionTrack): number {
  if (!selectedUserId.value) return -1
  let highest = -1
  for (let i = 0; i < track.steps.length; i += 1) {
    if (selectedUserGroupIds.value.has(track.steps[i].groupId)) {
      highest = i
    }
  }
  return highest
}

async function loadSelectedUserGroups(uid: number | null): Promise<void> {
  const seq = ++userGroupSeq
  selectedUserGroupIds.value = new Set()
  if (!uid) {
    userGroupsLoading.value = false
    return
  }
  userGroupsLoading.value = true
  try {
    const detail = await permissionApi.getUserPermissions(uid)
    if (seq !== userGroupSeq) return
    const eligibleIds = (detail.groups || [])
      .filter((g) => !g.disable && Object.keys(g.contexts || {}).length === 0 && !isNodeExpired(g.expiresAt))
      .map((g) => g.groupId)
    selectedUserGroupIds.value = new Set(eligibleIds)
  } catch {
    if (seq === userGroupSeq) {
      selectedUserGroupIds.value = new Set()
    }
  } finally {
    if (seq === userGroupSeq) {
      userGroupsLoading.value = false
    }
  }
}

async function loadTracks(): Promise<void> {
  loading.value = true
  loadError.value = ''
  try {
    tracks.value = await permissionApi.listTracks()
  } catch (err) {
    loadError.value = getApiErrorMessage(err, t('common.feedback.operationFailed'))
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    loading.value = false
  }
}

function openCreate(): void {
  editingId.value = null
  trackName.value = ''
  trackNameError.value = ''
  trackKey.value = ''
  trackDesc.value = ''
  trackGroupIds.value = []
  dialogOpen.value = true
}

function openEdit(track: PermissionTrack): void {
  editingId.value = track.id
  trackName.value = track.name
  trackNameError.value = ''
  trackKey.value = track.key
  trackDesc.value = track.description || ''
  trackGroupIds.value = track.steps.map((s) => s.groupId)
  dialogOpen.value = true
}

function moveStep(index: number, delta: -1 | 1): void {
  const target = index + delta
  if (target < 0 || target >= trackGroupIds.value.length) return
  const copy = [...trackGroupIds.value]
  const tmp = copy[index]
  copy[index] = copy[target]
  copy[target] = tmp
  trackGroupIds.value = copy
}

function removeStep(index: number): void {
  trackGroupIds.value = trackGroupIds.value.filter((_, idx) => idx !== index)
}

async function saveTrack(): Promise<void> {
  if (saving.value) return
  if (!trackName.value.trim()) {
    trackNameError.value = t('permissionManagement.tracks.nameRequired')
    return
  }
  saving.value = true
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
  } finally {
    saving.value = false
  }
}

function askDeleteTrack(track: PermissionTrack): void {
  deletingTrack.value = track
  deleteDialogOpen.value = true
}

async function confirmDeleteTrack(): Promise<void> {
  if (!deletingTrack.value || deleting.value) return
  deleting.value = true
  try {
    await permissionApi.deleteTrack(deletingTrack.value.id)
    message.showSuccess(null, t('common.feedback.operationSuccess'))
    deleteDialogOpen.value = false
    deletingTrack.value = null
    await loadTracks()
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    deleting.value = false
  }
}

async function moveUser(track: PermissionTrack, direction: 'promote' | 'demote'): Promise<void> {
  if (!selectedUserId.value) {
    message.showWarning(null, t('permissionManagement.tracks.selectUser'))
    return
  }
  if (userGroupsLoading.value) return
  const key = `${track.id}:${direction}`
  if (movingKey.value) return
  movingKey.value = key
  try {
    if (direction === 'promote') {
      await permissionApi.promoteUser(track.id, selectedUserId.value)
    } else {
      await permissionApi.demoteUser(track.id, selectedUserId.value)
    }
    message.showSuccess(null, t('common.feedback.operationSuccess'))
    await loadSelectedUserGroups(selectedUserId.value)
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    movingKey.value = ''
  }
}

watch(selectedUserId, (uid) => {
  void loadSelectedUserGroups(uid)
})

onMounted(() => {
  void loadTracks()
})

onBeforeUnmount(() => {
  userGroupSeq += 1
})
</script>

<template>
  <div class="track-panel">
    <div v-if="canMoveUsers || canManageTracks" class="track-panel__bar">
      <div v-if="canMoveUsers" class="track-panel__user-picker">
        <UserSelector
          v-model="selectedUserId"
          :label="t('permissionManagement.tracks.selectUser')"
          density="compact"
          hide-details
        />
        <span class="text-caption text-medium-emphasis">
          {{ t('permissionManagement.tracks.selectUserHint') }}
        </span>
      </div>

      <v-btn
        v-if="canManageTracks"
        color="primary"
        variant="flat"
        prepend-icon="mdi-plus"
        @click="openCreate"
      >
        {{ t('permissionManagement.tracks.create') }}
      </v-btn>
    </div>

    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" />

    <AppErrorState
      v-if="loadError && tracks.length === 0"
      :description="loadError"
      :retrying="loading"
      @retry="loadTracks"
    />

    <AppEmptyState
      v-else-if="!loading && tracks.length === 0"
      icon="mdi-stairs-up"
      :title="t('permissionManagement.tracks.emptyTitle')"
      :description="t('permissionManagement.tracks.emptyDesc')"
      :action-text="canManageTracks ? t('permissionManagement.tracks.create') : ''"
      :action-icon="canManageTracks ? 'mdi-plus' : ''"
      @action="canManageTracks && openCreate()"
    />

    <div v-else class="track-list">
      <section v-for="track in tracks" :key="track.id" class="track-item">
        <div class="track-item__header">
          <div class="min-w-0">
            <div class="d-flex align-center flex-wrap ga-2">
              <h3 class="text-subtitle-1 font-weight-bold ma-0">{{ resolveTrackName(track) }}</h3>
              <code class="text-caption text-medium-emphasis">{{ track.key }}</code>
              <v-chip v-if="track.builtin" size="x-small" variant="tonal">
                {{ t('permissionManagement.builtin') }}
              </v-chip>
            </div>
            <p v-if="track.description" class="text-caption text-medium-emphasis ma-0 mt-1">
              {{ track.description }}
            </p>
          </div>

          <div v-if="canMoveUsers || canManageTracks" class="d-flex flex-wrap align-center ga-1">
            <v-btn
              v-if="canMoveUsers"
              size="small"
              variant="tonal"
              color="success"
              prepend-icon="mdi-arrow-up-bold"
              :loading="movingKey === `${track.id}:promote`"
              :disabled="!selectedUserId || userGroupsLoading || track.steps.length === 0 || currentStepIndex(track) >= track.steps.length - 1"
              @click="moveUser(track, 'promote')"
            >
              {{ t('permissionManagement.tracks.promote') }}
            </v-btn>
            <v-btn
              v-if="canMoveUsers"
              size="small"
              variant="tonal"
              color="warning"
              prepend-icon="mdi-arrow-down-bold"
              :loading="movingKey === `${track.id}:demote`"
              :disabled="!selectedUserId || userGroupsLoading || currentStepIndex(track) <= 0"
              @click="moveUser(track, 'demote')"
            >
              {{ t('permissionManagement.tracks.demote') }}
            </v-btn>
            <v-btn
              v-if="canManageTracks"
              size="small"
              icon="mdi-pencil-outline"
              variant="text"
              :aria-label="`${t('common.actions.edit')} ${resolveTrackName(track)}`"
              @click="openEdit(track)"
            />
            <v-btn
              v-if="canManageTracks && !track.builtin"
              size="small"
              icon="mdi-delete-outline"
              variant="text"
              color="error"
              :aria-label="`${t('common.actions.delete')} ${resolveTrackName(track)}`"
              @click="askDeleteTrack(track)"
            />
          </div>
        </div>

        <div class="track-item__steps">
          <template v-for="(step, idx) in track.steps" :key="step.groupId">
            <v-chip
              :color="currentStepIndex(track) === idx ? 'primary' : (step.badgeColor || 'primary')"
              :variant="currentStepIndex(track) === idx ? 'flat' : 'tonal'"
              size="small"
              :prepend-icon="currentStepIndex(track) === idx ? 'mdi-account-check' : undefined"
            >
              {{ step.groupNameKey && te(step.groupNameKey) ? t(step.groupNameKey) : step.groupName }}
              <span class="ml-1 text-caption opacity-75">(w:{{ step.weight }})</span>
            </v-chip>
            <v-icon v-if="idx < track.steps.length - 1" size="16" class="text-medium-emphasis">mdi-arrow-right</v-icon>
          </template>
          <span v-if="selectedUserId && currentStepIndex(track) === -1" class="text-caption text-medium-emphasis ml-2">
            · {{ t('permissionManagement.tracks.notOnTrack') }}
          </span>
        </div>
      </section>
    </div>

    <!-- Create / Edit Track Dialog -->
    <v-dialog v-model="dialogOpen" max-width="580" persistent>
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between">
          <span>{{ editingId ? t('permissionManagement.tracks.edit') : t('permissionManagement.tracks.create') }}</span>
          <v-btn
            icon="mdi-close"
            variant="text"
            size="small"
            :aria-label="t('common.actions.close')"
            :disabled="saving"
            @click="dialogOpen = false"
          />
        </v-card-title>
        <v-divider />
        <v-card-text class="d-flex flex-column ga-3">
          <v-form id="track-editor-form" novalidate @submit.prevent="saveTrack">
            <v-text-field
              v-model="trackName"
              required
              :label="t('permissionManagement.fields.name')"
              :error-messages="trackNameError ? [trackNameError] : []"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              class="mb-3"
              @update:model-value="trackNameError = ''"
            />
            <v-text-field
              v-if="!editingId"
              v-model="trackKey"
              :label="t('permissionManagement.fields.groupKey')"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              class="mb-3"
            />
            <v-text-field
              v-model="trackDesc"
              :label="t('permissionManagement.fields.description')"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              class="mb-3"
            />
            <v-autocomplete
              v-model="trackGroupIds"
              :items="props.allGroups"
              :item-title="resolveGroupName"
              item-value="id"
              :label="t('permissionManagement.tracks.steps')"
              :hint="t('permissionManagement.tracks.stepsOrderHint')"
              persistent-hint
              multiple
              chips
              closable-chips
              density="comfortable"
              variant="outlined"
              hide-details="auto"
            />

            <div v-if="trackGroupIds.length > 0" class="track-step-order mt-3">
              <div
                v-for="(gid, idx) in trackGroupIds"
                :key="gid"
                class="track-step-order__row"
              >
                <div class="d-flex align-center ga-2 min-w-0">
                  <v-chip size="x-small" color="primary" variant="tonal">{{ idx + 1 }}</v-chip>
                  <span class="text-body-2 font-weight-medium text-truncate">
                    {{ groupById.get(gid) ? resolveGroupName(groupById.get(gid)!) : `#${gid}` }}
                  </span>
                </div>
                <div class="d-flex align-center ga-1">
                  <v-btn
                    type="button"
                    icon="mdi-arrow-up"
                    size="x-small"
                    variant="text"
                    :disabled="idx === 0"
                    :aria-label="t('permissionManagement.extraActions.moveUp')"
                    @click="moveStep(idx, -1)"
                  />
                  <v-btn
                    type="button"
                    icon="mdi-arrow-down"
                    size="x-small"
                    variant="text"
                    :disabled="idx === trackGroupIds.length - 1"
                    :aria-label="t('permissionManagement.extraActions.moveDown')"
                    @click="moveStep(idx, 1)"
                  />
                  <v-btn
                    type="button"
                    icon="mdi-close"
                    size="x-small"
                    variant="text"
                    color="error"
                    :aria-label="t('common.actions.delete')"
                    @click="removeStep(idx)"
                  />
                </div>
              </div>
            </div>
          </v-form>
        </v-card-text>
        <v-divider />
        <v-card-actions>
          <v-spacer />
          <v-btn type="button" variant="text" :disabled="saving" @click="dialogOpen = false">
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn type="submit" form="track-editor-form" color="primary" variant="flat" :loading="saving">
            {{ t('common.actions.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Delete Confirmation Dialog -->
    <v-dialog v-model="deleteDialogOpen" max-width="440" persistent>
      <v-card>
        <v-card-title class="d-flex align-center ga-2">
          <v-icon icon="mdi-delete-alert-outline" color="error" size="20" />
          <span>{{ t('permissionManagement.tracks.deleteConfirmTitle') }}</span>
        </v-card-title>
        <v-divider />
        <v-card-text>
          <p v-if="deletingTrack" class="text-body-2 ma-0">
            {{ t('permissionManagement.tracks.deleteConfirmBody', { name: resolveTrackName(deletingTrack) }) }}
          </p>
        </v-card-text>
        <v-divider />
        <v-card-actions>
          <v-spacer />
          <v-btn type="button" variant="text" :disabled="deleting" autofocus @click="deleteDialogOpen = false">
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn type="button" color="error" variant="flat" :loading="deleting" @click="confirmDeleteTrack">
            {{ t('common.actions.delete') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.track-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 8px;
}

.track-panel__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.track-panel__user-picker {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 280px;
  max-width: 440px;
}

.track-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.track-item {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  border-radius: var(--sm-radius, 8px);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
  background: rgb(var(--v-theme-surface));
}

.track-item__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.track-item__steps {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.track-step-order {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.track-step-order__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-surface-variant), 0.42);
}
</style>
