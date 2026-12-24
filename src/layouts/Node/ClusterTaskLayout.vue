<template>
  <ToolsSelectBar
    v-model="params"
    :button-label="t('cluster.task.createButton')"
    :search-label="t('cluster.task.searchByContent')"
    @add-button-click="openAddDialog"
    @option:click="deGetList"
    @search:input="deGetList"
    :options="options"
  >
  </ToolsSelectBar>
  <div class="sm-list-table--page-frame">
    <div class="sm-page-table__body">
  <ClusterTaskList
    @on-show="onShowDetailDialog"
    @change-enable="onChangeEnable"
    @on-delete="onDelete"
    @on-edit="onShowEditDialog"
    @on-show-diff="onShowDiffDialog"
    @open-guard="onOpenGuard"
    :list="list"/>
    </div>
  <v-pagination
    v-model="params.page"
    v-if="params.maxPage > 1"
    :length="params.maxPage"
    :total-visible="6"
    prev-icon="mdi:mdi-menu-left"
    next-icon="mdi:mdi-menu-right"
    rounded="circle"
  />
  </div>
  <cluster-task-dialog
    ref="addDialogRef"
    :groupList="groupList"
    :data="createData"
    :errors="clusterTaskErrors"
    @searchGroup="deGetGroupList"
    :status="addDialogShow"
    @close="addDialogShow = false"
    @submit="onSubmit"
    :title="t('cluster.task.addTitle')"
  />
  <cluster-task-detailed-dialog
    ref="detailDialogRef"
    :status="detailDialogShow"
    @close="detailDialogShow = false"
  />
  <cluster-task-edit-dialog
    v-model="editDialogShow"
    v-model:data="editData"
    :groupList="groupList"
    :errors="clusterTaskErrors"
    @searchGroup="deGetGroupList"
    @close="editDialogShow = false"
    @submit="onSubmit"
    ref="editDialogRef"
  />

</template>

<script setup lang="ts">

import ClusterTaskList from "@/components/cluster/ClusterTaskList.vue";
import ClusterTaskDialog from "@/components/cluster/CreateDialog.vue";
import ClusterTaskDetailedDialog from '@/components/cluster/DetailedDialog.vue'
import ClusterTaskEditDialog from "@/components/cluster/ClusterTaskEditDialog.vue";
import {computed, onMounted, ref, watch} from "vue";
import message from "@/scripts/utils/message";
import confirmDialog from "@/scripts/utils/confirmDialog";
import {debounce} from "@/scripts/utils/debounce";
import {
  deleteByUuidApi,
  enableDisableApi,
  getByUUIDApi,
  getDetailApi,
  getListApi,
  saveClusterTaskApi,
  verifyCommandApi
} from "@/shared/api/clusterTask";
import ToolsSelectBar from "@/components/public/toolsSelectBar/ToolsSelectBar.vue";
import type { FilterOption } from "@/components/public/toolsSelectBar/ToolsSelectBar.vue";
import type { SaveClusterTaskPayload } from "@/types/cluster";
import {useI18n} from "vue-i18n";
import {useRouter} from "vue-router";
import {
  useClusterWorkspaceContext,
} from '@/modules/groups/workspace/context'

const {t} = useI18n()
const router = useRouter()

interface ClusterTaskGuardRef {
  guard_id: string
  subsystem: 'confirm' | 'approval' | string
  status: string
}

const onOpenGuard = (guard: ClusterTaskGuardRef) => {
  const query = guard.subsystem === 'confirm'
    ? {confirmation: guard.guard_id}
    : {request: guard.guard_id}
  router.push({name: 'guardCenter', query})
}

const workspace = useClusterWorkspaceContext()

/* 搜索参数*/
interface ClusterTaskFormData extends SaveClusterTaskPayload {
  uuid?: string
  taskName: string
  group: string | number | null
  execCount: string
  execType: 'interval' | 'date-time' | 'cycle' | null
  execTime: string
  execCycle: { week: number[]; time: string }
  execInterval: number
  command: string
  execPath: string | null
  enable: boolean
}
interface NodeGroupOption {
  label: string
  value: string | number
}
interface NodeGroupRow {
  group_id: number
  group_name: string
}
interface ClusterTaskDialogExpose {
  clearForm: () => void
}
interface ClusterTaskDetailExpose {
  task: unknown
  loadDiff: (batchId?: string) => void
}

