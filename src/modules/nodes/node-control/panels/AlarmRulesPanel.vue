<script setup lang="ts">
import NodeAlarmSetting from '@/components/nodeControl/nodeAlarmSetting.vue'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'AlarmRulesPanel' })

withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
}>(), {
  baseInfo: null,
  nodeUuid: '',
})
</script>

<template>
  <div class="alarm-rules-panel">
    <v-alert v-if="!baseInfo?.node_group" type="warning" variant="tonal">
      {{ $t('node.control.messages.noGroupWarning') }}
    </v-alert>
    <node-alarm-setting :node_uuid="baseInfo?.node_uuid || nodeUuid" />
  </div>
</template>

<style scoped>
.alarm-rules-panel {
  display: grid;
  gap: 16px;
}
</style>
