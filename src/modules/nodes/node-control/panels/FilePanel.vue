<template>
  <node-file-manager
    v-if="nodeUuid"
    :client="client"
    :node_uuid="nodeUuid"
    :online="online"
    :initial-path="initialPath"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import NodeFileManager from '@/components/nodeControl/nodeFileManager.vue'
import type { NodeControlPort } from '../api/NodeControlClient'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'FilePanel' })

const props = withDefaults(defineProps<{
  client: NodeControlPort
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
  initialPath?: string | string[]
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
  initialPath: '',
})

const nodeUuid = computed(() => props.nodeUuid || props.baseInfo?.node_uuid || '')
</script>
