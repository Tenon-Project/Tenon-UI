<script setup lang="ts">
import NodeEvent from '@/components/nodeControl/nodeEvent.vue'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'EventPanel' })

withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
}>(), {
  baseInfo: null,
  nodeUuid: '',
})
</script>

<template>
  <node-event :node_uuid="baseInfo?.node_uuid || nodeUuid" />
</template>
