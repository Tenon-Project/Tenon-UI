<script setup lang="ts">
import NodeSystemMaintenance from '@/components/nodeControl/nodeSystemMaintenance.vue'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'SystemMaintenancePanel' })

withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
})
</script>

<template>
  <node-system-maintenance
    :node-uuid="baseInfo?.node_uuid || nodeUuid"
    :online="online"
  />
</template>
