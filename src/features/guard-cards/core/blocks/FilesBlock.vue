<template>
  <div class="gc-block gc-files-block" data-test="block-files">
    <ul class="gc-files-list">
      <li v-for="(file, idx) in block.items" :key="`${file.name}-${idx}`" class="gc-files-item" data-test="file-item">
        <div class="gc-files-item__main">
          <v-icon icon="mdi-file-outline" size="16" />
          <span class="gc-files-item__name">{{ file.name }}</span>
          <span v-if="file.size !== undefined" class="gc-files-item__size">{{ formatSize(file.size) }}</span>
          <span v-if="file.overwrite" class="gc-files-item__overwrite" data-test="file-overwrite-badge">
            <v-icon icon="mdi-alert-outline" size="13" />
            {{ t('guard.blocks.overwriteWarning') }}
          </span>
        </div>
        <div v-if="file.dest_path || file.sha256_short" class="gc-files-item__meta">
          <code v-if="file.dest_path" class="gc-files-item__dest">{{ file.dest_path }}</code>
          <code v-if="file.sha256_short" class="gc-files-item__hash">sha256:{{ file.sha256_short }}</code>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'

defineProps<{
  block: Extract<GuardPreviewBlock, { type: 'files' }>
}>()

const { t } = useI18n()

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let idx = 0
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024
    idx += 1
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${units[idx]}`
}
</script>

<style scoped>
.gc-files-block {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.14);
  border-radius: 8px;
  padding: 12px;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.35);
}

.gc-files-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  min-width: 0;
}

.gc-files-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(var(--v-theme-surface, 255 255 255), 0.72);
}

:global(.v-theme--dark .gc-files-item) {
  background: rgba(255, 255, 255, 0.04);
}

.gc-files-item__main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 13px;
}

.gc-files-item__name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.gc-files-item__size {
  font-size: 12px;
  opacity: 0.7;
}

.gc-files-item__overwrite {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(217, 119, 6, 0.15);
  color: #b45309;
}

:global(.v-theme--dark .gc-files-item__overwrite) {
  color: #fbbf24;
}

.gc-files-item__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 12px;
  opacity: 0.78;
}

.gc-files-item__dest,
.gc-files-item__hash {
  max-width: 100%;
  overflow-wrap: anywhere;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
}
</style>
