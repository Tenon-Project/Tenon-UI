<script setup lang="ts">
/**
 * 可拖动排序列表设置项（ui.component = "sortable_list"）。
 *
 * 支持 HTML5 原生拖拽重排 + 键盘/点击上下移动按钮（兼顾无障碍与触屏），
 * 兼容纯字符串数组与 `{ value, label?, enabled? }` 对象数组，可选新增/删除/启停。
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export type SortableListEntry = string | { value: string; label?: string; enabled?: boolean }

const props = withDefaults(defineProps<{
  modelValue?: SortableListEntry[]
  disabled?: boolean
  allowAdd?: boolean
  allowRemove?: boolean
  allowToggle?: boolean
  addPlaceholder?: string
  emptyText?: string
  errorMessages?: string[]
}>(), {
  modelValue: () => [],
  disabled: false,
  allowAdd: true,
  allowRemove: true,
  allowToggle: false,
  addPlaceholder: '',
  emptyText: '',
  errorMessages: () => [],
})

const emit = defineEmits<{
  'update:modelValue': [value: SortableListEntry[]]
}>()

const { t } = useI18n()
const draftItem = ref('')
const dragIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)

const items = computed<SortableListEntry[]>(() => (Array.isArray(props.modelValue) ? props.modelValue : []))

function isObjectEntry(entry: SortableListEntry): entry is { value: string; label?: string; enabled?: boolean } {
  return Boolean(entry) && typeof entry === 'object'
}

function entryKey(entry: SortableListEntry, index: number): string {
  return `${isObjectEntry(entry) ? entry.value : String(entry)}::${index}`
}

function entryLabel(entry: SortableListEntry): string {
  if (isObjectEntry(entry)) return entry.label || entry.value
  return String(entry)
}

function entrySubLabel(entry: SortableListEntry): string {
  if (isObjectEntry(entry) && entry.label && entry.label !== entry.value) return entry.value
  return ''
}

function entryEnabled(entry: SortableListEntry): boolean {
  if (isObjectEntry(entry)) return entry.enabled !== false
  return true
}

function moveItem(fromIndex: number, toIndex: number) {
  if (props.disabled) return
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= items.value.length || toIndex >= items.value.length) return
  const next = [...items.value]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  emit('update:modelValue', next)
}

function onDragStart(index: number, event: DragEvent) {
  if (props.disabled) return
  dragIndex.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

function onDragOver(index: number, event: DragEvent) {
  if (props.disabled || dragIndex.value === null) return
  event.preventDefault()
  dragOverIndex.value = index
}

function onDrop(index: number, event: DragEvent) {
  event.preventDefault()
  if (props.disabled || dragIndex.value === null) return
  moveItem(dragIndex.value, index)
  dragIndex.value = null
  dragOverIndex.value = null
}

function onDragEnd() {
  dragIndex.value = null
  dragOverIndex.value = null
}

function addItem() {
  if (props.disabled || !props.allowAdd) return
  const value = draftItem.value.trim()
  if (!value) return
  const exists = items.value.some((item) => (isObjectEntry(item) ? item.value : String(item)) === value)
  if (exists) {
    draftItem.value = ''
    return
  }
  const usesObjects = items.value.some(isObjectEntry) || props.allowToggle
  const nextEntry: SortableListEntry = usesObjects ? { value, label: value, enabled: true } : value
  emit('update:modelValue', [...items.value, nextEntry])
  draftItem.value = ''
}

function removeItem(index: number) {
  if (props.disabled || !props.allowRemove) return
  const next = [...items.value]
  next.splice(index, 1)
  emit('update:modelValue', next)
}

function toggleItem(index: number, enabled: boolean | null) {
  if (props.disabled || !props.allowToggle) return
  const next = [...items.value]
  const current = next[index]
  const nextEnabled = Boolean(enabled)
  next[index] = isObjectEntry(current)
    ? { ...current, enabled: nextEnabled }
    : { value: String(current), label: String(current), enabled: nextEnabled }
  emit('update:modelValue', next)
}
</script>

<template>
  <div class="setting-sortable" :class="{ 'setting-sortable--error': errorMessages.length > 0 }">
    <div v-if="items.length === 0" class="setting-sortable__empty">
      <v-icon icon="mdi-drag-horizontal-variant" size="16" />
      <span>{{ emptyText || t('settings.fieldWidgets.sortableEmpty') }}</span>
    </div>

    <ul v-else class="setting-sortable__list" role="list">
      <li
        v-for="(entry, index) in items"
        :key="entryKey(entry, index)"
        class="setting-sortable__item"
        :class="{
          'setting-sortable__item--dragging': dragIndex === index,
          'setting-sortable__item--over': dragOverIndex === index && dragIndex !== index,
          'setting-sortable__item--disabled': !entryEnabled(entry),
        }"
        :draggable="!disabled"
        @dragstart="onDragStart(index, $event)"
        @dragover="onDragOver(index, $event)"
        @drop="onDrop(index, $event)"
        @dragend="onDragEnd"
      >
        <span class="setting-sortable__handle" :title="t('settings.fieldWidgets.dragToReorder')">
          <v-icon icon="mdi-drag-vertical" size="18" />
        </span>
        <span class="setting-sortable__index">{{ index + 1 }}</span>

        <v-switch
          v-if="allowToggle"
          :model-value="entryEnabled(entry)"
          :disabled="disabled"
          color="primary"
          density="compact"
          hide-details
          inset
          class="setting-sortable__toggle"
          @update:model-value="toggleItem(index, $event)"
        />

        <div class="setting-sortable__content">
          <span class="setting-sortable__label">{{ entryLabel(entry) }}</span>
          <span v-if="entrySubLabel(entry)" class="setting-sortable__sub">{{ entrySubLabel(entry) }}</span>
        </div>

        <div class="setting-sortable__controls">
          <v-btn
            icon="mdi-arrow-up"
            size="x-small"
            variant="text"
            :disabled="disabled || index === 0"
            :title="t('settings.fieldWidgets.moveUp')"
            @click="moveItem(index, index - 1)"
          />
          <v-btn
            icon="mdi-arrow-down"
            size="x-small"
            variant="text"
            :disabled="disabled || index === items.length - 1"
            :title="t('settings.fieldWidgets.moveDown')"
            @click="moveItem(index, index + 1)"
          />
          <v-btn
            v-if="allowRemove"
            icon="mdi-close"
            size="x-small"
            variant="text"
            color="error"
            :disabled="disabled"
            :title="t('common.actions.delete')"
            @click="removeItem(index)"
          />
        </div>
      </li>
    </ul>

    <div v-if="allowAdd && !disabled" class="setting-sortable__add">
      <v-text-field
        v-model="draftItem"
        variant="outlined"
        density="compact"
        hide-details
        :placeholder="addPlaceholder || t('settings.fieldWidgets.addItemPlaceholder')"
        @keydown.enter.prevent="addItem"
      />
      <v-btn
        size="small"
        variant="tonal"
        color="primary"
        prepend-icon="mdi-plus"
        :disabled="!draftItem.trim()"
        @click="addItem"
      >
        {{ t('settings.fieldWidgets.addItem') }}
      </v-btn>
    </div>

    <div v-if="errorMessages.length" class="setting-sortable__error">
      {{ errorMessages[0] }}
    </div>
  </div>
</template>

<style scoped>
.setting-sortable {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.16));
  border-radius: var(--sm-radius, 8px);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.setting-sortable--error {
  border-color: rgb(var(--v-theme-error));
}

.setting-sortable__empty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 4px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 13px;
}

.setting-sortable__list {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.setting-sortable__item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 6px;
  background: rgb(var(--v-theme-surface));
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.setting-sortable__item--dragging {
  opacity: 0.45;
}

.setting-sortable__item--over {
  border-color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.08);
}

.setting-sortable__item--disabled .setting-sortable__label {
  opacity: 0.5;
  text-decoration: line-through;
}

.setting-sortable__handle {
  display: inline-flex;
  align-items: center;
  color: rgba(var(--v-theme-on-surface), 0.45);
  cursor: grab;
}

.setting-sortable__handle:active {
  cursor: grabbing;
}

.setting-sortable__index {
  min-width: 18px;
  color: rgba(var(--v-theme-on-surface), 0.48);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  text-align: center;
}

.setting-sortable__toggle {
  flex: 0 0 auto;
}

.setting-sortable__content {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
}

.setting-sortable__label {
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.setting-sortable__sub {
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
}

.setting-sortable__controls {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
}

.setting-sortable__add {
  display: flex;
  align-items: center;
  gap: 8px;
}

.setting-sortable__error {
  color: rgb(var(--v-theme-error));
  font-size: 12px;
}
</style>
