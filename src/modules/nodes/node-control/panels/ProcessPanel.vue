<script setup lang="ts">
import ProcessList from '@/components/nodeControl/processList.vue'
import type { NodeControlPort } from '../api/NodeControlClient'

defineOptions({ name: 'ProcessPanel' })

withDefaults(defineProps<{
  client: NodeControlPort
  online?: boolean
}>(), {
  online: false,
})
</script>

<template>
  <process-list :client="client" :online="online" />
</template>
