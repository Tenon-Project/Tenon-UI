<script setup lang="ts">
import { computed } from 'vue'
import ProcessList from '@/components/nodeControl/processList.vue'
import type { NodeControlPort } from '../api/NodeControlClient'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'ProcessPanel' })

const props = withDefaults(defineProps<{
  client?: NodeControlPort
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
})

const activeNodeUuid = computed(() => props.nodeUuid || props.baseInfo?.node_uuid || '')
</script>

<template>
  <process-list :client="client" :node_uuid="activeNodeUuid" :online="online" />
</template>
