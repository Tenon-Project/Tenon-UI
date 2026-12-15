<template>
  <div class="many" ref="manyRef">
    <component
      :is="panelTag"
      v-if="options?.length"
      :class="['many-card', { 'many-card--inline': appearance === 'inline' }]"
      :elevation="appearance === 'card' ? 0 : undefined"
    >
      <component :is="bodyTag" class="many-card__body">
        <div :class="['row', `row--${item.type}`]" v-for="(item, index) in options" :key="index">
          <div
            class="row-left">
            <span>{{ item.label }}</span>
          </div>
          <div class="row-right">
            <v-text-field
              v-if="item.type === 'text'"
              :model-value="textValue(item.prop)"
              :placeholder="item.label"
              class="many-text-field"
              clearable
              density="compact"
              hide-details
              variant="outlined"
              @click:clear="emitText(item, '')"
              @update:model-value="value => emitText(item, value)"
            />
            <ChipSelect
              v-if="item.type === 'radio' || item.type === 'checkbox'"
              :item="item"
              :model-value="modelValue"
              @select="args => emit('select', args)"
            />
            <SelectFilter
              v-if="item.type === 'select'"
              :item="item"
              :model-value="modelValue"
              @select="args => emit('select', args)"
            />
            <TimeRange
              v-if="item.type === 'date-range'"
              :model-value="dateRangeValue(item.prop)"
              @input="data => emit('select', {prop:item.prop,value:data,type:item.type})"
            />
          </div>
        </div>
      </component>
    </component>
  </div>
</template>

<script setup lang="ts">

import {computed, onMounted, ref, watch} from "vue";
import ChipSelect from "@/components/public/toolsSelectBar/ChipSelect.vue";
import SelectFilter from "@/components/public/toolsSelectBar/SelectFilter.vue";
import TimeRange from "@/components/public/toolsSelectBar/TimeRange.vue";
import type {
  DateRangeValue,
  FilterOption,
  FilterSelection,
  SearchModel,
} from "./ToolsSelectBar.vue";

const emit = defineEmits<{
  select: [data: FilterSelection]
}>()
const manyRef = ref<HTMLElement | null>(null)
const props = withDefaults(defineProps<{
  open?: boolean
  options?: FilterOption[]
  modelValue?: SearchModel
  appearance?: 'card' | 'inline'
}>(), {
  open: false,
  options: () => [],
  modelValue: () => ({}),
  appearance: 'card',
})

const panelTag = computed(() => props.appearance === 'inline' ? 'section' : 'v-card')
const bodyTag = computed(() => props.appearance === 'inline' ? 'div' : 'v-card-text')

const dateRangeValue = (prop: string): DateRangeValue | null => {
  const value = props.modelValue?.[prop]
  if (!value || Array.isArray(value) || typeof value !== 'object') return null
  return {
    start: String(value.start || ''),
    end: String(value.end || ''),
  }
}

const textValue = (prop: string): string => {
  const value = props.modelValue?.[prop]
  if (value === null || value === undefined) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return ''
}

const emitText = (item: FilterOption, value: unknown) => {
  emit('select', {
    prop: item.prop,
    value: value === null || value === undefined ? '' : String(value),
    type: item.type,
  })
}

onMounted(() => {
  const el = manyRef.value
  if (!el) return
  el.style.height = props.open ? 'auto' : '0px'
})

watch(() => props.open, n => {
  const el = manyRef.value
  if (!el) return
  if (n) {
    el.style.height = 'auto'
    const {height} = el.getBoundingClientRect()
    el.style.height = '0px'
    el.style.transition = 'height .2s ease'
    el.offsetHeight;
    el.style.height = `${height}px`
  } else {
    el.style.height = '0px'
  }
})
</script>


<style scoped>
.many {
  display: block;
  width: 100%;
  height: 0;
  overflow: hidden;
  transition:
    opacity var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)),
    transform var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.many-card {
  margin-top: 8px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 8px) !important;
  background: rgb(var(--v-theme-surface));
}

.many-card__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px !important;
}

.many-card--inline {
  margin-top: 8px;
  border: 0;
  border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 0 !important;
  background: transparent;
}

.many-card--inline .many-card__body {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 10px 20px;
  padding: 10px 0 0 !important;
}

.many-card--inline .row {
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 8px;
}

.many-card--inline .row--date-range {
  grid-column: 1 / -1;
  width: min(640px, 100%);
}

.many-card--inline .row-left {
  font-size: 12px;
  text-align: left;
  white-space: nowrap;
}

.many-card--inline .row-right {
  align-items: center;
}

.row {
  display: grid;
  grid-template-columns: 116px minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  width: 100%;
}

.row-left {
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.35;
  text-align: right;
}

.row-right {
  display: flex;
  flex-wrap: wrap;
  min-width: 0;
}

.many-text-field {
  flex: 1 1 260px;
  min-width: 220px;
  max-width: 360px;
}

.many.audit-filter-panel {
  margin-top: 16px;
}

.many.audit-filter-panel .many-card {
  margin-top: 0;
  border-color: rgba(var(--v-border-color), 0.16);
  background: rgba(var(--v-theme-surface), 0.88);
}

.many.audit-filter-panel .many-card__body {
  gap: 14px;
  padding: 16px 20px !important;
}

.many.audit-filter-panel .row {
  grid-template-columns: 160px minmax(0, 1fr);
  gap: 20px;
}

.many.audit-filter-panel .row-left {
  text-align: left;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 15px;
}

.many.audit-filter-panel .row-right {
  align-items: center;
}

.many.audit-filter-panel .many-text-field,
.many.audit-filter-panel :deep(.select-filter) {
  flex: 1 1 auto;
  min-width: 0;
  max-width: none;
}

@media screen and (max-width: 730px) {
  .row {
    grid-template-columns: 1fr;
    gap: 6px;
  }

  .row-left {
    text-align: left;
  }

  .many.audit-filter-panel .many-card__body {
    padding: 14px !important;
  }

  .many.audit-filter-panel .row {
    grid-template-columns: 1fr;
    gap: 8px;
  }

  .many-card--inline .many-card__body {
    grid-template-columns: 1fr;
  }

  .many-card--inline .row,
  .many-card--inline .row--date-range {
    grid-column: auto;
    width: 100%;
  }
}
</style>
