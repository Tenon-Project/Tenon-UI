<template>
  <v-chip-group
    :model-value="currentValue"
    selected-class="text-primary"
    :multiple="item.type === 'checkbox'"
  >
    <v-chip
      v-for="(op, index) in item.optional"
      :key="index"
      :value="op.value"
      class="filter-chip"
      size="small"
      variant="tonal"
      @click="emit('select', {prop:item.prop,value:op.value,type:item.type})"
    >{{ op.label }}
    </v-chip>
  </v-chip-group>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { FilterOption, FilterSelection, SearchModel } from "./ToolsSelectBar.vue";

const emit = defineEmits<{
  select: [data: FilterSelection]
}>()
const props = withDefaults(defineProps<{
  item: FilterOption
  modelValue?: SearchModel
}>(), {
  item: () => ({ type: 'radio', prop: '', label: '', optional: [] }),
  modelValue: () => ({}),
})

const currentValue = computed(() => props.modelValue?.[props.item.prop] ?? (props.item.type === 'checkbox' ? [] : null))
</script>


<style scoped>
.filter-chip {
  border-radius: var(--sm-radius, 8px) !important;
  font-weight: 600;
}

</style>
