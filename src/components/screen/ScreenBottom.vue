<template>
  <div class="screen-bottom-grid">
    <div class="grid-row" v-if="isAnyPanelVisible('host_status', 'cpu', 'alarm_trend', 'memory', 'network', 'average_load', 'disk')">
      <div v-if="isAnyPanelVisible('host_status')" class="grid-col">
        <ContentSheet :title="getPanelTitle('host_status', 'screen.modules.panels.hostStatus')" class="h-100">
          <component v-if="replacedPanels['host_status']" :is="getPluginComponent(replacedPanels['host_status'].id)" :top-data="topData" :bottom-data="bottomData" :time="time" :is-loading="isLoading" />
          <HostStatus v-else :data="data.host_status" />
        </ContentSheet>
      </div>
      <div v-if="isAnyPanelVisible('cpu', 'alarm_trend')" class="grid-col">
        <div class="col-stack">
          <ContentSheet v-if="!isPanelHidden('cpu')" :title="getPanelTitle('cpu', 'screen.modules.panels.cpu')" class="flex-grow-1">
            <Cpu :data="data.cpu || []"/>
          </ContentSheet>
          <ContentSheet v-if="!isPanelHidden('alarm_trend')" :title="getPanelTitle('alarm_trend', 'screen.modules.panels.alarmTrend')" class="flex-grow-1">
            <AlarmTrend :online-count="onLineCount" :data="data.alarm_trend || {}"/>
          </ContentSheet>
        </div>
      </div>
      <div v-if="isAnyPanelVisible('memory', 'network')" class="grid-col">
        <div class="col-stack">
          <ContentSheet v-if="!isPanelHidden('memory')" :title="getPanelTitle('memory', 'screen.modules.panels.memory')" class="flex-grow-1">
            <Memory :data="data.memory || []"/>
          </ContentSheet>
          <ContentSheet v-if="!isPanelHidden('network')" :title="getPanelTitle('network', 'screen.modules.panels.network')" class="flex-grow-1">
            <NetWork :data="data.network || []"/>
          </ContentSheet>
        </div>
      </div>
      <div v-if="isAnyPanelVisible('average_load', 'disk')" class="grid-col">
        <div class="col-stack">
          <ContentSheet v-if="!isPanelHidden('average_load')" :title="getPanelTitle('average_load', 'screen.modules.panels.averageLoad')" class="flex-grow-1">
            <AverageLoad :data="data.average_load || []"/>
          </ContentSheet>
          <ContentSheet v-if="!isPanelHidden('disk')" :title="getPanelTitle('disk', 'screen.modules.panels.disk')" class="flex-grow-1">
            <DiskStatus :data="data.disk || []"/>
          </ContentSheet>
        </div>
      </div>
    </div>

    <div class="grid-row" v-if="!isPanelHidden('cpu_trend') || !isPanelHidden('memory_trend') || !isPanelHidden('network_trend') || !isPanelHidden('disk_io_trend')">
      <div class="grid-col" v-if="!isPanelHidden('cpu_trend')">
        <ContentSheet :title="$t('screen.modules.panels.cpuTrend')" class="h-100">
          <TrendLine :data="trends.cpu_trend" unit="%" />
        </ContentSheet>
      </div>
      <div class="grid-col" v-if="!isPanelHidden('memory_trend')">
        <ContentSheet :title="$t('screen.modules.panels.memoryTrend')" class="h-100">
          <TrendLine :data="trends.memory_trend" value-format="bytes" />
        </ContentSheet>
      </div>
      <div class="grid-col" v-if="!isPanelHidden('network_trend')">
        <ContentSheet :title="$t('screen.modules.panels.networkTrend')" class="h-100">
          <TrendLine :data="trends.network_trend" unit="MB" />
        </ContentSheet>
      </div>
      <div class="grid-col" v-if="!isPanelHidden('disk_io_trend')">
        <ContentSheet :title="$t('screen.modules.panels.diskIoTrend')" class="h-100">
          <TrendLine :data="trends.disk_io_trend" unit="MB" />
        </ContentSheet>
      </div>
    </div>

    <div class="grid-row" v-if="!isPanelHidden('load_trend') || !isPanelHidden('events') || !isPanelHidden('audit') || !isPanelHidden('cluster') || !isPanelHidden('heatmap') || !isPanelHidden('arch')">
      <div class="grid-col" v-if="!isPanelHidden('load_trend') || !isPanelHidden('cluster')">
        <div class="col-stack">
          <ContentSheet v-if="!isPanelHidden('load_trend')" :title="$t('screen.modules.panels.loadTrend')" class="flex-grow-1">
            <TrendLine :data="trends.load_trend" unit="" />
          </ContentSheet>
          <ContentSheet v-if="!isPanelHidden('cluster')" :title="$t('screen.modules.panels.cluster')" class="flex-grow-1">
            <ClusterDist :data="extraData.cluster_distribution || []" />
          </ContentSheet>
        </div>
      </div>
      <div class="grid-col" v-if="!isPanelHidden('events') || !isPanelHidden('audit')">
        <div class="col-stack">
          <ContentSheet v-if="!isPanelHidden('events')" :title="$t('screen.modules.panels.events')" class="flex-grow-1">
            <EventStream :data="extraData.recent_events || []" />
          </ContentSheet>
          <ContentSheet v-if="!isPanelHidden('audit')" :title="$t('screen.modules.panels.audit')" class="flex-grow-1">
            <AuditStream :data="extraData.recent_audit || []" />
          </ContentSheet>
        </div>
      </div>
      <div class="grid-col" v-if="!isPanelHidden('heatmap') || !isPanelHidden('arch')">
        <div class="col-stack">
          <ContentSheet v-if="!isPanelHidden('heatmap')" :title="$t('screen.modules.panels.heatmap')" class="flex-grow-1">
            <AuditHeatmap :data="extraData.audit_heatmap || {}" />
          </ContentSheet>
          <ContentSheet v-if="!isPanelHidden('arch')" :title="$t('screen.modules.panels.arch')" class="flex-grow-1">
            <ArchDist :data="extraData.arch_distribution || []" />
          </ContentSheet>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ContentSheet from "@/components/screen/container/ContentSheet.vue"
