<script setup lang="ts">
import { markRaw, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { hasPermission } from '@/shared/session/user'
import { loadPluginVueComponent } from '@/scripts/plugins/runtimeLoader'
import { fetchSlotContributions, isReservedHostSlotId, type HostSlotContribution } from './hostSlotApi'
import { pluginRenderRevision } from './runtimeSync'

interface LoadedContribution {
  contribution: HostSlotContribution
  component: unknown
  key: string
}

const props = withDefaults(defineProps<{
  slotId: string
  props?: Record<string, unknown>
  contributions?: HostSlotContribution[]
  guardNavigation?: boolean
}>(), {
  props: () => ({}),
})

const loaded = shallowRef<LoadedContribution[]>([])
const trackedPluginIds = shallowRef<string[]>([])
const leaveGuards = new Map<string, () => Promise<boolean>>()
let requestVersion = 0
function registerLeaveGuard(key: string, guard: (() => Promise<boolean>) | null) {
  if (guard) leaveGuards.set(key, guard)
  else leaveGuards.delete(key)
}
async function canLeaveSection() {
  for (const guard of leaveGuards.values()) {
    if (!await guard()) return false
  }
  return true
}
function componentProps(item: LoadedContribution) {
  return props.guardNavigation
    ? { ...props.props, registerCanLeave: (guard: (() => Promise<boolean>) | null) => registerLeaveGuard(item.key, guard) }
    : props.props
}

const loading = ref(false)
const failed = ref<{ pluginId: string; componentPath: string; message: string }[]>([])

async function loadSlot() {
  const version = ++requestVersion
  loaded.value = []
  failed.value = []
  if (!props.slotId || !isReservedHostSlotId(props.slotId)) {
    trackedPluginIds.value = []
    return
  }

  loading.value = true
  try {
    const contributions = props.contributions ?? await fetchSlotContributions(props.slotId)
    if (version !== requestVersion) return
    const eligible = contributions.filter(contribution => contribution.slot_id === props.slotId && contribution.required_permissions.every(permission => hasPermission(permission)))
    trackedPluginIds.value = [...new Set(eligible.map(contribution => contribution.plugin_id))]
    const next: LoadedContribution[] = []
    for (const contribution of eligible) {
      try {
        const component = markRaw(
          await loadPluginVueComponent(contribution.plugin_id, contribution.component_path, contribution),
        )
        if (version !== requestVersion) return
        next.push({
          contribution,
          component,
          key: `${contribution.plugin_id}::${contribution.component_path}`,
        })
      } catch (error: any) {
        if (version !== requestVersion) return
        failed.value.push({
          pluginId: contribution.plugin_id,
          componentPath: contribution.component_path,
          message: error?.message || String(error),
        })
      }
    }
    if (version === requestVersion) loaded.value = next
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

onMounted(loadSlot)
watch(() => [props.slotId, props.contributions], loadSlot)
watch(
  () => trackedPluginIds.value.map(id => [id, pluginRenderRevision[id] || 0] as const),
  (next, prev) => {
    const previous = new Map(prev)
    if (next.some(([id, revision]) => previous.has(id) && previous.get(id) !== revision)) void loadSlot()
  },
)
onBeforeUnmount(() => { requestVersion++; leaveGuards.clear() })
defineExpose({ reload: loadSlot, canLeaveSection })
</script>

<template>
  <div class="host-slot" :data-slot-id="slotId">
    <component
      v-for="item in loaded"
      :key="item.key"
      :is="item.component"
      v-bind="componentProps(item)"
    />
    <slot v-if="loading" name="loading" />
    <slot v-else-if="failed.length" name="error" />
    <slot v-else-if="loaded.length === 0" name="empty" />
  </div>
</template>

<style scoped>
.host-slot {
  display: contents;
}
</style>
