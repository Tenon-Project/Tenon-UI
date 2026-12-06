<script setup lang="ts">
import NodeInstallManager from '@/components/nodeControl/nodeInstallManager.vue'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'InstallPanel' })

withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
}>(), {
  baseInfo: null,
  nodeUuid: '',
})
</script>

<template>
  <node-install-manager
    :node-uuid="baseInfo?.node_uuid || nodeUuid"
    :node-base-info="baseInfo"
  />
</template>
