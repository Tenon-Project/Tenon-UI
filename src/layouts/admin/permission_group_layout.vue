<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import permissionApi from '@/shared/api/permission'
import message from '@/scripts/utils/message'
import { showRequestError } from '@/scripts/utils/apiError'
import { usePermissionEditorMode } from '@/composables/usePermissionEditorMode'
import PermissionGroupEditorDialog from '@/components/permission/PermissionGroupEditorDialog.vue'
import PermissionTrackPanel from '@/components/permission/PermissionTrackPanel.vue'
import PermissionInspectorPanel from '@/components/permission/PermissionInspectorPanel.vue'
import type { PermissionCatalogItem, PermissionGroupSummary, PermissionPreset } from '@/types/permission'

const { t, te } = useI18n()
const { mode: editorMode, setMode: setEditorMode } = usePermissionEditorMode()
const isSimpleMode = computed(() => editorMode.value === 'simple')

const activeMainTab = ref<'groups' | 'tracks' | 'inspector'>('groups')
const currentPage = ref(1)
const maxPage = ref(0)
const search = ref('')
const loading = ref(false)

const groups = ref<PermissionGroupSummary[]>([])
const catalog = ref<PermissionCatalogItem[]>([])
const presets = ref<PermissionPreset[]>([])

const editorOpen = ref(false)
const editingGroupId = ref<number | null>(null)

const deleteDialogOpen = ref(false)
const deletingGroup = ref<PermissionGroupSummary | null>(null)
const deleteOtpCode = ref('')

async function loadGroups(searchVal = search.value, page = currentPage.value): Promise<void> {
  loading.value = true
  try {
    const res = await permissionApi.listGroups(searchVal, page, 50)
    groups.value = res.list
    maxPage.value = res.maxPage
    currentPage.value = res.currentPage
  } catch (err) {
    groups.value = []
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  } finally {
    loading.value = false
  }
}

async function loadMetadata(): Promise<void> {
  try {
    const [cat, prs] = await Promise.all([
      permissionApi.getCatalog(),
      permissionApi.getPresets(),
    ])
    catalog.value = cat
    presets.value = prs
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }
}

function openCreateGroup(): void {
  editingGroupId.value = null
  editorOpen.value = true
}

function openEditGroup(group: PermissionGroupSummary): void {
  editingGroupId.value = group.id
  editorOpen.value = true
}

function openDeleteGroup(group: PermissionGroupSummary): void {
  deletingGroup.value = group
  deleteOtpCode.value = ''
  deleteDialogOpen.value = true
}

async function confirmDeleteGroup(): Promise<void> {
  if (!deletingGroup.value || !deleteOtpCode.value.trim()) return
  try {
    await permissionApi.deleteGroup(deletingGroup.value.id, deleteOtpCode.value.trim())
    message.showSuccess(null, t('permissionManagement.messages.deleteSuccess'))
    deleteDialogOpen.value = false
    await loadGroups()
  } catch (err) {
    showRequestError(message, null, err, t('common.feedback.operationFailed'))
  }
}

onMounted(() => {
  void loadGroups()
  void loadMetadata()
})

watch(isSimpleMode, (simple) => {
  if (simple) {
    activeMainTab.value = 'groups'
  }
})

watch(currentPage, (val) => {
  void loadGroups(search.value, val)
})

watch(search, (val) => {
  currentPage.value = 1
  void loadGroups(val, 1)
})
</script>

