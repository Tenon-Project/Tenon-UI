<script setup lang="ts">
import { computed, ref, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import Node_group_send_file_task_list from "@/components/nodeGroup/group_file_send/list.vue"
import Create_file_send_task from "@/components/dialogs/nodeGroup/file_send/create_task.vue"
import cluster_file_send from "@/shared/api/cluster_file_send"
import Node_group_send_file_task_info from "@/components/nodeGroup/group_file_send/info.vue"
import {
  useClusterWorkspaceContext,
} from '@/modules/groups/workspace/context'

const currentPage = ref<number>(1)
const maxPage = ref<number>(0)
const task_list = ref<any[]>([])
const task_info = ref<{ flag: boolean; uuid: string | null }>({ flag: false, uuid: null })
const route = useRoute()
const workspace = useClusterWorkspaceContext()
const workspaceGroupId = computed(() => workspace.selectedGroupId.value)
const workspaceGroupName = computed(() => workspace.selectedGroup.value?.name || '')

function routeTaskUuid() {
  const value = route.query.task_uuid
  return typeof value === 'string' ? value.trim() : Array.isArray(value) && typeof value[0] === 'string' ? value[0].trim() : ''
}

function get_task_list(page = 1, pageSize = 20) {
  cluster_file_send.get_file_send_task_list(page, pageSize).then((res: any) => {
    const data = res.data || {}
    maxPage.value = data.maxPage || 1
    currentPage.value = data.currentPage || page
    task_list.value = Array.isArray(data.list) ? data.list : []
  })
}

function show_task_info(uuid: string) {
  if (task_info.value.flag && !uuid) {
    return
  }
  task_info.value.uuid = uuid
  task_info.value.flag = true
}

function onTaskCreated() {
  get_task_list(currentPage.value)
}

onMounted(() => {
  get_task_list()
  const uuid = routeTaskUuid()
  if (uuid) show_task_info(uuid)
})

watch(() => route.query.task_uuid, () => {
  const uuid = routeTaskUuid()
  if (uuid) show_task_info(uuid)
})
</script>

<template>
  <section class="file-send-layout">
    <div class="file-send-layout__create">
      <create_file_send_task
        :group-id="workspaceGroupId ?? undefined"
        :group-name="workspaceGroupName"
        @success="onTaskCreated"
      />
    </div>
    <div class="file-send-layout__list">
      <node_group_send_file_task_list :value="task_list" @action:show_info="uuid => show_task_info(uuid)"/>
    </div>

    <v-pagination
      v-if="maxPage > 1"
      v-model="currentPage"
      class="file-send-layout__pagination"
      :length="maxPage"
      :total-visible="6"
      prev-icon="mdi:mdi-menu-left"
      next-icon="mdi:mdi-menu-right"
      rounded="circle"
      @update:modelValue="value => get_task_list(value)"
    />
  </section>

  <div class="dialogs">
    <node_group_send_file_task_info
      v-if="task_info.flag && task_info.uuid"
      :task_uuid="task_info.uuid"
      :flag="task_info.flag"
      @close="()=>{task_info.uuid=null; task_info.flag = false}"
    />
  </div>
</template>

<style scoped>
.file-send-layout {
  display: grid;
  grid-template-columns: minmax(280px, 0.72fr) minmax(0, 1.28fr);
  align-items: start;
  gap: 16px;
  min-width: 0;
}

.file-send-layout__create,
.file-send-layout__list {
  min-width: 0;
}

.file-send-layout__pagination {
  grid-column: 2;
  justify-self: end;
}

@media (max-width: 960px) {
  .file-send-layout {
    grid-template-columns: 1fr;
  }

  .file-send-layout__pagination {
    grid-column: 1;
    justify-self: center;
  }
}
</style>
