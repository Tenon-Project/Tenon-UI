<template>
  <node-docker-manager
    v-if="nodeUuid"
    :client="client"
    :node_uuid="nodeUuid"
    :online="online"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import NodeDockerManager from '@/components/nodeControl/nodeDockerManager.vue'
import type { NodeControlPort } from '../api/NodeControlClient'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'DockerPanel' })

const props = withDefaults(defineProps<{
  client: NodeControlPort
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
})

const nodeUuid = computed(() => props.nodeUuid || props.baseInfo?.node_uuid || '')
</script>
