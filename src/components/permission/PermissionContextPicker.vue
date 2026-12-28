<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { debounce } from '@/scripts/utils/debounce'
import { usePermissionContextLookup, type ContextTargetOption } from '@/composables/usePermissionContextLookup'

const props = withDefaults(defineProps<{
  contextKey: string
  modelValue: string
  disabled?: boolean
  density?: 'default' | 'comfortable' | 'compact'
  label?: string
}>(), {
  disabled: false,
  density: 'compact',
  label: '',
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const { t } = useI18n()
const { loadNodeGroupOptions, loadNodeOptions } = usePermissionContextLookup()

const loading = ref(false)
const options = ref<ContextTargetOption[]>([])
let fetchSeq = 0

const isSupportedResource = computed(
  () => props.contextKey === 'node_group' || props.contextKey === 'node',
)

const resolvedLabel = computed(() => {
  if (props.label) return props.label
  if (!props.contextKey) return t('permissionManagement.contexts.global')
  if (props.contextKey === 'node_group') return t('permissionManagement.contexts.selectNodeGroup')
  if (props.contextKey === 'node') return t('permissionManagement.contexts.selectNode')
  return t('permissionManagement.fields.contextValue')
})

const mergedOptions = computed<ContextTargetOption[]>(() => {
  const list = [...options.value]
  const current = props.modelValue.trim()
  if (current && !list.some((item) => item.value === current)) {
    list.unshift({ value: current, title: current, subtitle: current })
  }
  return list
})

async function fetchOptions(keyword = ''): Promise<void> {
  if (!isSupportedResource.value) {
    options.value = []
    return
  }
  const seq = ++fetchSeq
  loading.value = true
  try {
    const result = props.contextKey === 'node_group'
      ? await loadNodeGroupOptions(keyword)
      : await loadNodeOptions(keyword)
    if (seq !== fetchSeq) return
    options.value = result
  } finally {
    if (seq === fetchSeq) loading.value = false
  }
}

const debouncedFetch = debounce((keyword: string) => {
  void fetchOptions(keyword)
}, 250)

function onSearch(keyword: string | null): void {
  if (!isSupportedResource.value || props.disabled) return
  const query = typeof keyword === 'string' ? keyword : ''
  const selected = mergedOptions.value.find((opt) => opt.value === props.modelValue)
  if (selected && query.trim() === selected.title.trim()) {
    return
  }
  debouncedFetch(query)
}

function onSelect(val: string | ContextTargetOption | null): void {
  if (val && typeof val === 'object') {
    emit('update:modelValue', val.value)
    return
  }
  emit('update:modelValue', typeof val === 'string' ? val.trim() : '')
}

watch(
  () => props.contextKey,
  (nextKey, prevKey) => {
    if (prevKey !== undefined && nextKey !== prevKey && props.modelValue) {
      emit('update:modelValue', '')
    }
    if (nextKey === 'node_group' || nextKey === 'node') {
      void fetchOptions('')
    } else {
      options.value = []
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  fetchSeq += 1
  debouncedFetch.cancel()
})
</script>

<template>
  <v-autocomplete
    v-if="isSupportedResource"
    :model-value="modelValue || null"
    :items="mergedOptions"
    :loading="loading"
    :disabled="disabled || !contextKey"
    :label="resolvedLabel"
    :placeholder="t('permissionManagement.contexts.searchResourcePlaceholder')"
    :no-data-text="t('common.empty.noData')"
    item-title="title"
    item-value="value"
    no-filter
    :density="density"
    variant="outlined"
    hide-details
    clearable
    @update:search="onSearch"
    @update:model-value="onSelect"
  >
    <template #item="{ props: itemProps, item }">
      <v-list-item v-bind="itemProps" :subtitle="item.raw?.subtitle" />
    </template>
  </v-autocomplete>
  <v-text-field
    v-else
    :model-value="modelValue"
    :disabled="disabled || !contextKey"
    :label="resolvedLabel"
    :density="density"
    variant="outlined"
    hide-details
    @update:model-value="(val) => emit('update:modelValue', String(val || ''))"
  />
</template>
