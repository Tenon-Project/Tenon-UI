<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import Result_list from "@/components/cluster/cluster_run/result_list.vue"
import Result_show from "@/components/cluster/cluster_run/result_show.vue"
import Create_shell_task from "@/components/cluster/cluster_run/create_shell_task.vue"
import { createApi, deleteApi, getCommandInfoApi, getListApi } from "@/shared/api/cluster_run"
import message from "@/scripts/utils/message"
import confirmDialog from "@/scripts/utils/confirmDialog"
import localConfigUtils from "@/scripts/utils/localConfigUtils"
import dialogs from "@/scripts/utils/dialogs"
import {
  useClusterWorkspaceContext,
} from '@/modules/groups/workspace/context'
import { clusterWorkspaceQuery } from '@/modules/groups/workspace/target'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const workspace = useClusterWorkspaceContext()

const createShellTaskRef = ref<InstanceType<typeof Create_shell_task> | null>(null)
const currentIsList = ref<boolean>(true)
const result_list = ref<any[]>([])
const currentPage = ref<number>(1)
const maxPage = ref<number>(0)
const params = ref<{ group: string; base_path: string; shell: string; strategy?: Record<string, any>; template?: Record<string, any> }>({
  group: '',
  base_path: '',
  shell: ''
})

function getList() {
  getListApi({ page: currentPage.value, pageSize: 20 }).then((r: any) => {
    const data = r.data || {}
    result_list.value = Array.isArray(data.list) ? data.list : []
    maxPage.value = Number(data.maxPage ?? 0)
  })
}

function selectResult(uuid: string) {
  getCommandInfoApi(uuid).then((r: any) => {
    const data = {
      group: r.data.group || undefined,
      base_path: r.data.basePath,
      shell: r.data.shell
    }
    params.value = {
      group: data.group ? String(data.group) : '',
      base_path: data.base_path || '',
      shell: data.shell || '',
    }
    const taskGroupId = Number(data.group)
    if (
      Number.isSafeInteger(taskGroupId)
      && taskGroupId > 0
      && workspace.groups.value.some(group => group.id === taskGroupId)
    ) {
      workspace.selectedGroupId.value = taskGroupId
    }
    if (typeof createShellTaskRef.value?.setData === 'function') createShellTaskRef.value.setData(data)
  })
  router.push({ query: clusterWorkspaceQuery(workspace.selectedGroupId.value, { uuid }) })
  currentIsList.value = false
}

function returnList() {
  currentIsList.value = true
  router.push({ query: clusterWorkspaceQuery(workspace.selectedGroupId.value) })
  getList()
  if (typeof createShellTaskRef.value?.reset === 'function') createShellTaskRef.value.reset()
}

function onSubmit(data: any) {
  createApi(data).then((res: any) => {
    const taskUuid = res.data?.task_uuid || res.data?.uuid
    getList()
    if (typeof createShellTaskRef.value?.reset === 'function') createShellTaskRef.value.reset()
    message.showSuccess(null, t('cluster.execution.messages.dispatched'))
    if (taskUuid) selectResult(taskUuid)
  })
}

function deleteByUUID(uuid: string) {
  const userInfo = localConfigUtils.load_userinfo()
  const WebConfig = localConfigUtils.load_web_config()
  let code: string | undefined = undefined
  confirmDialog(t('cluster.execution.messages.deleteConfirmTitle'), t('cluster.execution.messages.deleteConfirmText'), async () => {
    if (userInfo.enable2FA || WebConfig.serverConfig.forceTwoFactorBind) {
      code = await dialogs.showVerifyTwoFactorDialog() || undefined
    }
    deleteApi(uuid, code).then((r: any) => {
      getList()
      message.showApiSuccess(null, r, 'api.common.deleted')
    })
  }, 'warning')
}

onMounted(() => {
  getList()
  if (route.query.uuid) currentIsList.value = false
})

watch(() => route.query.uuid, (newValue) => {
  currentIsList.value = !newValue
})

watch(workspace.selectedGroupId, (groupId) => {
  params.value.group = groupId ? String(groupId) : ''
}, { immediate: true })
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon" aria-hidden="true">
          <v-icon icon="mdi-console" size="24" />
        </div>
        <div>
          <h1 class="sm-page__heading">{{ t('routes.clusterExecution') }}</h1>
        </div>
      </div>
    </header>
    <div class="cluster-run-workspace">
      <section class="cluster-run-workspace__runner">
        <create_shell_task
          ref="createShellTaskRef"
          v-model:group="params.group"
          v-model:base_path="params.base_path"
          v-model:shell="params.shell"
          @on-submit="onSubmit"
          :disabledSubmit="!currentIsList"
        />
      </section>
      <section class="cluster-run-workspace__results">
        <result_list
          v-if="currentIsList"
          v-model:current-page="currentPage"
          :max-page="maxPage"
          :data="result_list"
          @delete="deleteByUUID"
          @selectResult="selectResult"
        />
        <result_show
          v-else
          @return="returnList"
        />
      </section>
    </div>
  </section>
</template>

<style scoped>
.cluster-run-workspace {
  display: grid;
  grid-template-columns: minmax(340px, 0.42fr) minmax(0, 1fr);
  align-items: start;
  gap: 18px;
  min-width: 0;
}

.cluster-run-workspace__runner,
.cluster-run-workspace__results {
  min-width: 0;
}

@media screen and (max-width: 1120px) {
  .cluster-run-workspace {
    grid-template-columns: 1fr;
  }
}

</style>
