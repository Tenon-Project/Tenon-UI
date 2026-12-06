<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = defineProps<{
  value: number
  errorMessages?: string[]
}>()

const emit = defineEmits<{
  (e: 'update', value: number): void
}>()

const methodItems = computed(() => [
  { key: t('node.security.methods.subnet'), value: 1 },
  { key: t('node.security.methods.ip'), value: 2 }
])
</script>

<template>
  <v-select
    :label="$t('node.security.method')"
    :model-value="value"
    :items="methodItems"
    item-title="key"
    item-value="value"
    :error-messages="props.errorMessages || []"
    @update:model-value="val => emit('update', val)"
  />
</template>
