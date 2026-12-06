<template>
  <div class="screen-content">
    <ScreenFrame>
      <ScreenGrid
        :screen-config="screenConfig"
        :top-data="topData"
        :bottom-data="bottomData"
        :extra-data="extraData"
        :plugin-hooks="pluginHooks"
        :loaded-plugin-components="loadedPluginComponents"
        :time="time"
        :is-loading="isLoading"
      />
    </ScreenFrame>
  </div>
</template>

<script setup lang="ts">
import ScreenFrame from "@/components/screen/ScreenFrame.vue";
import ScreenGrid from "@/components/screen/ScreenGrid.vue";

const props = defineProps({
  topData: {
    type: Object,
    required: true
  },
  bottomData: {
    type: Object,
    required: true
  },
  extraData: {
    type: Object,
    default: () => ({})
  },
  isLoading: {
    type: Boolean,
    required: true
  },
  onLineCount: {
    type: Number,
    required: true,
    default: 0
  },
  pluginHooks: {
    type: Object,
    default: () => ({
      panels: { hidden: [], replaced: {}, added: [] },
      stats: { hidden: [], added: [] },
    }),
  },
  loadedPluginComponents: {
    type: Object,
    default: () => ({}),
  },
  time: {
    type: String,
    default: '',
  },
  screenConfig: {
    type: Object,
    default: null,
  },
})
</script>

<style scoped>
.screen-content {
  position: relative;
  display: flex;
  flex: 1;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
</style>
