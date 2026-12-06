<script setup lang="ts">
import { computed } from 'vue'
import PowerActionApprovalToolCard from './PowerActionApprovalToolCard.vue'

type ToolCardData = Record<string, any>

const props = defineProps<{ tool: ToolCardData }>()
const emit = defineEmits<{ action: [payload: Record<string, any>] }>()

function record(value: unknown): Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, any>
    : {}
}

const normalizedTool = computed(() => {
  const invocation = record(props.tool.args)
  const result = record(props.tool.resultRecord)
  const operationId = String(invocation.operation_id || result.operation_id || '')
  const argumentsValue = record(invocation.arguments)
  const operationArguments = Object.keys(argumentsValue).length ? argumentsValue : invocation

  return {
    ...props.tool,
    key: operationId,
    name: operationId,
    icon: operationId === 'shutdown_node' ? 'mdi-power-off' : 'mdi-power',
    args: operationArguments,
    resultRecord: result,
  }
})
</script>

<template>
  <PowerActionApprovalToolCard :tool="normalizedTool" @action="emit('action', $event)" />
</template>
