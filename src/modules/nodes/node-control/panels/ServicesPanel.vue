<script setup lang="ts">
import NodeSystemManagement from '@/components/nodeControl/nodeSystemManagement.vue'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'ServicesPanel' })

withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
  systemManagementEvent?: Record<string, unknown> | null
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
})
</script>

<template>
  <node-system-management
    domain="service"
    :node-uuid="baseInfo?.node_uuid || nodeUuid"
    :online="online"
    :operation-event="systemManagementEvent"
  />
</template>
