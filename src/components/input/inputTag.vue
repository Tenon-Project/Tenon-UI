<script setup lang="ts">
import { ref, watch } from 'vue'
import node_tags from '@/shared/api/node_tags'
import { debounce } from '@/scripts/utils/debounce'

const props = withDefaults(defineProps<{
  label: string
  value?: string[]
  density?: 'default' | 'comfortable' | 'compact'
  variant?: 'outlined' | 'filled' | 'underlined' | 'plain' | 'solo' | 'solo-inverted' | 'solo-filled'
  hideDetails?: boolean | 'auto'
}>(), {
  value: undefined,
  density: 'comfortable',
  variant: 'outlined',
  hideDetails: 'auto',
})

const emit = defineEmits<{
  (e: 'update', value: string[]): void
}>()

const select = ref<string[]>([])
const tags = ref<string[]>([])

const debouncedSearch = debounce((search: string) => {
  if (!search) return
  node_tags.search_tag(search).then(res => {
    const result = res.data?.tags
    if (!result) return
    tags.value = result
  }).catch((err) => { console.warn('搜索标签失败:', err) })
}, 300)

function removeTag(index: number) {
  select.value.splice(index, 1)
  emit('update', select.value)
}

function onInput(event: Event) {
  const target = event.target as HTMLInputElement
  debouncedSearch(target.value)
}

function onUpdate() {
  emit('update', select.value)
}

watch(() => props.value, (val) => {
  if (!val || val === select.value) return
  select.value = val
}, { immediate: true })
</script>

<template>
  <v-combobox
    multiple
    :density="density"
    :variant="variant"
    :hide-details="hideDetails"
    :label="label"
    v-model="select"
    :items="tags"
    @input="onInput"
    @update:model-value="onUpdate"
  >
    <template v-slot:selection="data">
      <v-chip
        class="ma-1"
        :key="data.item.value"
        :model-value="true"
        size="small"
        color="primary"
        @click:close="removeTag(data.index)"
        closable
      >
        {{ data.item.title }}
      </v-chip>
    </template>
  </v-combobox>
</template>
