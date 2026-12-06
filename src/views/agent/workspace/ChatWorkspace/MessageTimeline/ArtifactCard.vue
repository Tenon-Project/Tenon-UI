<template>
  <article class="timeline-artifact-card">
    <v-icon icon="mdi-file-outline" />
    <div>
      <strong>{{ event.fileName }}</strong>
      <span>{{ event.mimeType || 'application/octet-stream' }} · {{ sizeLabel }}</span>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ArtifactEvent } from '../../../types/events.ts'

const props = defineProps<{ event: ArtifactEvent }>()
const sizeLabel = computed(() => `${Math.max(0, props.event.sizeBytes / 1024).toFixed(1)} KB`)
</script>

<style scoped>
.timeline-artifact-card {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr);
  gap: 9px;
  align-items: center;
  max-width: 520px;
  padding: 10px 12px;
  border: 1px solid var(--agent-border);
  border-radius: 8px;
  background: var(--agent-bg-raised);
}

.timeline-artifact-card div {
  display: grid;
  min-width: 0;
}

.timeline-artifact-card strong,
.timeline-artifact-card span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeline-artifact-card span {
  color: var(--agent-muted);
  font-size: 12px;
}
</style>