import HostStatus from "@/components/screen/chart/HostStatus.vue"
import AverageLoad from "@/components/screen/chart/AverageLoad.vue"
import NetWork from "@/components/screen/chart/NetWork.vue"
import Memory from "@/components/screen/chart/Memory.vue"
import Cpu from "@/components/screen/chart/Cpu.vue"
import DiskStatus from "@/components/screen/chart/DiskStatus.vue"
import AlarmTrend from "@/components/screen/chart/AlarmTrend.vue"
import TrendLine from "@/components/screen/chart/TrendLine.vue"
import EventStream from "@/components/screen/chart/EventStream.vue"
import AuditStream from "@/components/screen/chart/AuditStream.vue"
import ClusterDist from "@/components/screen/chart/ClusterDist.vue"
import AuditHeatmap from "@/components/screen/chart/AuditHeatmap.vue"
import ArchDist from "@/components/screen/chart/ArchDist.vue"

const props = defineProps({
  data: { type: Object, required: true },
  extraData: { type: Object, default: () => ({}) },
  onLineCount: { type: Number, required: true, default: 0 },
  pluginHooks: { type: Object, default: () => ({ panels: { hidden: [], replaced: {}, added: [] }, stats: { hidden: [], added: [] } }) },
  loadedPluginComponents: { type: Object, default: () => ({}) },
  topData: { type: Object, default: () => ({}) },
  bottomData: { type: Object, default: () => ({}) },
  screenConfig: { type: Object, default: null },
  time: { type: String, default: '' },
  isLoading: { type: Boolean, default: false },
})

const { t } = useI18n()

const trends = computed(() => props.extraData?.trends || {})
const visiblePanels = computed(() => props.screenConfig?.panels || null)
const hiddenPanels = computed(() => new Set(props.pluginHooks.panels?.hidden || []))
const replacedPanels = computed(() => props.pluginHooks.panels?.replaced || {})
const isPanelHidden = (panelId: string) => {
  if (hiddenPanels.value.has(panelId)) return true
  if (visiblePanels.value && !visiblePanels.value.includes(panelId)) return true
  return false
}
const isAnyPanelVisible = (...panelIds: string[]) => panelIds.some(panelId => !isPanelHidden(panelId))
const getPanelTitle = (panelId: string, defaultTitleKey: string) => replacedPanels.value[panelId]?.title || t(defaultTitleKey)
const getPluginComponent = (panelId: string) => props.loadedPluginComponents[panelId] || null
</script>

<style scoped>
.screen-bottom-grid {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  gap: 10px;
  overflow: hidden;
}

.grid-row {
  display: flex;
  gap: 10px;
  flex: 1;
  min-height: 0;
}

.grid-col {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.col-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  min-height: 0;
}
</style>
