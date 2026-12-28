<script setup lang="ts">
import { computed } from 'vue'
import NodeInstallManager from '@/components/nodeControl/nodeInstallManager.vue'
import { hasPermission } from '@/shared/session/user'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'InstallPanel' })

withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  online?: boolean
}>(), {
  baseInfo: null,
  nodeUuid: '',
  online: false,
})

const canEdit = computed(() => hasPermission('node.edit'))
const canViewCredentials = computed(() => hasPermission('node.credential.reset'))
</script>

<template>
  <node-install-manager
    :node-uuid="baseInfo?.node_uuid || nodeUuid"
    :base-info="baseInfo"
    :online="online"
    :can-edit="canEdit"
    :can-view-credentials="canViewCredentials"
  />
</template>
