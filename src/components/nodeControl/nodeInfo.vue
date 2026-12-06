<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import format from "@/scripts/utils/format"
import { displayBrowserDateTime } from '@/shared/time/datetime'

const { t } = useI18n()

const props = defineProps<{
  node_base_info: any
}>()

const baseItems = computed(() => {
  const items = [
    { label: t('node.control.info.nodeName'), value: props.node_base_info.node_name },
    { label: t('node.control.info.nodeUuid'), value: props.node_base_info.node_uuid, mono: true },
  ]
  if (props.node_base_info.node_group) {
    items.push({ label: t('node.control.info.group'), value: props.node_base_info.node_group })
  }
  if (props.node_base_info.node_description) {
    items.push({ label: t('node.control.info.description'), value: props.node_base_info.node_description })
  }
  return items
})

const systemItems = computed(() => {
  const systemInfo = props.node_base_info.node_system_info
  if (!systemInfo) return []
  return [
    { label: t('node.control.info.hostname'), value: systemInfo.hostname },
    { label: t('node.control.info.osType'), value: systemInfo.system_type },
    { label: t('node.control.info.osVersion'), value: systemInfo.system_build_version ? `${systemInfo.system_version} (Build:${systemInfo.system_build_version})` : systemInfo.system_version },
    { label: t('node.control.info.architecture'), value: systemInfo.cpu_architecture },
    { label: t('node.control.info.bootTime'), value: displayBrowserDateTime(systemInfo.system_boot_time) },
    { label: t('node.control.info.coreCount'), value: systemInfo.core_count },
    { label: t('node.control.info.threadCount'), value: systemInfo.processor_count },
    { label: t('node.control.info.memory'), value: format.formatBytes(systemInfo.memory_total) },
    { label: t('node.control.info.swap'), value: format.formatBytes(systemInfo.swap_total) },
  ]
})
</script>

<template>
  <div class="node-info">
    <div class="node-info__grid">
      <div
        v-for="item in baseItems"
        :key="item.label"
        class="node-info__item"
      >
        <span>{{ item.label }}</span>
        <strong :class="{ 'node-info__mono': item.mono }">{{ item.value || "--" }}</strong>
      </div>
    </div>

    <div v-if="node_base_info.node_tags.length !== 0" class="node-info__tags">
      <span>{{ $t('node.control.info.tags') }}</span>
      <div>
        <v-chip v-for="tag in node_base_info.node_tags" :key="tag" color="secondary" size="x-small">{{ tag }}</v-chip>
      </div>
    </div>

    <div id="system_info" class="node-info__grid node-info__grid--system" v-if="node_base_info.node_system_info">
      <div
        v-for="item in systemItems"
        :key="item.label"
        class="node-info__item"
      >
        <span>{{ item.label }}</span>
        <strong>{{ item.value || "--" }}</strong>
      </div>
    </div>
  </div>
</template>

<style scoped>
.node-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.node-info__grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0;
}

.node-info__grid--system {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(var(--v-border-color), 0.08);
}

.node-info__item {
  display: grid;
  grid-template-columns: minmax(82px, 0.34fr) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 7px 0;
}

.node-info__item:not(:last-child) {
  border-bottom: 1px solid rgba(var(--v-border-color), 0.06);
}

.node-info__item span,
.node-info__tags > span {
  color: rgba(var(--v-theme-on-surface), 0.52);
  font-size: 12px;
  line-height: 1.45;
}

.node-info__item strong {
  min-width: 0;
  overflow-wrap: anywhere;
  color: rgba(var(--v-theme-on-surface), 0.86);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.45;
}

.node-info__mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}

.node-info__tags {
  display: grid;
  grid-template-columns: minmax(82px, 0.34fr) minmax(0, 1fr);
  gap: 12px;
  padding: 7px 0;
}

.node-info__tags > div {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

</style>
