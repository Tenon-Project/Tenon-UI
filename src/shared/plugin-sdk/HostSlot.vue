<script setup lang="ts">
import { markRaw, onMounted, ref, watch } from 'vue'
import { loadPluginVueComponent } from '@/scripts/plugins/runtimeLoader'
import { fetchSlotContributions, isReservedHostSlotId, type HostSlotContribution } from './hostSlotApi'

interface LoadedContribution {
  contribution: HostSlotContribution
  component: unknown
  key: string
}

const props = withDefaults(defineProps<{
  slotId: string
  props?: Record<string, unknown>
}>(), {
  props: () => ({}),
})

const loaded = ref<LoadedContribution[]>([])
const loading = ref(false)
const failed = ref<{ pluginId: string; componentPath: string; message: string }[]>([])

async function loadSlot() {
  loaded.value = []
  failed.value = []
  if (!props.slotId || !isReservedHostSlotId(props.slotId)) return

  loading.value = true
  try {
    const contributions = await fetchSlotContributions(props.slotId)
    const next: LoadedContribution[] = []
    for (const contribution of contributions) {
      try {
        const component = markRaw(
          await loadPluginVueComponent(contribution.plugin_id, contribution.component_path, contribution),
        )
        next.push({
          contribution,
          component,
          key: `${contribution.plugin_id}::${contribution.component_path}`,
        })
      } catch (error: any) {
        failed.value.push({
          pluginId: contribution.plugin_id,
          componentPath: contribution.component_path,
          message: error?.message || String(error),
        })
      }
    }
    loaded.value = next
  } finally {
    loading.value = false
  }
}

onMounted(loadSlot)
watch(() => props.slotId, loadSlot)

defineExpose({
  reload: loadSlot,
})
</script>

<template>
  <div class="host-slot" :data-slot-id="slotId">
    <component
      v-for="item in loaded"
      :key="item.key"
      :is="item.component"
      v-bind="props.props"
    />
    <slot v-if="loaded.length === 0 && !loading" name="empty" />
  </div>
</template>

<style scoped>
.host-slot {
  display: contents;
}
</style>
