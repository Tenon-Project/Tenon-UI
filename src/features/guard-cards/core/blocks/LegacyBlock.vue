<template>
  <div class="gc-block gc-legacy-block" :data-test="`block-${block.type}`">
    <p v-if="block.type === 'summary'" class="gc-legacy-summary">{{ block.text }}</p>

    <div v-else-if="block.type === 'resources'" class="gc-legacy-resources">
      <div class="gc-legacy-resources__kind">{{ block.kind }}</div>
      <div class="gc-legacy-resources__items">
        <span v-for="(item, idx) in block.items" :key="`${item}-${idx}`" class="gc-legacy-chip">
          {{ item }}
        </span>
      </div>
    </div>

    <div v-else-if="block.type === 'dry_run'" class="gc-legacy-dry-run">
      <div v-if="!block.ok" class="gc-legacy-dry-run__status is-fail">
        <v-icon icon="mdi-close-circle-outline" size="16" />
        <span>{{ t('guard.blocks.dryRunFailed') }}</span>
      </div>
      <pre class="gc-legacy-dry-run__output"><code>{{ block.output }}</code></pre>
    </div>

    <div v-else-if="block.type === 'risk'" class="gc-legacy-risk" :class="`risk-${block.risk}`">
      <v-icon icon="mdi-alert-outline" size="18" />
      <span>{{ block.message }}</span>
    </div>

    <div v-else-if="block.type === 'link'" class="gc-legacy-link">
      <a
        v-if="safeLinkUrl"
        :href="safeLinkUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="gc-legacy-link__anchor"
        data-test="legacy-link-anchor"
      >
        <v-icon icon="mdi-open-in-new" size="15" />
        <span>{{ block.label }}</span>
      </a>
      <span v-else class="gc-legacy-link__blocked" data-test="legacy-link-blocked">
        <v-icon icon="mdi-link-off" size="15" />
        <span>{{ block.label }}</span>
        <small>({{ t('guard.blocks.blockedLink') }})</small>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'

type LegacyGuardPreviewBlock = Extract<
  GuardPreviewBlock,
  { type: 'summary' | 'resources' | 'dry_run' | 'risk' | 'link' }
>

const props = defineProps<{
  block: LegacyGuardPreviewBlock
}>()

const { t } = useI18n()

function sanitizeUrl(raw: string): string | null {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return null
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href
    }
    return null
  } catch {
    return null
  }
}

const safeLinkUrl = computed(() => {
  if (props.block.type !== 'link') return null
  return sanitizeUrl(props.block.url)
})
</script>

<style scoped>
.gc-legacy-block {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.14);
  border-radius: 8px;
  padding: 10px 12px;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.35);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.gc-legacy-summary {
  margin: 0;
  line-height: 1.5;
}

.gc-legacy-resources__kind {
  font-size: 12px;
  font-weight: 700;
  opacity: 0.75;
  margin-bottom: 6px;
}

.gc-legacy-resources__items {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.gc-legacy-chip {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  background: rgba(var(--v-theme-on-surface, 24 24 27), 0.08);
}

.gc-legacy-dry-run__status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  margin-bottom: 8px;
}

.gc-legacy-dry-run__status.is-ok {
  color: #16a34a;
}

.gc-legacy-dry-run__status.is-fail {
  color: #dc2626;
}

.gc-legacy-dry-run__output {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(var(--v-theme-surface, 255 255 255), 0.72);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}

:global(.v-theme--dark .gc-legacy-dry-run__output) {
  background: rgba(255, 255, 255, 0.04);
}

.gc-legacy-risk {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}

.gc-legacy-risk.risk-3,
.gc-legacy-risk.risk-4 {
  color: #dc2626;
}

:global(.v-theme--dark .gc-legacy-risk.risk-3),
:global(.v-theme--dark .gc-legacy-risk.risk-4) {
  color: #f87171;
}

.gc-legacy-link__anchor {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: rgb(var(--v-theme-primary, 24 103 192));
  text-decoration: none;
  font-weight: 600;
}

.gc-legacy-link__anchor:hover {
  text-decoration: underline;
}

.gc-legacy-link__blocked {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  opacity: 0.72;
}
</style>
