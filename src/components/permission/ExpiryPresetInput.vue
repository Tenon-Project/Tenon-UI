<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(defineProps<{
  modelValue: string
  label?: string
  disabled?: boolean
  density?: 'default' | 'comfortable' | 'compact'
}>(), {
  label: '',
  disabled: false,
  density: 'compact',
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const { t } = useI18n()

const presets = computed(() => [
  { key: 'permanent', label: t('permissionManagement.permanent'), hours: 0 },
  { key: '1h', label: t('permissionManagement.expiryPresets.oneHour'), hours: 1 },
  { key: '24h', label: t('permissionManagement.expiryPresets.oneDay'), hours: 24 },
  { key: '7d', label: t('permissionManagement.expiryPresets.sevenDays'), hours: 24 * 7 },
  { key: '30d', label: t('permissionManagement.expiryPresets.thirtyDays'), hours: 24 * 30 },
])

function toLocalDateTimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function applyPreset(hours: number): void {
  if (props.disabled) return
  if (hours <= 0) {
    emit('update:modelValue', '')
    return
  }
  const target = new Date(Date.now() + hours * 3600 * 1000)
  emit('update:modelValue', toLocalDateTimeValue(target))
}
</script>

<template>
  <div class="expiry-preset-input">
    <v-text-field
      :model-value="modelValue"
      type="datetime-local"
      :label="label || t('permissionManagement.fields.expiresAt')"
      :disabled="disabled"
      :density="density"
      variant="outlined"
      clearable
      hide-details
      @update:model-value="(val) => emit('update:modelValue', String(val || ''))"
    />
    <div class="expiry-preset-input__chips">
      <v-chip
        v-for="preset in presets"
        :key="preset.key"
        size="x-small"
        :variant="(preset.hours === 0 && !modelValue) ? 'flat' : 'tonal'"
        :color="(preset.hours === 0 && !modelValue) ? 'primary' : undefined"
        :disabled="disabled"
        @click="applyPreset(preset.hours)"
      >
        {{ preset.label }}
      </v-chip>
    </div>
  </div>
</template>

<style scoped>
.expiry-preset-input {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.expiry-preset-input__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
