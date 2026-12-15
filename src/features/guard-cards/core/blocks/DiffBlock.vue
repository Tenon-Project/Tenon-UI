<template>
  <div class="gc-block gc-diff-block" data-test="block-diff">
    <div class="gc-diff-list" role="region" :aria-label="`${t('guard.blocks.diffBefore')} / ${t('guard.blocks.diffAfter')}`">
      <div
        v-for="(line, idx) in diffLines"
        :key="idx"
        class="gc-diff-line"
        :class="`gc-diff-line--${line.type}`"
        :data-test="`diff-line-${line.type}`"
      >
        <span class="gc-diff-line__prefix" aria-hidden="true">{{ line.prefix }}</span>
        <code class="gc-diff-line__text">{{ line.text || ' ' }}</code>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'

interface DiffLine {
  type: 'context' | 'removed' | 'added'
  prefix: ' ' | '-' | '+'
  text: string
}

const props = defineProps<{
  block: Extract<GuardPreviewBlock, { type: 'diff' }>
}>()

const { t } = useI18n()

function splitLines(raw: string): string[] {
  if (!raw) return []
  return raw.split(/\r?\n/)
}

function buildUnifiedLines(beforeText: string, afterText: string): DiffLine[] {
  const before = splitLines(beforeText)
  const after = splitLines(afterText)
  const m = before.length
  const n = after.length

  if (m === 0 && n === 0) return []
  if (m * n > 250000) {
    return [
      ...before.map((text): DiffLine => ({ type: 'removed', prefix: '-', text })),
      ...after.map((text): DiffLine => ({ type: 'added', prefix: '+', text })),
    ]
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (before[i] === after[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1])
      }
    }
  }

  const lines: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (before[i] === after[j]) {
      lines.push({ type: 'context', prefix: ' ', text: before[i] })
      i += 1
      j += 1
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'removed', prefix: '-', text: before[i] })
      i += 1
    } else {
      lines.push({ type: 'added', prefix: '+', text: after[j] })
      j += 1
    }
  }
  while (i < m) {
    lines.push({ type: 'removed', prefix: '-', text: before[i] })
    i += 1
  }
  while (j < n) {
    lines.push({ type: 'added', prefix: '+', text: after[j] })
    j += 1
  }
  return lines
}

const diffLines = computed(() => buildUnifiedLines(props.block.before || '', props.block.after || ''))
</script>

<style scoped>
.gc-diff-block {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.14);
  border-radius: 8px;
  overflow: hidden;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.35);
}

.gc-diff-list {
  max-height: 280px;
  overflow: auto;
  padding: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
}

.gc-diff-line {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 6px;
  padding: 3px 10px;
  min-width: 0;
}

.gc-diff-line:first-child {
  padding-top: 6px;
}

.gc-diff-line:last-child {
  padding-bottom: 6px;
}

.gc-diff-line--removed {
  background: rgba(220, 38, 38, 0.1);
  color: #991b1b;
}

.gc-diff-line--added {
  background: rgba(22, 163, 74, 0.1);
  color: #166534;
}

:global(.v-theme--dark .gc-diff-line--removed) {
  background: rgba(248, 113, 113, 0.16);
  color: #fecaca;
}

:global(.v-theme--dark .gc-diff-line--added) {
  background: rgba(74, 222, 128, 0.16);
  color: #bbf7d0;
}

.gc-diff-line__prefix {
  user-select: none;
  font-weight: 700;
  opacity: 0.78;
}

.gc-diff-line__text {
  min-width: 0;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  font-family: inherit;
}
</style>
