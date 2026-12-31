<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import LogViewer from './LogViewer.vue'
import { createTextSnapshotSource } from './textSnapshotSource'
import type { HistoryStatus } from './types'

const props = withDefaults(defineProps<{
  resourceKey: string
  text: string
  snapshotVersion?: number
  stream?: string
  history: HistoryStatus
  followOnOpen?: boolean
  wrap?: boolean
}>(), {
  snapshotVersion: 0,
  stream: 'stdout',
  followOnOpen: true,
  wrap: false,
})

const revision = ref(0)
watch(() => [props.resourceKey, props.text, props.stream, props.snapshotVersion, props.history], () => {
  revision.value += 1
})

const viewerResourceKey = computed(() => JSON.stringify([props.resourceKey, revision.value]))
const source = computed(() => createTextSnapshotSource({
  executionId: props.resourceKey,
  stream: props.stream,
  epoch: viewerResourceKey.value,
  text: props.text,
  history: props.history,
}))
</script>

<template>
  <LogViewer
    :key="resourceKey"
    :resource-key="viewerResourceKey"
    :source="source"
    :streams="[]"
    :finished="true"
    :follow-on-open="followOnOpen"
    :wrap="wrap"
    :collapse-progress="false"
    :allow-copy="false"
    :allow-export="false"
  >
    <template #empty><slot name="empty" /></template>
  </LogViewer>
</template>
