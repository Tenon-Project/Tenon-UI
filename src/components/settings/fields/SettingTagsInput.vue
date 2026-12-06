<script setup lang="ts">
/**
 * 标签 / 多值自动完成输入设置项（ui.component = "tags"）。
 *
 * 支持下拉自动完成、回车添加、粘贴自动按逗号/分号/换行拆分、自动去重与数量上限。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(defineProps<{
  modelValue?: string[] | string
  items?: Array<{ title: string; value: string | number | boolean } | string>
  disabled?: boolean
  loading?: boolean
  placeholder?: string
  maxItems?: number
  errorMessages?: string[]
}>(), {
  modelValue: () => [],
  items: () => [],
  disabled: false,
  loading: false,
  placeholder: '',
  maxItems: 0,
  errorMessages: () => [],
})

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
  'update:search': [value: string]
}>()

const { t } = useI18n()

const normalizedTags = computed<string[]>(() => {
  if (Array.isArray(props.modelValue)) {
    return props.modelValue.map((v) => String(v ?? '').trim()).filter(Boolean)
  }
  if (typeof props.modelValue === 'string' && props.modelValue.trim()) {
    return props.modelValue.split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean)
  }
  return []
})

const suggestionStrings = computed<string[]>(() => (
  props.items.map((item) => (typeof item === 'string' ? item : String(item.value ?? item.title ?? ''))).filter(Boolean)
))

function dedupeAndClamp(raw: unknown[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    const pieces = String(item ?? '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
    for (const piece of pieces) {
      if (seen.has(piece)) continue
      seen.add(piece)
      result.push(piece)
      if (props.maxItems > 0 && result.length >= props.maxItems) return result
    }
  }
  return result
}

function onUpdate(values: unknown) {
  const list = Array.isArray(values) ? values : (values ? [values] : [])
  emit('update:modelValue', dedupeAndClamp(list))
}

function onPaste(event: ClipboardEvent) {
  if (props.disabled) return
  const text = event.clipboardData?.getData('text') || ''
  if (!/[\n,;]/.test(text)) return
  event.preventDefault()
  const merged = dedupeAndClamp([...normalizedTags.value, text])
  emit('update:modelValue', merged)
}
</script>

<template>
  <v-combobox
    :model-value="normalizedTags"
    :items="suggestionStrings"
    :disabled="disabled"
    :loading="loading"
    :placeholder="placeholder || t('settings.fieldWidgets.tagsPlaceholder')"
    :error-messages="errorMessages"
    multiple
    chips
    closable-chips
    clearable
    variant="solo-filled"
    flat
    density="comfortable"
    hide-details="auto"
    class="custom-input rounded-lg"
    @update:model-value="onUpdate"
    @update:search="emit('update:search', String($event ?? ''))"
    @paste="onPaste"
  />
</template>
