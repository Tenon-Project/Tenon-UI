<template>
  <div class="gc-block gc-kv-block" data-test="block-kv">
    <table class="gc-kv-table">
      <thead>
        <tr>
          <th>{{ t('guard.blocks.keyColumn') }}</th>
          <th>{{ t('guard.blocks.valueColumn') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="([key, val], idx) in block.items" :key="`${key}-${idx}`" data-test="kv-row">
          <td class="gc-kv-table__key">{{ resolveKvKey(key) }}</td>
          <td class="gc-kv-table__value">
            <span :class="{ 'is-redacted': isRedacted(key) }">{{ resolveKvValue(val) }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'

const props = defineProps<{
  block: Extract<GuardPreviewBlock, { type: 'key_values' }>
}>()

const { t, te, tm, rt } = useI18n()

const redactedSet = computed(() => new Set(props.block.redacted_keys || []))

function isRedacted(key: string): boolean {
  return redactedSet.value.has(key)
}

function resolveFromMap(ns: string, raw: string): string {
  const key = String(raw || '')
  const trimmed = key.trim()
  if (!trimmed) return key
  if (typeof tm === 'function') {
    const map = tm(ns) as Record<string, unknown> | undefined
    const entry = map?.[trimmed] ?? map?.[trimmed.toLowerCase()]
    if (typeof entry === 'string' && entry) return entry
    if (entry && typeof rt === 'function') {
      const resolved = rt(entry as never)
      if (resolved) return resolved
    }
  }
  const fullKey = `${ns}.${trimmed}`
  if (typeof te === 'function' && te(fullKey)) return t(fullKey)
  return key
}

function resolveKvKey(key: string): string {
  return resolveFromMap('guard.argLabels', key)
}

function resolveKvValue(val: string): string {
  return resolveFromMap('guard.kvValues', val)
}
</script>

<style scoped>
.gc-kv-block {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.14);
  border-radius: 8px;
  overflow-x: auto;
  overflow-y: hidden;
}

.gc-kv-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 13px;
}

.gc-kv-table th,
.gc-kv-table td {
  padding: 7px 10px;
  text-align: left;
  border-bottom: 1px solid rgba(var(--v-border-color, 24 24 27), 0.1);
}

.gc-kv-table tr:last-child td {
  border-bottom: 0;
}

.gc-kv-table th {
  font-size: 11px;
  font-weight: 700;
  opacity: 0.72;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.55);
}

.gc-kv-table__key {
  width: 34%;
  font-weight: 600;
  word-break: break-word;
}

.gc-kv-table__value {
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
}

.gc-kv-table__value .is-redacted {
  opacity: 0.65;
  font-style: italic;
}
</style>