const options = computed<FilterOption[]>(() => [
  {
    prop: 'enable',
    label: t('cluster.task.filters.enableStatus'),
    optional: [
      {
        label: t('cluster.task.filters.enabled'),
        value: 1
      },
      {
        label: t('cluster.task.filters.disabled'),
        value: 0
      }
    ],
    type: 'radio'
  },
  {
    prop: 'execType',
    label: t('cluster.task.filters.execType'),
    optional: [
      {
        label: t('cluster.task.schedule.interval'),
        value: 'interval'
      },
      {
        label: t('cluster.task.schedule.dateTime'),
        value: 'date-time'
      },
      {
        label: t('cluster.task.schedule.recurring'),
        value: 'cycle'
      }
    ],
    type: 'radio'
  },
  {
    prop: 'node_group',
    label: t('cluster.task.filters.cluster'),
    optional: groupOptions.value,
    type: 'radio'
  }
])

const addDialogRef = ref<ClusterTaskDialogExpose | null>(null)
const detailDialogRef = ref<ClusterTaskDetailExpose | null>(null)
const editDialogRef = ref(null)
/*添加对话框是否显示*/
const addDialogShow = ref(false)
/*详细对话框是否显示*/
const detailDialogShow = ref(false)
const editDialogShow = ref(false)
/* 所有组由父级工作区统一加载，页面只维护本地搜索词。 */
const groupSearch = ref('')
const allGroupRows = computed<NodeGroupRow[]>(() => workspace.groups.value.map(group => ({
  group_id: group.id,
  group_name: group.name,
})))
const groupList = computed<NodeGroupRow[]>(() => {
  const search = groupSearch.value.trim().toLocaleLowerCase()
  if (!search) return allGroupRows.value
  return allGroupRows.value.filter(group => group.group_name.toLocaleLowerCase().includes(search))
})
const groupOptions = computed<NodeGroupOption[]>(() => allGroupRows.value.map(group => ({
  label: group.group_name,
  value: group.group_id,
})))
/*列表数据*/
const list = ref([])
/*搜索参数*/
const params = ref({
  page: 1,
  pageSize: 20,
  search: "",
  maxPage: 0,
  node_group: workspace.selectedGroupId.value,
})
/*编辑对话框参数*/
const editData = ref<ClusterTaskFormData | undefined>(undefined)
const createData = ref<Partial<ClusterTaskFormData>>({
  group: workspace.selectedGroupId.value,
})
type ClusterTaskErrorKey = 'taskName' | 'group' | 'execType' | 'command' | 'execCount' | 'execTime' | 'execCycle' | 'execInterval'
type ClusterTaskErrors = Record<ClusterTaskErrorKey, string[]>
const emptyClusterTaskErrors = (): ClusterTaskErrors => ({
  taskName: [],
  group: [],
  execType: [],
  command: [],
  execCount: [],
  execTime: [],
  execCycle: [],
  execInterval: []
})
const clusterTaskErrors = ref<ClusterTaskErrors>(emptyClusterTaskErrors())

function clearClusterTaskErrors() {
  clusterTaskErrors.value = emptyClusterTaskErrors()
}

function setClusterTaskError(field: ClusterTaskErrorKey, error: string) {
  const next = emptyClusterTaskErrors()
  next[field] = [error]
  clusterTaskErrors.value = next
}

function openAddDialog() {
  clearClusterTaskErrors()
  createData.value = { group: workspace.selectedGroupId.value }
  addDialogShow.value = true
}

/**
 * 改变任务状态
 * @param uuid
 */
const onChangeEnable = (uuid: string) => {
  enableDisableApi({uuid}).then(r => {
    message.showApiSuccess(null, r, 'api.clusterTask.updated')
    getList()
  })
}

/**
 * 删除任务
 * @param uuid
 */
const onDelete = (uuid: string) => {
  confirmDialog(t('cluster.task.dialogs.deleteConfirmTitle'), t('cluster.task.dialogs.deleteConfirmText'), () => {
    deleteByUuidApi(uuid).then(r => {
      message.showApiSuccess(null, r, 'api.clusterTask.deleted')
      getList()
    })
  })
}

/**
 * 获取节点组列表
 * @param search
 */
const getGroupList = (search = '') => {
  if (search.length > 20) {
    setClusterTaskError('group', t('common.validation.searchTooLong'))
    search = search.substring(0, 20)
  } else if (clusterTaskErrors.value.group[0] === t('common.validation.searchTooLong')) {
    clusterTaskErrors.value.group = []
  }
  groupSearch.value = search
}
/**
 * 获取节点组列表(防抖)
 * @type {(function(...[*]): void)|*}
 */
