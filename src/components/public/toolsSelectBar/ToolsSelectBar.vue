<template>
  <div class="toolsBar" :class="[barClass, { 'toolsBar--flat': surface === 'flat' }]">
    <v-btn
      v-if="!hideAddButton"
      :color="buttonColor"
      :variant="buttonVariant"
      prepend-icon="mdi-plus"
      class="tools-bar__add"
      @click="$emit('addButtonClick')"
    >
      {{ buttonLabel || $t('common.actions.add') }}
    </v-btn>
    <v-text-field
      :model-value="model.search"
      class="search"
      density="compact"
      :label="searchLabelMode === 'label' ? (searchLabel || $t('common.actions.search')) : undefined"
      :placeholder="searchLabelMode === 'placeholder' ? (searchLabel || $t('common.actions.search')) : undefined"
      :variant="searchVariant"
      single-line
      hide-details
      clearable
      @update:model-value="updateSearch"
      @click:clear="updateSearch('')"
    >
      <template v-if="filterPlacement === 'inside'" #append-inner>
        <v-btn
          :color="activeFilterCount ? 'primary' : undefined"
          :variant="activeFilterCount ? 'tonal' : 'text'"
          class="tools-bar__filter"
          prepend-icon="mdi-filter-variant"
          data-testid="tools-filter-button"
          :title="$t('common.filters.moreOptions')"
          @click="openMany"
        >
          <span class="tools-bar__filter-label">{{ filterLabel || $t('common.filters.conditions') }}</span>
          <v-badge
            v-if="activeFilterCount"
            :content="activeFilterCount"
            color="primary"
            inline
          />
        </v-btn>
      </template>
    </v-text-field>
    <v-btn
      v-if="filterPlacement === 'append'"
      :color="activeFilterCount ? 'primary' : undefined"
      :variant="activeFilterCount ? 'tonal' : 'outlined'"
      class="tools-bar__filter tools-bar__filter--append"
      prepend-icon="mdi-tune-variant"
      data-testid="tools-filter-button"
      :title="$t('common.filters.moreOptions')"
      @click="openMany"
    >
      <span class="tools-bar__filter-label">{{ filterLabel || $t('common.filters.conditions') }}</span>
      <v-badge
        v-if="activeFilterCount"
        :content="activeFilterCount"
        color="primary"
        inline
      />
    </v-btn>
    <slot name="append"></slot>
    <slot name="after"></slot>
  </div>
  <ManySelect
    :open="manyIsOpen"
    :model-value="model"
    :appearance="filterAppearance"
    :class="['tools-bar__many', panelClass]"
    @select="handleSelect"
    :options="options"
  />
</template>

<script setup lang="ts">
import {computed, nextTick, ref} from "vue";
import ManySelect from "@/components/public/toolsSelectBar/ManySelect.vue";
import type { PropType } from "vue";

type ButtonVariant = "flat" | "text" | "elevated" | "outlined" | "plain" | "tonal"
type FieldVariant = "outlined" | "plain" | "filled" | "solo" | "solo-filled" | "solo-inverted" | "underlined"
type FilterOptionType = 'radio' | 'checkbox' | 'select' | 'text' | 'date' | 'date-range'
type FilterPlacement = 'inside' | 'append'
type SearchLabelMode = 'label' | 'placeholder'
type ToolbarSurface = 'card' | 'flat'
type FilterAppearance = 'card' | 'inline'
export interface DateRangeValue {
  start: string
  end: string
}
export interface FilterOptionValue {
  label: string
  value: string | number | boolean
}
export interface FilterOption {
  prop: string
  label: string
  type: FilterOptionType
  optional?: FilterOptionValue[]
}
type FilterScalarValue = string | number | boolean
export interface FilterSelection {
  prop: string
  value: FilterScalarValue | string[] | number[] | DateRangeValue | null
  type: FilterOptionType
}
type FilterStoredValue = FilterScalarValue | Array<string | number | boolean> | DateRangeValue | null | undefined
export type SearchModel = Record<string, FilterStoredValue> & {
  search?: string
}

