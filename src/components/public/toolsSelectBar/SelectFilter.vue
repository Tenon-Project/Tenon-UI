<template>
  <v-select
    :model-value="currentValue"
    :items="items"
    item-title="label"
    item-value="value"
    class="select-filter"
    clearable
    density="compact"
    hide-details
    variant="outlined"
    :aria-label="item.label"
    :placeholder="item.label"
    @update:model-value="value => emit('select', { prop: item.prop, value, type: item.type })"
    @click:clear="emit('select', { prop: item.prop, value: null, type: item.type })"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { FilterOption, FilterSelection, SearchModel } from './ToolsSelectBar.vue'

const emit = defineEmits<{
  select: [data: FilterSelection]
}>()

const props = withDefaults(defineProps<{
  item: FilterOption
  modelValue?: SearchModel
}>(), {
  item: () => ({ type: 'select', prop: '', label: '', optional: [] }),
  modelValue: () => ({}),
})

const items = computed(() => props.item.optional || [])
const currentValue = computed(() => {
  const value = props.modelValue?.[props.item.prop] ?? null
  if (Array.isArray(value) || (value !== null && typeof value === 'object')) return null
  return value
})
</script>

<style scoped>
.select-filter {
  flex: 1 1 260px;
  min-width: 220px;
  max-width: 420px;
}
</style>
