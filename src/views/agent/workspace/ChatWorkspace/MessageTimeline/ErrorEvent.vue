<template>
  <article class="timeline-error-event">
    <v-icon icon="mdi-alert-circle-outline" />
    <div>
      <strong>{{ t('agent.workspace.timeline.running') }}</strong>
      <p>{{ event.message }}</p>
    </div>
  </article>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ErrorEvent } from '../../../types/events.ts'

defineProps<{ event: ErrorEvent }>()

const { t } = useI18n()
</script>

<style scoped>
.timeline-error-event {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 10px;
  padding: 10px 12px;
  border-left: 3px solid var(--agent-error);
  border-radius: var(--agent-radius);
  background: color-mix(in srgb, var(--agent-error) 8%, transparent);
  color: var(--agent-error);
}

.timeline-error-event strong {
  font-size: 13px;
  font-weight: 600;
}

.timeline-error-event p {
  margin: 3px 0 0;
  color: var(--agent-text);
  font-size: 13px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
</style>
