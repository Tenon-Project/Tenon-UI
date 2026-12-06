<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export type RuntimeParameterType = 'string' | 'int' | 'path' | 'bool' | 'choice'

export interface RuntimeParameterDefinition {
  name: string
  type: RuntimeParameterType
  required: boolean
  description: string
  default?: unknown
  choices?: string[]
}

const props = defineProps<{
  definitions: RuntimeParameterDefinition[]
  modelValue: Record<string, unknown>
  errors?: Record<string, string[]>
}>()
const { t } = useI18n()

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, unknown>]
  change: [name: string]
}>()

const fieldDefinitions = computed(() => props.definitions.filter(definition => definition.name))

function valueFor(name: string): unknown {
  return props.modelValue[name]
}

function selectValueFor(name: string): string | null {
  const value = valueFor(name)
  return typeof value === 'string' ? value : null
}

function updateValue(definition: RuntimeParameterDefinition, value: unknown): void {
  const next = { ...props.modelValue }
  if (definition.type === 'int' && value !== '' && value !== null && value !== undefined) {
    next[definition.name] = Number(value)
  } else {
    next[definition.name] = value
  }
  emit('update:modelValue', next)
  emit('change', definition.name)
}
</script>

<template>
  <section v-if="fieldDefinitions.length" class="runtime-parameters" :aria-label="t('playbook.run.variables')">
    <div
      v-for="definition in fieldDefinitions"
      :key="definition.name"
      class="runtime-parameters__field"
    >
      <v-switch
        v-if="definition.type === 'bool'"
        :model-value="Boolean(valueFor(definition.name))"
        color="primary"
        density="comfortable"
        hide-details="auto"
        :label="definition.name"
        :hint="definition.description || undefined"
        :error-messages="errors?.[definition.name] || []"
        @update:model-value="value => updateValue(definition, value)"
      />
      <v-select
        v-else-if="definition.type === 'choice'"
        :model-value="selectValueFor(definition.name)"
        :items="definition.choices || []"
        :label="definition.name"
        :required="definition.required"
        :hint="definition.description || undefined"
        :error-messages="errors?.[definition.name] || []"
        variant="outlined"
        density="comfortable"
        hide-details="auto"
        @update:model-value="value => updateValue(definition, value)"
      />
      <v-text-field
        v-else
        :model-value="valueFor(definition.name)"
        :type="definition.type === 'int' ? 'number' : 'text'"
        :label="definition.name"
        :required="definition.required"
        :hint="definition.description || undefined"
        :error-messages="errors?.[definition.name] || []"
        variant="outlined"
        density="comfortable"
        hide-details="auto"
        @update:model-value="value => updateValue(definition, value)"
      />
      <span v-if="definition.required && definition.type === 'bool'" class="runtime-parameters__required">{{ t('playbook.run.required') }}</span>
    </div>
  </section>
</template>

<style scoped>
.runtime-parameters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 8px 0 16px;
}

.runtime-parameters__field {
  position: relative;
  min-width: 0;
}

.runtime-parameters__required {
  position: absolute;
  top: -7px;
  right: 8px;
  z-index: 1;
  padding: 0 4px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-error));
  font-size: 11px;
  line-height: 14px;
}

@media (max-width: 600px) {
  .runtime-parameters {
    grid-template-columns: 1fr;
  }
}
</style>
