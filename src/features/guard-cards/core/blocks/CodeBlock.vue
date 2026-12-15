<template>
  <div class="gc-block gc-code-block" data-test="block-code">
    <div v-if="block.language || dangerSpans.length" class="gc-code-block__header">
      <span v-if="block.language" class="gc-code-block__lang">{{ block.language }}</span>
      <span v-if="dangerSpans.length" class="gc-code-block__danger-pill" data-test="code-danger-pill">
        <v-icon icon="mdi-alert-outline" size="14" />
        {{ t('guard.blocks.dangerHighlight') }} ({{ dangerSpans.length }})
      </span>
    </div>

    <pre class="gc-code-block__pre"><code><template v-for="(seg, idx) in segments" :key="idx"><mark
      v-if="seg.danger"
      class="gc-code-danger"
      :title="seg.reason"
      :aria-label="seg.reason"
      data-test="code-danger-span"
    >{{ seg.text }}</mark><span v-else>{{ seg.text }}</span></template></code></pre>

    <ul v-if="dangerReasons.length" class="gc-code-block__reasons" data-test="code-danger-reasons">
      <li v-for="(item, idx) in dangerReasons" :key="idx" class="gc-code-block__reason">
        <v-icon icon="mdi-alert-circle-outline" size="14" />
        <code>{{ item.snippet }}</code>
        <span>— {{ item.reason }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'

interface CodeSegment {
  text: string
  danger: boolean
  reason?: string
}

const props = defineProps<{
  block: Extract<GuardPreviewBlock, { type: 'code' }>
}>()

const { t } = useI18n()

const dangerSpans = computed(() =>
  Array.isArray(props.block.danger_spans) ? props.block.danger_spans : [],
)

/** 按起止偏移切分为纯文本片段，绝不使用 v-html 注入未转义内容。 */
const segments = computed<CodeSegment[]>(() => {
  const code = props.block.code || ''
  if (!code) return []
  const spans = dangerSpans.value
    .map((span) => ({
      start: Math.max(0, Math.min(code.length, Number(span.start) || 0)),
      end: Math.max(0, Math.min(code.length, Number(span.end) || 0)),
      reason: String(span.reason || ''),
    }))
    .filter((span) => span.end > span.start)
    .sort((a, b) => a.start - b.start || b.end - a.end)

  if (!spans.length) {
    return [{ text: code, danger: false }]
  }

  const out: CodeSegment[] = []
  let cursor = 0
  for (const span of spans) {
    if (span.end <= cursor) continue
    const start = Math.max(cursor, span.start)
    if (start > cursor) {
      out.push({ text: code.slice(cursor, start), danger: false })
    }
    out.push({
      text: code.slice(start, span.end),
      danger: true,
      reason: span.reason,
    })
    cursor = span.end
  }
  if (cursor < code.length) {
    out.push({ text: code.slice(cursor), danger: false })
  }
  return out
})

const dangerReasons = computed(() => {
  const code = props.block.code || ''
  return dangerSpans.value
    .map((span) => {
      const start = Math.max(0, Math.min(code.length, Number(span.start) || 0))
      const end = Math.max(start, Math.min(code.length, Number(span.end) || 0))
      return {
        snippet: code.slice(start, end),
        reason: String(span.reason || ''),
      }
    })
    .filter((item) => item.snippet && item.reason)
})
</script>

<style scoped>
.gc-code-block {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.14);
  border-radius: 8px;
  overflow: hidden;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.4);
}

.gc-code-block__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-border-color, 24 24 27), 0.1);
  font-size: 11px;
  font-weight: 600;
}

.gc-code-block__lang {
  text-transform: uppercase;
  letter-spacing: 0.04em;
  opacity: 0.72;
}

.gc-code-block__danger-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #dc2626;
}

:global(.v-theme--dark .gc-code-block__danger-pill) {
  color: #f87171;
}

.gc-code-block__pre {
  margin: 0;
  padding: 12px;
  overflow: auto;
  max-height: 260px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

.gc-code-danger {
  background: rgba(220, 38, 38, 0.18);
  color: #991b1b;
  border-bottom: 2px solid #dc2626;
  border-radius: 2px;
  padding: 0 2px;
}

:global(.v-theme--dark .gc-code-danger) {
  background: rgba(248, 113, 113, 0.24);
  color: #fecaca;
  border-bottom-color: #f87171;
}

.gc-code-block__reasons {
  list-style: none;
  margin: 0;
  padding: 8px 12px;
  border-top: 1px solid rgba(var(--v-border-color, 24 24 27), 0.1);
  display: grid;
  gap: 4px;
  background: rgba(220, 38, 38, 0.06);
}

.gc-code-block__reason {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #b91c1c;
}

:global(.v-theme--dark .gc-code-block__reason) {
  color: #fca5a5;
}

.gc-code-block__reason code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  padding: 1px 4px;
  border-radius: 4px;
  background: rgba(220, 38, 38, 0.12);
}
</style>
