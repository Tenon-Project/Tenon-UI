<template>
  <div class="guard-value-editor" :class="{ 'guard-value-editor--nested': depth > 0 }">
    <div class="d-flex align-center ga-2 mb-2">
      <v-select
        :model-value="valueType"
        :items="typeOptions"
        density="compact"
        variant="outlined"
        hide-details
        class="guard-value-editor__type"
        @update:model-value="changeType"
      />
      <v-btn
        v-if="depth > 0"
        icon="mdi-delete-outline"
        size="small"
        variant="text"
        color="error"
        :aria-label="t('guard.payload.remove')"
        @click="$emit('remove')"
      />
    </div>

    <template v-if="valueType === 'object'">
      <div v-if="objectEntries.length" class="d-flex flex-column ga-3">
        <div v-for="entry in objectEntries" :key="entry.key" class="guard-value-editor__row">
          <div class="guard-value-editor__key">
            <span class="text-caption text-medium-emphasis">{{ entry.key }}</span>
            <v-btn
              icon="mdi-close"
              size="x-small"
              variant="text"
              color="error"
              :aria-label="t('guard.payload.removeField', { key: entry.key })"
              @click="removeField(entry.key)"
            />
          </div>
          <GuardValueEditor
            :model-value="entry.value"
            :depth="depth + 1"
            @update:model-value="updateField(entry.key, $event)"
            @remove="removeField(entry.key)"
          />
        </div>
      </div>
      <div v-else class="text-caption text-medium-emphasis mb-2">{{ t('guard.payload.emptyObject') }}</div>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-plus" @click="openAddField">
        {{ t('guard.payload.addField') }}
      </v-btn>
    </template>

    <template v-else-if="valueType === 'array'">
      <div v-if="arrayValues.length" class="d-flex flex-column ga-3">
        <div v-for="(entry, index) in arrayValues" :key="index" class="guard-value-editor__row">
          <span class="text-caption text-medium-emphasis">{{ t('guard.payload.item', { index: index + 1 }) }}</span>
          <GuardValueEditor
            :model-value="entry"
            :depth="depth + 1"
            @update:model-value="updateItem(index, $event)"
            @remove="removeItem(index)"
          />
        </div>
      </div>
      <div v-else class="text-caption text-medium-emphasis mb-2">{{ t('guard.payload.emptyArray') }}</div>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-plus" @click="addItem">
        {{ t('guard.payload.addItem') }}
      </v-btn>
    </template>

    <template v-else-if="valueType === 'boolean'">
      <v-switch
        :model-value="Boolean(modelValue)"
        :label="t('guard.payload.booleanValue')"
        color="primary"
        density="compact"
        hide-details
        @update:model-value="$emit('update:modelValue', Boolean($event))"
      />
    </template>

    <template v-else-if="valueType === 'number'">
      <v-text-field
        :model-value="numberText"
        type="number"
        variant="outlined"
        density="compact"
        hide-details
        :label="t('guard.payload.numberValue')"
        @update:model-value="updateNumber"
      />
    </template>

    <template v-else-if="valueType === 'null'">
      <div class="text-caption text-medium-emphasis">{{ t('guard.payload.nullValue') }}</div>
    </template>

    <template v-else>
      <v-text-field
        :model-value="String(modelValue ?? '')"
        variant="outlined"
        density="compact"
        hide-details
        :label="t('guard.payload.stringValue')"
        @update:model-value="$emit('update:modelValue', String($event))"
      />
    </template>

    <v-dialog v-model="addFieldOpen" max-width="420">
      <v-card>
        <v-card-title>{{ t('guard.payload.addFieldTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="newFieldKey"
            :label="t('guard.payload.fieldKey')"
            variant="outlined"
            autofocus
            :error-messages="fieldError"
            @keyup.enter="confirmAddField"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="addFieldOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" :disabled="!newFieldKey.trim()" @click="confirmAddField">
            {{ t('common.actions.confirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

type JsonPrimitive = string | number | boolean | null
type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue }
type ValueType = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null'

const props = withDefaults(defineProps<{
  modelValue: JsonValue
  depth?: number
}>(), { depth: 0 })

const emit = defineEmits<{
  (event: 'update:modelValue', value: JsonValue): void
  (event: 'remove'): void
}>()

const { t } = useI18n()

const addFieldOpen = ref(false)
const newFieldKey = ref('')
const fieldError = ref('')

const typeOptions = computed(() => [
  { title: t('guard.payload.types.object'), value: 'object' },
  { title: t('guard.payload.types.array'), value: 'array' },
  { title: t('guard.payload.types.string'), value: 'string' },
  { title: t('guard.payload.types.number'), value: 'number' },
  { title: t('guard.payload.types.boolean'), value: 'boolean' },
  { title: t('guard.payload.types.null'), value: 'null' },
])

const valueType = computed<ValueType>(() => {
  const value: JsonValue = props.modelValue
  if (Array.isArray(value)) return 'array'
  if (value === null) return 'null'
  if (typeof value === 'object') return 'object'
  if (typeof value === 'boolean') return 'boolean'
  if (typeof value === 'number') return 'number'
  return 'string'
})

const objectEntries = computed<Array<{ key: string; value: JsonValue }>>(() => {
  if (valueType.value !== 'object') return []
  return Object.entries(props.modelValue as { [key: string]: JsonValue })
    .map(([key, value]) => ({ key, value }))
})

const arrayValues = computed<JsonValue[]>(() => (
  valueType.value === 'array' ? props.modelValue as JsonValue[] : []
))

const numberText = computed(() => {
  const value = props.modelValue
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '0'
})

function defaultValue(type: ValueType): JsonValue {
  if (type === 'object') return {}
  if (type === 'array') return []
  if (type === 'boolean') return false
  if (type === 'number') return 0
  if (type === 'null') return null
  return ''
}

function changeType(type: ValueType): void {
  if (type === valueType.value) return
  emit('update:modelValue', defaultValue(type))
}

function updateField(key: string, value: JsonValue): void {
  emit('update:modelValue', { ...(props.modelValue as { [key: string]: JsonValue }), [key]: value })
}

function removeField(key: string): void {
  const next = { ...(props.modelValue as { [key: string]: JsonValue }) }
  delete next[key]
  emit('update:modelValue', next)
}

function updateItem(index: number, value: JsonValue): void {
  const next = [...(props.modelValue as JsonValue[])]
  next[index] = value
  emit('update:modelValue', next)
}

function removeItem(index: number): void {
  const next = [...(props.modelValue as JsonValue[])]
  next.splice(index, 1)
  emit('update:modelValue', next)
}

function addItem(): void {
  emit('update:modelValue', [...(props.modelValue as JsonValue[]), ''])
}

function openAddField(): void {
  newFieldKey.value = ''
  fieldError.value = ''
  addFieldOpen.value = true
}

function confirmAddField(): void {
  const key = newFieldKey.value.trim()
  if (!key) return
  if (Object.prototype.hasOwnProperty.call(props.modelValue, key)) {
    fieldError.value = t('guard.payload.duplicateKey')
    return
  }
  emit('update:modelValue', { ...(props.modelValue as { [key: string]: JsonValue }), [key]: '' })
  addFieldOpen.value = false
}

function updateNumber(value: string): void {
  const parsed = Number(value)
  emit('update:modelValue', Number.isFinite(parsed) ? parsed : 0)
}
</script>

<style scoped>
.guard-value-editor {
  min-width: 0;
}

.guard-value-editor--nested {
  padding: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 8px;
}

.guard-value-editor__type {
  max-width: 160px;
}

.guard-value-editor__row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.guard-value-editor__key {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
</style>