<template>
  <div class="pa-2">
    <div class="d-flex flex-wrap align-center justify-space-between ga-3 mb-4">
      <v-tabs v-if="!isSimpleMode" v-model="activeMainTab" color="primary">
        <v-tab value="groups" prepend-icon="mdi-shield-account-outline">
          {{ t('permissionManagement.tabs.groups') }}
        </v-tab>
        <v-tab value="tracks" prepend-icon="mdi-stairs-up">
          {{ t('permissionManagement.tabs.tracks') }}
        </v-tab>
        <v-tab value="inspector" prepend-icon="mdi-shield-search">
          {{ t('permissionManagement.tabs.inspector') }}
        </v-tab>
      </v-tabs>
      <div v-else class="text-subtitle-1 font-weight-medium d-flex align-center ga-2">
        <v-icon color="primary">mdi-shield-account-outline</v-icon>
        <span>{{ t('permissionManagement.tabs.groups') }}</span>
      </div>

      <v-btn-toggle
        :model-value="editorMode"
        mandatory
        density="compact"
        variant="outlined"
        color="primary"
        divided
        @update:model-value="(val) => val && setEditorMode(val)"
      >
        <v-btn value="simple" size="small" prepend-icon="mdi-checkbox-marked-outline">
          {{ t('permissionManagement.mode.simple') }}
        </v-btn>
        <v-btn value="pro" size="small" prepend-icon="mdi-tune-variant">
          {{ t('permissionManagement.mode.pro') }}
        </v-btn>
      </v-btn-toggle>
    </div>

    <v-window v-model="activeMainTab">
      <v-window-item value="groups">
        <div class="d-flex flex-wrap align-center ga-3 mb-3">
          <v-btn id="addGroup" color="primary" prepend-icon="mdi-plus" @click="openCreateGroup">
            {{ t('permissionManagement.actions.addGroup') }}
          </v-btn>
          <v-text-field
            id="searchGroup"
            v-model="search"
            density="compact"
            :label="t('permissionManagement.placeholders.search')"
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
            single-line
            hide-details
            clearable
            style="max-width: 320px"
          />
        </div>

        <div class="sm-list-table--page-frame">
        <v-card variant="outlined" :loading="loading" class="sm-page-table__body">
          <v-table class="permission-groups-table" density="comfortable">
            <thead>
              <tr>
                <th>{{ t('permissionManagement.fields.groupName') }}</th>
                <th v-if="!isSimpleMode">{{ t('permissionManagement.fields.weight') }}</th>
                <th v-if="!isSimpleMode">{{ t('permissionManagement.fields.parentGroups') }}</th>
                <th v-else>{{ t('permissionManagement.fields.description') }}</th>
                <th>{{ t('permissionManagement.fields.nodeCount') }}</th>
                <th>{{ t('permissionManagement.fields.memberCount') }}</th>
                <th>{{ t('common.fields.status') }}</th>
                <th class="text-right">{{ t('common.fields.actions') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="group in groups" :key="group.id">
                <td>
                  <div class="permission-group-identity d-flex align-center ga-2">
                    <v-chip :color="group.badgeColor || 'primary'" size="x-small" variant="flat" />
                    <span class="font-weight-medium">
                      {{ group.nameKey && te(group.nameKey) ? t(group.nameKey) : group.name }}
                    </span>
                    <code v-if="!isSimpleMode" class="text-caption text-medium-emphasis">{{ group.key }}</code>
                    <v-chip v-if="group.builtin" size="x-small" variant="tonal">
                      {{ t('permissionManagement.builtin') }}
                    </v-chip>
                  </div>
                </td>
                <td v-if="!isSimpleMode">
                  <v-chip size="x-small" variant="tonal" color="primary">{{ group.weight }}</v-chip>
                </td>
                <td v-if="!isSimpleMode">
                  <v-chip v-for="pkey in group.parents" :key="pkey" size="x-small" variant="outlined" class="mr-1">
                    {{ pkey }}
                  </v-chip>
                  <span v-if="!group.parents.length" class="text-caption text-medium-emphasis">—</span>
                </td>
                <td v-else class="permission-group-description text-body-2 text-medium-emphasis">
                  {{ group.description || '—' }}
                </td>
                <td>{{ group.nodeCount }}</td>
                <td>{{ group.memberCount }}</td>
                <td>
                  <v-chip size="x-small" :color="group.disable ? 'error' : 'success'" variant="tonal">
                    {{ group.disable ? t('common.status.disabled') : t('common.status.enabled') }}
                  </v-chip>
                </td>
                <td class="permission-group-actions text-right">
                  <v-btn size="small" variant="text" color="primary" @click="openEditGroup(group)">
                    {{ t('common.actions.edit') }}
                  </v-btn>
                  <v-btn
                    v-if="!group.builtin"
                    size="small"
                    variant="text"
                    color="error"
                    @click="openDeleteGroup(group)"
                  >
                    {{ t('common.actions.delete') }}
                  </v-btn>
                </td>
              </tr>
              <tr v-if="!loading && groups.length === 0">
                <td :colspan="isSimpleMode ? 6 : 7" class="text-center text-medium-emphasis py-6">
                  {{ t('common.empty.noData') }}
                </td>
              </tr>
            </tbody>
          </v-table>
        </v-card>

        <v-pagination
          v-if="maxPage > 1"
          v-model="currentPage"
          :length="maxPage"
          :total-visible="6"
          class="mt-3"
        />
        </div>
      </v-window-item>

      <v-window-item v-if="!isSimpleMode" value="tracks">
        <PermissionTrackPanel :all-groups="groups" />
      </v-window-item>

      <v-window-item v-if="!isSimpleMode" value="inspector">
        <PermissionInspectorPanel :catalog="catalog" />
      </v-window-item>
    </v-window>

    <PermissionGroupEditorDialog
      v-model="editorOpen"
      :group-id="editingGroupId"
      :all-groups="groups"
      :catalog="catalog"
      :presets="presets"
      @saved="loadGroups()"
    />

    <v-dialog v-model="deleteDialogOpen" max-width="420">
      <v-card>
        <v-card-title>{{ t('permissionManagement.actions.deleteGroup') }}</v-card-title>
        <v-card-text>
          <div class="mb-3">{{ deletingGroup?.name }}</div>
          <v-text-field
            v-model="deleteOtpCode"
            :label="t('common.fields.otpCode')"
            density="compact"
            variant="outlined"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="deleteDialogOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" @click="confirmDeleteGroup">{{ t('common.actions.confirm') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.permission-groups-table :deep(th),
.permission-group-identity,
.permission-group-actions {
  white-space: nowrap;
}

.permission-group-identity :deep(.v-chip) {
  flex-shrink: 0;
}

.permission-group-description {
  min-inline-size: 18ch;
  max-inline-size: 40ch;
  overflow-wrap: anywhere;
}
</style>
