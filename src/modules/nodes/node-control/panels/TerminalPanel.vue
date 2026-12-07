<script setup lang="ts">
import { computed } from 'vue'

import NodeTerminal from '@/components/nodeControl/nodeTerminal.vue'
import type { NodeControlPort } from '../api/NodeControlClient'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'TerminalPanel' })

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

const activeNodeUuid = computed(() => props.baseInfo?.node_uuid || props.nodeUuid)
const os = computed(() => String(props.baseInfo?.node_system_info?.system_type || ''))
</script>

<template>
  <node-terminal
    :client="client"
    :node_uuid="activeNodeUuid"
    :online="online"
    :os="os"
  />
</template>
