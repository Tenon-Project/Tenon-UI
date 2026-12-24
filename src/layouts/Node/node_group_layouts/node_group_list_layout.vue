<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import node_group_list from "@/components/nodeGroup/group_list/groupList.vue"
import ToolsBar from "@/components/nodeGroup/group_list/toolsBar.vue"
import message from "@/scripts/utils/message"
import localConfigUtils from "@/scripts/utils/localConfigUtils"
import dialogs from "@/scripts/utils/dialogs"
import CreateGroup from "@/components/dialogs/nodeGroup/createGroup.vue"
import EditGroup from "@/components/dialogs/nodeGroup/editGroup.vue"
import GroupDetailTabs from "@/components/nodeGroup/group_detail_tabs.vue"
import node_group from "@/shared/api/node_group"
import { showRequestError } from "@/scripts/utils/apiError"
import { useClusterWorkspaceContext } from '@/modules/groups/workspace/context'
import type { NodeGroupDetail } from "@/types/api"
import { hasPermission } from '@/shared/session/user'

const { t } = useI18n()
const workspace = useClusterWorkspaceContext()
const canEdit = computed(() => hasPermission('cluster.group.edit'))

interface GroupListRow extends Omit<NodeGroupDetail, 'group_id' | 'group_leader'> {
  group_id: number
  group_name: string
  group_leader?: string
}

interface GroupListResponse {
  currentPage?: number
  maxPage?: number
  list?: GroupListRow[]
}

const search = ref<string>("")
const currentPage = ref<number>(1)
const maxPage = ref<number>(0)
const groupListData = ref<GroupListRow[]>([])
const createGroupFlag = ref<boolean>(false)
const editGroupState = ref<{ flag: boolean; id: number }>({ flag: false, id: 0 })
const detailDialogOpen = ref(false)
const selectedGroupId = computed(() => workspace.selectedGroupId.value)
const selectedGroup = computed<NodeGroupDetail | null>(() => {
  const selected = groupListData.value.find(group => (
    Number(group.group_id ?? group.id) === selectedGroupId.value
  ))
  if (selected) {
    return {
      group_id: selected.group_id,
      group_name: selected.group_name,
      group_desc: selected.group_desc,
    }
  }
  const workspaceGroup = workspace.selectedGroup.value
  return workspaceGroup
    ? ({ group_id: workspaceGroup.id, group_name: workspaceGroup.name } as NodeGroupDetail)
    : null
})

function getNodeGroupList(page = 1, searchVal = "") {
  node_group.get_node_group_list(searchVal, page).then((res: { data?: GroupListResponse }) => {
    const data = res.data
    if (!data) return
    maxPage.value = Number(data.maxPage || 0)
    currentPage.value = Number(data.currentPage || page)
    groupListData.value = Array.isArray(data.list) ? data.list : []
  }).catch((err: unknown) => showRequestError(message, null, err, t('common.feedback.operationFailed')))
}

function refreshGroupsAfterMutation() {
  getNodeGroupList(currentPage.value, search.value)
  void workspace.reloadGroups()
}

function delGroup(id: number) {
  if (!canEdit.value) return
  const user_info = localConfigUtils.load_userinfo()
  const web_config = localConfigUtils.load_web_config()
  dialogs.confirm(t('cluster.group.messages.deleteConfirmTitle'), t('cluster.group.messages.deleteConfirmText'), 'warning').then(async (value: boolean) => {
    if (value) {
      let twoFactorCode = ""
      if (web_config.serverConfig.forceTwoFactorBind || user_info.enable2FA) {
        await dialogs.showVerifyTwoFactorDialog().then((res: string) => twoFactorCode = res).catch(() => {})
      }
      node_group.delete_group(id, twoFactorCode).then((res: unknown) => {
        message.showApiSuccess(null, res, 'api.group.deleted')
        refreshGroupsAfterMutation()
      }).catch((err: unknown) => showRequestError(message, null, err, t('common.feedback.operationFailed')))
    }
  }).catch((err: unknown) => showRequestError(message, null, err, t('common.feedback.operationFailed')))
}

async function openDetail(id: number) {
  if (workspace.selectGroup) await workspace.selectGroup(id)
  else workspace.selectedGroupId.value = id
  detailDialogOpen.value = true
}

onMounted(() => {
  getNodeGroupList()
})

watch(search, (val: string) => {
  getNodeGroupList(1, val)
})

watch(currentPage, (val: number) => {
  getNodeGroupList(val, search.value)
})
</script>

<template>
  <tools-bar
    @action:create_group="createGroupFlag=true"
    @action:search="args => {search=args}"
    :search="search"
  />
  <div class="sm-list-table--page-frame">
    <div class="sm-page-table__body">
  <node_group_list
    :value="groupListData"
    :can-edit="canEdit"
    @action:del="id=>delGroup(id)"
    @action:show_info="id => openDetail(id)"
    @action:edit="id => { if (canEdit) { editGroupState.id = id; editGroupState.flag = true } }"
  />
    </div>
  <v-pagination
    v-if="maxPage > 1"
    v-model="currentPage"
    :length="maxPage"
    :total-visible="7"
    :aria-label="$t('clusterWorkspace.groupPagination')"
    density="comfortable"
    class="group-list-pagination"
  />
  </div>
  <div class="dialogs">
    <create-group
      v-if="canEdit"
      :flag="createGroupFlag"
      @close="createGroupFlag=false"
      @success="refreshGroupsAfterMutation"
    />
    <EditGroup
      v-if="canEdit"
      :id="editGroupState.id"
      :flag="editGroupState.flag"
      @success="refreshGroupsAfterMutation();editGroupState.flag = false"
      @close="editGroupState.flag = false; editGroupState.id = 0"
    />
  </div>
  <v-dialog v-model="detailDialogOpen" max-width="1040" scrollable>
    <v-card class="group-detail-dialog__card">
      <v-card-text class="group-detail-dialog__content">
        <group-detail-tabs :group="selectedGroup" />
      </v-card-text>
      <v-card-actions class="group-detail-dialog__actions">
        <v-spacer />
        <v-btn variant="text" @click="detailDialogOpen = false">
          {{ $t('common.actions.close') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.group-list-pagination {
  margin-top: 12px;
}

.group-detail-dialog__card {
  max-height: min(820px, calc(100vh - 48px));
}

.group-detail-dialog__content {
  padding: 20px !important;
}

.group-detail-dialog__content :deep(.group-detail) {
  padding-top: 0;
  border-top: 0;
}

.group-detail-dialog__actions {
  min-height: 56px;
  padding: 8px 16px 12px;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
}

@media (max-width: 640px) {
  .group-detail-dialog__content {
    padding: 14px !important;
  }
}
</style>