const model = defineModel<SearchModel>({default: () => ({})})
const emit = defineEmits<{
  addButtonClick: []
  'search:input': []
  'option:click': [data: FilterSelection]
}>()
const manyIsOpen = ref(false)
const props = defineProps({
  searchLabel: {
    type: String,
    default: ''
  },
  filterLabel: {
    type: String,
    default: ''
  },
  buttonLabel: {
    type: String,
    default: ''
  },
  options: {
    type: Array as PropType<FilterOption[]>,
    default: () => []
  },
  hideAddButton: {
    type: Boolean,
    default: false
  },
  barClass: {
    type: [String, Array, Object],
    default: ''
  },
  buttonVariant: {
    type: String as PropType<ButtonVariant>,
    default: 'elevated'
  },
  buttonColor: {
    type: String,
    default: 'success'
  },
  searchVariant: {
    type: String as PropType<FieldVariant>,
    default: 'solo-filled'
  },
  filterPlacement: {
    type: String as PropType<FilterPlacement>,
    default: 'inside'
  },
  searchLabelMode: {
    type: String as PropType<SearchLabelMode>,
    default: 'label'
  },
  panelClass: {
    type: [String, Array, Object],
    default: ''
  },
  surface: {
    type: String as PropType<ToolbarSurface>,
    default: 'card'
  },
  filterAppearance: {
    type: String as PropType<FilterAppearance>,
    default: 'card'
  }
})
const openMany = () => {
  manyIsOpen.value = !manyIsOpen.value
}

const updateModel = (nextModel: SearchModel) => {
  model.value = nextModel
}

const removeProp = (prop: string) => {
  const nextModel = { ...(model.value || {}) }
  delete nextModel[prop]
  updateModel(nextModel)
}

const setProp = (prop: string, value: FilterStoredValue) => {
  updateModel({ ...(model.value || {}), [prop]: value })
}

const emitAfterModelUpdate = async (eventName: 'search:input' | 'option:click', data?: FilterSelection) => {
  await nextTick()
  if (eventName === 'search:input') {
    emit('search:input')
    return
  }
  if (data) emit('option:click', data)
}

const updateSearch = (value: unknown) => {
  const text = String(value ?? '')
  if (text) {
    setProp('search', text)
  } else {
    removeProp('search')
  }
  void emitAfterModelUpdate('search:input')
}

const activeFilterCount = computed(() => {
  const editableProps = new Set(props.options.map(option => option.prop))
  return Object.entries(model.value || {}).filter(([key, value]) => {
    if (!editableProps.has(key)) return false
    if (Array.isArray(value)) return value.length > 0
    return value !== null && value !== undefined && value !== ''
  }).length
})

const handleSelect = (data: FilterSelection) => {
  const current = model.value[data.prop]
  switch (data.type) {
    case 'radio'://单选处理方式
      if (typeof data.value === 'object') return
      if (current === data.value) {
        removeProp(data.prop)
      } else {
        setProp(data.prop, data.value)
      }
      break
    case 'checkbox'://多选处理方式
      if (Array.isArray(data.value) || data.value === null || typeof data.value === 'object') return
      if (!Array.isArray(current)) {
        setProp(data.prop, [data.value])
      } else {
        let nextValue: Array<string | number | boolean>
        if (current.includes(data.value)) {
          nextValue = current.filter(item => item !== data.value)
        } else {
          nextValue = [...current, data.value]
        }
        if (nextValue.length === 0) {
          removeProp(data.prop)
        } else {
          setProp(data.prop, nextValue)
        }
      }
      break
    case 'select'://下拉单选处理方式
      if (data.value === null || data.value === undefined || data.value === '') {
        removeProp(data.prop)
      } else if (typeof data.value !== 'object') {
        setProp(data.prop, data.value)
      } else {
        removeProp(data.prop)
      }
      break
    case 'date'://日期处理方式
      setProp(data.prop, data.value)
      break
    case 'date-range'://日期范围处理方式
      if (data.value) {
        setProp(data.prop, data.value)
      } else {
        removeProp(data.prop)
      }
      break
    case 'text'://文本过滤
      {
        const text = String(data.value ?? '').trim()
        if (text) {
          setProp(data.prop, text)
        } else {
          removeProp(data.prop)
        }
      }
      break
  }

  void emitAfterModelUpdate('option:click', data)
}
</script>


<style scoped>
.tools-bar__add,
.tools-bar__filter {
  border-radius: var(--sm-radius, 8px) !important;
  letter-spacing: 0;
}

.tools-bar__add {
  min-height: 40px;
  font-weight: 700;
}

.tools-bar__filter {
  min-height: 34px;
  padding-inline: 10px;
}

.tools-bar__filter--append {
  min-height: 40px;
  flex: 0 0 auto;
}

.tools-bar__filter :deep(.v-badge__badge) {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  font-size: 11px;
}

.tools-bar__filter--append :deep(.v-badge__badge) {
  background: rgb(var(--v-theme-primary)) !important;
  color: rgb(var(--v-theme-on-primary)) !important;
}

@media screen and (max-width: 520px) {
  .tools-bar__filter {
    min-width: 34px;
    padding-inline: 6px;
  }

  .tools-bar__filter-label {
    display: none;
  }
}


</style>
