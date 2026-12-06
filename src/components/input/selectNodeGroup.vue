<script setup lang="ts">
import { ref, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import node_group from '@/shared/api/node_group'
import { debounce } from '@/scripts/utils/debounce'

interface GroupItem {
  group_id: string
  group_name: string
}

const router = useRouter()

const props = withDefaults(defineProps<{
  label?: string
  add_group?: boolean
  hideDetails?: boolean | 'auto'
  density?: 'default' | 'comfortable' | 'compact'
  variant?: 'outlined' | 'filled' | 'underlined' | 'plain' | 'solo' | 'solo-inverted' | 'solo-filled'
  modelValue?: string | number | null
  errorMessages?: string[]
}>(), {
  label: '',
  add_group: false,
  hideDetails: false,
  density: 'comfortable',
  variant: 'outlined',
  modelValue: null,
  errorMessages: () => []
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string | null): void
}>()

const select = ref<string | null>(null)
const nodeListData = ref<GroupItem[]>([])
let requestSeq = 0
let unmounted = false

function normalizeGroupId(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null
  return String(value)
}

function searchNodeGroup(search = '') {
  const currentRequestSeq = ++requestSeq
  node_group.get_node_group_list(search).then((res) => {
    if (unmounted || currentRequestSeq !== requestSeq) return
    const items = res.data?.list
    if (!items) return
    nodeListData.value = items.map(({ group_id, group_name }: any) => ({
      group_id: String(group_id),
      group_name,
    }))
  }).catch((err) => {
    if (unmounted || currentRequestSeq !== requestSeq) return
    console.warn('加载分组列表失败:', err)
  })
}

const debouncedSearch = debounce((search: string) => searchNodeGroup(search), 250)

function scheduleSearch(value: string | null) {
  requestSeq += 1
  debouncedSearch(typeof value === 'string' ? value : '')
}

function reset() {
  select.value = null
}

function setSelect(value: any) {
  select.value = normalizeGroupId(value)
}

function openGroupManagerPage() {
  const routeData = router.resolve({ name: 'nodeGroupEdit' })
  window.open(routeData.href, '_blank', 'noopener,noreferrer')
}

function selectUpdateValue() {
  emit('update:modelValue', select.value)
}

watch(() => props.modelValue, (val) => {
  // `v-model` 是工作区与表单之间的正式双向契约；必须同步外部目标变化，
  // 包括显式清空，否则内部 autocomplete 会停留在旧集群。
  setSelect(val ?? null)
}, { immediate: true })

onMounted(() => {
  searchNodeGroup()
})

onBeforeUnmount(() => {
  unmounted = true
  requestSeq += 1
  debouncedSearch.cancel()
})

defineExpose({ reset, setSelect })
</script>

<template>
  <v-autocomplete
    v-model="select"
    :items="nodeListData"
    item-title="group_name"
    item-value="group_id"
    color="primary"
    :density="density"
    :variant="variant"
    clearable
    :label="label || $t('common.form.selectCluster')"
    :hide-details="hideDetails"
    :error-messages="errorMessages"
    @update:search="scheduleSearch"
    @update:model-value="selectUpdateValue"
    auto-select-first
  >
    <template v-slot:selection="data">
      <v-chip
        :key="data.item.value"
        :model-value="true"
        size="small"
        color="primary"
      >
        {{ data.item.title }}
      </v-chip>
    </template>
    <template v-slot:append v-if="add_group">
      <v-btn
        icon
        size="small"
        color="primary"
        variant="tonal"
        rounded="lg"
        :title="$t('common.form.addCluster')"
        @click="openGroupManagerPage"
      >
        <v-icon icon="mdi:mdi-plus" size="18" />
      </v-btn>
    </template>
  </v-autocomplete>
</template>
