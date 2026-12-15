<template>
  <div class="gc-block gc-plan-block" data-test="block-plan">
    <div v-if="block.strategy" class="gc-plan-block__header">
      <span class="gc-plan-block__strategy">{{ t('guard.blocks.strategy') }}: {{ resolveStrategy(block.strategy) }}</span>
    </div>

    <ol class="gc-plan-timeline">
      <li v-for="(step, idx) in block.steps" :key="idx" class="gc-plan-step" data-test="plan-step">
        <div class="gc-plan-step__marker">{{ idx + 1 }}</div>
        <div class="gc-plan-step__body">
          <div class="gc-plan-step__top">
            <strong class="gc-plan-step__label">{{ step.label }}</strong>
            <span v-if="step.batch !== null && step.batch !== undefined" class="gc-plan-step__tag">
              {{ t('guard.blocks.batch', { batch: step.batch }) }}
            </span>
            <span v-if="step.at" class="gc-plan-step__time">{{ step.at }}</span>
          </div>
          <p v-if="step.detail" class="gc-plan-step__detail">{{ step.detail }}</p>
        </div>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'

defineProps<{
  block: Extract<GuardPreviewBlock, { type: 'plan' }>
}>()

const { t, locale, te, tm, rt } = useI18n()

function lookupLocaleEntry(namespace: string, key: string): string {
  if (!key) return ''
  if (typeof tm === 'function') {
    const map = tm(namespace) as Record<string, unknown> | undefined
    const entry = map?.[key] ?? map?.[key.toLowerCase()]
    if (typeof entry === 'string' && entry) return entry
    if (entry && typeof rt === 'function') {
      const resolved = rt(entry as never)
      if (resolved) return resolved
    }
  }
  const fullKey = `${namespace}.${key}`
  if (typeof te === 'function' && te(fullKey)) return t(fullKey)
  return ''
}

function localizeBaseStrategy(rawName: string): string {
  const trimmed = rawName.trim()
  if (!trimmed) return ''
  const lower = trimmed.toLowerCase()
  const candidates = [trimmed, lower, lower.replace(/-/g, '_')]
  for (const candidate of candidates) {
    const label = lookupLocaleEntry('guard.planStrategies', candidate)
    if (label) return label
  }
  return trimmed
}

function formatStrategyParam(pairRaw: string): string {
  const pair = pairRaw.trim()
  const eqIndex = pair.indexOf('=')
  if (eqIndex < 0) return pair
  const rawKey = pair.slice(0, eqIndex).trim()
  const rawVal = pair.slice(eqIndex + 1).trim()
  const lowerKey = rawKey.toLowerCase()
  const label =
    lookupLocaleEntry('guard.planStrategyParams', rawKey)
    || lookupLocaleEntry('guard.planStrategyParams', lowerKey.replace(/-/g, '_'))
    || rawKey
  const lowerVal = rawVal.toLowerCase()
  const localizedVal =
    lowerVal === 'true'
      ? lookupLocaleEntry('guard.planStrategyParams', 'boolTrue') || rawVal
      : lowerVal === 'false'
        ? lookupLocaleEntry('guard.planStrategyParams', 'boolFalse') || rawVal
        : rawVal
  const isCjk = String(locale.value || '').startsWith('zh') || String(locale.value || '').startsWith('ja')
  return isCjk ? `${label} ${localizedVal}` : `${label}: ${localizedVal}`
}

function resolveStrategy(raw: string): string {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  const lower = trimmed.toLowerCase()
  for (const [prefix, key] of [
    ['cron:', 'cronPrefix'],
    ['interval:', 'intervalPrefix'],
  ] as const) {
    if (lower.startsWith(prefix)) {
      const expr = trimmed.slice(prefix.length).trim()
      const label = lookupLocaleEntry('guard.planStrategies', key) || prefix.slice(0, -1)
      return expr ? `${label}: ${expr}` : label
    }
  }
  const match = trimmed.match(/^([^(]+?)\s*\(([^)]+)\)$/)
  if (match) {
    const baseName = localizeBaseStrategy(match[1])
    const params = match[2]
      .split(',')
      .map(formatStrategyParam)
      .filter(Boolean)
    if (params.length > 0) {
      const isCjk = String(locale.value || '').startsWith('zh') || String(locale.value || '').startsWith('ja')
      return isCjk ? `${baseName}（${params.join('，')}）` : `${baseName} (${params.join(', ')})`
    }
    return baseName
  }
  return localizeBaseStrategy(trimmed)
}
</script>

<style scoped>
.gc-plan-block {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.14);
  border-radius: 8px;
  padding: 12px;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.35);
}

.gc-plan-block__header {
  margin-bottom: 10px;
}

.gc-plan-block__strategy {
  display: inline-block;
  max-width: 100%;
  overflow-wrap: anywhere;
  font-size: 12px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(var(--v-theme-primary, 24 103 192), 0.12);
  color: rgb(var(--v-theme-primary, 24 103 192));
}

.gc-plan-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
}

.gc-plan-step {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
  min-width: 0;
}

.gc-plan-step__marker {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  background: rgba(var(--v-theme-primary, 24 103 192), 0.14);
  color: rgb(var(--v-theme-primary, 24 103 192));
}

.gc-plan-step__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2px;
  min-width: 0;
}

.gc-plan-step__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.gc-plan-step__tag {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface, 24 24 27), 0.08);
}

.gc-plan-step__time {
  font-size: 12px;
  opacity: 0.68;
}

.gc-plan-step__detail {
  margin: 0;
  font-size: 12px;
  opacity: 0.78;
}
</style>
