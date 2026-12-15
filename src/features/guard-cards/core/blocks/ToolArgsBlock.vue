<template>
  <div
    class="gc-block gc-tool-args-block"
    data-test="block-tool-args"
    :data-collapsed="hasArgs && !expanded ? 'true' : 'false'"
  >
    <div class="gc-tool-args__header">
      <div class="gc-tool-args__identity">
        <strong class="gc-tool-args__title">{{ block.tool_title || block.tool_name }}</strong>
        <code v-if="block.tool_title && block.tool_title !== block.tool_name" class="gc-tool-args__name">
          {{ block.tool_name }}
        </code>
      </div>
      <button
        v-if="hasArgs"
        type="button"
        class="gc-tool-args__toggle"
        data-test="tool-args-toggle"
        @click="expanded = !expanded"
      >
        <v-icon :icon="expanded ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
        <span>{{ toggleLabel || (expanded ? t('guard.blocks.hideArgs') : t('guard.blocks.showArgs')) }}</span>
      </button>
    </div>

    <p v-if="block.rationale" class="gc-tool-args__rationale">
      <span class="gc-tool-args__rationale-label">{{ t('guard.blocks.rationale') }}:</span>
      {{ block.rationale }}
    </p>

    <div v-if="hasArgs && expanded" class="gc-tool-args__table-wrap">
      <table class="gc-tool-args__table">
        <thead>
          <tr>
            <th>{{ t('guard.blocks.keyColumn') }}</th>
            <th>{{ t('guard.blocks.valueColumn') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(arg, idx) in visibleArgs" :key="`${arg.key}-${idx}`" data-test="tool-arg-row">
            <td class="gc-tool-args__key" :title="arg.key">{{ resolveArgLabel(arg.key) }}</td>
            <td class="gc-tool-args__val">{{ arg.value }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'
import { GUARD_EXPAND_ALL_KEY } from '../expandSignal'

const props = withDefaults(defineProps<{
  block: Extract<GuardPreviewBlock, { type: 'tool_args' }>
  defaultExpanded?: boolean
  toggleLabel?: string
}>(), {
  defaultExpanded: true,
  toggleLabel: '',
})

const { t, te, tm, rt } = useI18n()
const expandSignal = inject(GUARD_EXPAND_ALL_KEY, null)
const expanded = ref(props.defaultExpanded)

if (expandSignal) {
  watch(expandSignal, (val) => {
    if (val > 0) expanded.value = true
  })
}

const visibleArgs = computed(() =>
  Array.isArray(props.block.args)
    ? props.block.args.filter((arg) => arg.redacted !== true)
    : [],
)

const hasArgs = computed(() => visibleArgs.value.length > 0)

function resolveArgLabel(key: string): string {
  if (!key) return ''
  if (typeof tm === 'function') {
    const map = tm('guard.argLabels') as Record<string, unknown> | undefined
    const entry = map?.[key]
    if (typeof entry === 'string' && entry) return entry
    if (entry && typeof rt === 'function') {
      const resolved = rt(entry as never)
      if (resolved) return resolved
    }
  }
  const fullKey = `guard.argLabels.${key}`
  if (typeof te === 'function' && te(fullKey)) {
    return t(fullKey)
  }
  return key
}
</script>

<style scoped>
.gc-tool-args-block {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.14);
  border-radius: 8px;
  overflow: hidden;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.35);
}

.gc-tool-args__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
}

.gc-tool-args__identity {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.gc-tool-args__title {
  font-size: 13px;
  font-weight: 700;
}

.gc-tool-args__name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface, 24 24 27), 0.08);
}

.gc-tool-args__toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: rgb(var(--v-theme-primary, 24 103 192));
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}

.gc-tool-args__rationale {
  margin: 0;
  padding: 0 12px 10px;
  font-size: 12px;
  opacity: 0.84;
}

.gc-tool-args__rationale-label {
  font-weight: 600;
}

.gc-tool-args__table-wrap {
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
  border-top: 1px solid rgba(var(--v-border-color, 24 24 27), 0.1);
}

.gc-tool-args__table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 12px;
}

.gc-tool-args__table th,
.gc-tool-args__table td {
  padding: 6px 12px;
  text-align: left;
  border-bottom: 1px solid rgba(var(--v-border-color, 24 24 27), 0.08);
}

.gc-tool-args__table tr:last-child td {
  border-bottom: 0;
}

.gc-tool-args__table th {
  font-size: 11px;
  font-weight: 700;
  opacity: 0.72;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.5);
}

.gc-tool-args__key {
  width: 32%;
  font-weight: 600;
  word-break: break-word;
}

.gc-tool-args__val {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  word-break: break-word;
  white-space: pre-wrap;
}
</style>
