<script setup lang="ts">
import { computed } from 'vue'
import { themePreference } from '@/shared/theme/preference'

const props = withDefaults(defineProps<{
  name: string
  width?: number
}>(), { width: 184 })

const source = computed(() => {
  const mode = themePreference.resolved.value
  const name = /^[a-z][a-z0-9-]*$/.test(props.name) ? props.name : 'no-data'
  return `${import.meta.env.BASE_URL}illustrations/${mode}/${name}.svg`
})
</script>

<template>
  <img class="state-illustration" :src="source" :width="width" :height="width * 0.75" alt="" aria-hidden="true" draggable="false" />
</template>

<style scoped>
.state-illustration {
  display: block;
  max-width: min(100%, 56vw);
  height: auto;
  object-fit: contain;
  flex-shrink: 0;
  margin-inline: auto;
  pointer-events: none;
}
</style>