const deGetGroupList = debounce(getGroupList, 300)
/**
 * 获取任务列表
 */
const getList = () => {
  getListApi(params.value).then(r => {
    const data = r.data || {}
    list.value = Array.isArray(data.list) ? data.list : []
    params.value.maxPage = Number(data.maxPage ?? 0)
  })
}

/**
 * 获取任务列表(防抖)
 * @type {(function(...[*]): void)|*}
 */
const deGetList = debounce(getList, 300)

/**
 * 校验表单数据
 * @param formData
 * @return {{}}
 */
function validateFormData(formData: ClusterTaskFormData): { field: ClusterTaskErrorKey; message: string } | null {
  if (!formData.taskName.trim()) {
    return {field: 'taskName', message: t('cluster.task.validation.taskNameRequired')};
  }
  if (!formData.group) {
    return {field: 'group', message: t('cluster.task.validation.groupRequired')};
  }
  if (!formData.execType) {
    return {field: 'execType', message: t('cluster.task.validation.execTypeRequired')};
  }
  if (!formData.command) {
    return {field: 'command', message: t('cluster.task.validation.commandRequired')};
  }
  if (formData.execCount) {
    if (Number(formData.execCount) < 1) {
      return {field: 'execCount', message: t('cluster.task.validation.execCountMin')}
    }
  }
  if (formData.execType === 'date-time' && !formData.execTime.trim()) {
    return {field: 'execTime', message: t('cluster.task.validation.execTimeRequired')};
  } else if (formData.execType === 'cycle' && (!formData.execCycle.week.length || !formData.execCycle.time.trim())) {
    return {field: 'execCycle', message: t('cluster.task.validation.execCycleRequired')};
  } else if (formData.execType === 'interval' && !formData.execInterval) {
    return {field: 'execInterval', message: t('cluster.task.validation.execIntervalRequired')};
  }

  if (formData.execType === 'date-time') {
    if (new Date(formData.execTime) < new Date()) {
      return {field: 'execTime', message: t('cluster.task.validation.execTimeInPast')};
    }
  }

  return null;
}

/**
 * 创建|编辑集群任务
 * @param data
 */
const onSubmit = (data: ClusterTaskFormData) => {
  let err = validateFormData(data)
  if (err) {
    setClusterTaskError(err.field, err.message)
    return
  }
  clearClusterTaskErrors()

  function _submit() {
    saveClusterTaskApi(data)
      .then(r => {
        getList()
        message.showApiSuccess(null, r, data.uuid ? 'api.clusterTask.updated' : 'api.clusterTask.created')
        addDialogShow.value = false
        addDialogRef.value?.clearForm()
        editDialogShow.value = false
        clearClusterTaskErrors()
      })
  }

  verifyCommandApi(data.command).then(r => {
    if (r.data === false) {
      confirmDialog(t('cluster.task.dialogs.unsafeCommandTitle'), t('cluster.task.dialogs.unsafeCommandText'), _submit)
    } else {
      _submit()
    }
  })
}

/**
 * 展示任务详情
 * @param uuid
 */
const onShowDetailDialog = (uuid: string) => {
  getDetailApi(uuid).then(r => {
    detailDialogShow.value = true
    if (detailDialogRef.value) detailDialogRef.value.task = r.data
  })
}
/**
 * 展示输出对比
 * @param uuid
 * @param batchId
 */
const onShowDiffDialog = (uuid: string, batchId: string) => {
  getDetailApi(uuid).then(r => {
    detailDialogShow.value = true
    if (detailDialogRef.value) {
      detailDialogRef.value.task = r.data
      detailDialogRef.value.loadDiff(batchId)
    }
  })
}
/**
 * 展示编辑对话框
 */
const onShowEditDialog = (uuid: string) => {
  clearClusterTaskErrors()
  editDialogShow.value = true
  getByUUIDApi(uuid).then(r => {
    editData.value = {...r.data, uuid} as ClusterTaskFormData
  })
}

let mounted = false
onMounted(() => {
  mounted = true
  getList()
})

watch(workspace.selectedGroupId, (groupId) => {
  params.value.node_group = groupId
  params.value.page = 1
  if (addDialogShow.value) createData.value = { ...createData.value, group: groupId }
  if (mounted) getList()
})
</script>

<style scoped>

</style>
