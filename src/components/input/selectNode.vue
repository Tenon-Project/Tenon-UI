<template>
  <v-autocomplete
    v-model="select"
    :items="nodeListData"
    item-title="name"
    item-value="uuid"
    color="primary"
    :label="label"
    :required="required"
    :error-messages="errorMessages"
    :hide-details="hideDetails"
    @update:search="value => getNodeBaseList(value || '')"
    @update:model-value="selectEmit"
    multiple
    return-object
    auto-select-first
  >
    <template v-slot:item="{ item, props }">
      <v-list-item v-bind="props" :disabled="isDisabled(item.raw)">
        <template v-slot:append v-if="isDisabled(item.raw)">
          <span style="color: red">{{ $t('common.form.nodeAlreadyInGroup') }}</span>
        </template>
      </v-list-item>
    </template>
    <template v-slot:selection="data">
      <v-chip
        :key="data.item.value"
        :model-value="true"
        size="small"
        color="primary"
        @click:close="select.splice(data.index, 1)"
        closable
      >
        {{ data.item.title }}
      </v-chip>
    </template>
  </v-autocomplete>
</template>

<script setup lang="ts">
import objectUtils from "@/scripts/utils/objectUtils";
import node_manager from "@/shared/api/node_manager";
import {onMounted, ref, watch} from "vue";

interface NodeOption {
  uuid: string
  name: string
  group?: unknown
  [key: string]: unknown
}

/**
 * 原始选择数据
 */
const sourceSelect = ref<string[]>([])

const nodeListData = ref<NodeOption[]>([])

const props = withDefaults(defineProps<{
  value?: NodeOption[]
  label?: string
  required?: boolean
  errorMessages?: string[]
  hideDetails?: boolean | 'auto'
}>(), {
  required: false,
  errorMessages: () => [],
  hideDetails: 'auto',
})

const emit = defineEmits<{
  update: [value: string[]]
}>()

const select = defineModel<NodeOption[]>('select', { default: () => [] })
const getNodeBaseList = (search = "", pageIndex = 1, pageSize = 20) => {
  node_manager.get_base_node_list(
    search,
    pageIndex,
    pageSize
  ).then((res) => {
    const items = res.data?.list
    if (!items) return
    nodeListData.value = items
  }).catch((err) => { console.warn('加载节点列表失败:', err) })
}

const selectEmit = (v: NodeOption[] = []) => {
  emit('update', objectUtils.object_select_value_to_list(v.map(({uuid}) => ({uuid})), 'uuid'))
}

const isDisabled = (raw: NodeOption) => {
  if (!sourceSelect.value.length) return !!raw.group
  if (sourceSelect.value.includes(raw.uuid)) {
    return false
  } else {
    return !!raw.group
  }
}

onMounted(() => {
  getNodeBaseList()
  if (select.value) {
    sourceSelect.value = select.value.map((item: NodeOption) => item.uuid)
  }
})
/**
 * 监听外部传参
 */
watch(() => props.value, (val) => {
  if (val && val !== select.value) {
    select.value = val
  }
})
/**
 * 监听选择
 */
watch(() => select.value, () => {
})
</script>

<style scoped>
</style>
