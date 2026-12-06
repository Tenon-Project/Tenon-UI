<template>
  <div
    class="screen-grid"
    :style="{
      gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
      gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      gap: `${gridGap}px`,
    }"
  >
    <div
      v-for="module in modules"
      :key="module.id"
      class="screen-grid-item"
      :style="moduleStyle(module)"
    >
      <ScreenModule
        :module="module"
        :top-data="topData"
        :bottom-data="bottomData"
        :extra-data="extraData"
        :plugin-hooks="pluginHooks"
        :loaded-plugin-components="loadedPluginComponents"
        :time="time"
        :is-loading="isLoading"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ScreenModule from "@/components/screen/ScreenModule.vue"
import { SCREEN_GRID_COLUMNS, SCREEN_GRID_ROWS, SCREEN_GRID_GAP, normalizeScreenLayout, sortModules } from "@/scripts/screen/screenLayout"
import type { ScreenModule as ScreenLayoutModule } from "@/scripts/screen/screenLayout"

const props = defineProps({
  screenConfig: { type: Object, default: null },
  topData: { type: Object, default: () => ({}) },
  bottomData: { type: Object, default: () => ({}) },
  extraData: { type: Object, default: () => ({}) },
  pluginHooks: { type: Object, default: () => ({ panels: { hidden: [], replaced: {}, added: [] }, stats: { hidden: [], added: [] } }) },
  loadedPluginComponents: { type: Object, default: () => ({}) },
  time: { type: String, default: '' },
  isLoading: { type: Boolean, default: false },
})

const normalizedLayout = computed(() => normalizeScreenLayout(props.screenConfig || {}))
const columns = computed(() => normalizedLayout.value.columns || SCREEN_GRID_COLUMNS)
const rows = computed(() => normalizedLayout.value.rows || SCREEN_GRID_ROWS)
const gridGap = SCREEN_GRID_GAP
const hiddenPanels = computed(() => new Set(props.pluginHooks.panels?.hidden || []))
const hiddenStats = computed(() => new Set(props.pluginHooks.stats?.hidden || []))
const modules = computed<ScreenLayoutModule[]>(() => sortModules(normalizedLayout.value.modules).filter(module => {
  if (module.type === 'stat') return !hiddenStats.value.has(module.key)
  return !hiddenPanels.value.has(module.key)
}))

const moduleStyle = (module: ScreenLayoutModule) => ({
  gridColumn: `${module.x + 1} / span ${module.w}`,
  gridRow: `${module.y + 1} / span ${module.h}`,
})
</script>

<style scoped>
.screen-grid {
  display: grid;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.screen-grid-item {
  min-width: 0;
  min-height: 0;
}
</style>
