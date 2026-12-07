<template>
  <node-performance-record :client="client" :node_uuid="activeNodeUuid" :has-accelerators="hasAccelerators" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import NodePerformanceRecord from '@/components/nodeControl/nodePerformanceRecord.vue'
import type { NodeControlPort } from '../api/NodeControlClient'
import type { NodeControlBaseInfo } from '../protocol'

// 宿主会向所有面板统一透传 base-info / node-uuid / online 等节点上下文，
// 这类属性只对概览类面板有意义。本面板不消费它们，且根节点是
// NodePerformanceRecord 的多个 fragment 根，无法继承透传属性，
// 显式关闭继承避免 Vue 反复告警。
defineOptions({ name: 'PerformancePanel', inheritAttrs: false })

const props = withDefaults(defineProps<{
  client?: NodeControlPort
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  usageData?: unknown
}>(), {
  baseInfo: null,
  nodeUuid: '',
})

const activeNodeUuid = computed(() => props.nodeUuid || props.baseInfo?.node_uuid || '')

const hasAccelerators = computed(() => {
  const data = props.usageData
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  const accelerators = (data as Record<string, unknown>).accelerators
  return Array.isArray(accelerators) && accelerators.length > 0
})
</script>
