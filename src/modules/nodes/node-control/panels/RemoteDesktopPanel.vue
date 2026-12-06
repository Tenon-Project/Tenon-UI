<template>
  <node-remote-desktop
    v-if="nodeUuid"
    :client="client"
    :node_uuid="nodeUuid"
    :online="online"
    :os="os"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import NodeRemoteDesktop from '@/components/nodeControl/nodeRemoteDesktop.vue'
import type { NodeControlPort } from '../api/NodeControlClient'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'RemoteDesktopPanel' })

const props = withDefaults(defineProps<{
  client: NodeControlPort
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
  os?: string
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
  os: '',
})

const nodeUuid = computed(() => props.nodeUuid || props.baseInfo?.node_uuid || '')
const os = computed(() => props.os || String(props.baseInfo?.node_system_info?.system_type || ''))
</script>
