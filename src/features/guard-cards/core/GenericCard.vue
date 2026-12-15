<template>
  <div class="gc-generic-card" data-test="generic-guard-card">
    <BlockRenderer v-if="blocks.length" :blocks="blocks" />
    <div v-else class="gc-generic-card__empty" data-test="generic-empty">
      {{ t('guard.blocks.noPreviewBlocks') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'
import BlockRenderer from './blocks/BlockRenderer.vue'

defineProps<{
  blocks: GuardPreviewBlock[]
}>()

const { t } = useI18n()
</script>

<style scoped>
.gc-generic-card {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-generic-card__empty {
  padding: 12px;
  border: 1px dashed rgba(var(--v-border-color, 24 24 27), 0.2);
  border-radius: 8px;
  font-size: 13px;
  opacity: 0.72;
  text-align: center;
}
</style>
