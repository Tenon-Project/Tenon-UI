<template>
  <v-menu
    v-if="shouldShow"
    location="top end"
    content-class="context-capacity-overlay"
    z-index="3600"
    :close-on-content-click="false"
  >
    <template #activator="{ props: menuProps }">
      <v-btn
        v-bind="menuProps"
        class="context-capacity"
        :class="{ 'is-warning': level === 'warning', 'is-danger': level === 'critical' }"
        data-test="context-capacity-trigger"
        icon
        variant="text"
        size="small"
        :aria-label="t('agent.workspace.capacity.open')"
      >
        <span class="context-capacity__ring" :style="ringStyle" />
      </v-btn>
    </template>

    <div class="context-capacity-popover" data-test="context-capacity-popover">
      <div class="context-capacity-popover__row">
        <strong>{{ t('agent.workspace.capacity.title') }}</strong>
        <span>{{ compactNumber(currentTokens) }}/{{ compactNumber(windowTokens) }}（{{ percentText(usageRatio) }}）</span>
      </div>
      <div class="context-capacity-popover__bar">
        <span :style="{ width: `${Math.min(100, Math.max(3, usageRatio * 100))}%` }" />
      </div>
      <ul class="context-capacity-popover__breakdown">
        <li v-for="item in breakdownRows" :key="item.key" :data-test="`context-capacity-row-${item.key}`">
          <i :style="{ background: item.color }" />
          <span>{{ item.label }}</span>
          <strong>{{ percentText(item.ratio) }}</strong>
        </li>
      </ul>
      <div v-if="status?.compacted" class="context-capacity-popover__hint">
        {{ t('agent.workspace.capacity.compressed', {
          compressed: status.summarized_messages || 0,
          retained: status.retained_messages || 0,
          percent: percentText(retentionRatio),
        }) }}
      </div>
      <div v-if="canCompact" class="context-capacity-popover__actions">
        <v-btn
          class="context-capacity-popover__compact"
          data-test="context-capacity-compact"
          variant="text"
          density="comfortable"
          size="small"
          :loading="compacting"
          @click="$emit('compact')"
        >
          {{ t('agent.workspace.capacity.compactNow') }}
        </v-btn>
      </div>
    </div>
  </v-menu>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AgentContextBreakdownItem, AgentContextStatus } from '../../../types/session.ts'

const props = withDefaults(defineProps<{
  status?: AgentContextStatus | null
  /** 是否展示「立即压缩」入口（用量接近上限且不在生成中时）。 */
  canCompact?: boolean
  /** 压缩请求进行中。 */
  compacting?: boolean
}>(), {
  status: null,
  canCompact: false,
  compacting: false,
})

defineEmits<{ compact: [] }>()

const { t, locale } = useI18n()
/** 中文使用「万」进制，其它语言使用 k/M 进制。 */
const useWanUnits = computed(() => String(locale.value || '').toLowerCase().startsWith('zh'))

const currentTokens = computed(() => Number(props.status?.current_tokens || props.status?.after_tokens || 0))
const windowTokens = computed(() => Number(props.status?.window_tokens || 1))
const usageRatio = computed(() => Math.max(0, Math.min(1, Number(props.status?.usage_ratio || currentTokens.value / windowTokens.value || 0))))
const shouldShow = computed(() => Boolean(props.status?.needs_compaction || props.status?.compacted || usageRatio.value >= 0.5))
/** 告警级别以服务端判定为准；旧数据没有 level 时按比例回退。 */
const level = computed<'normal' | 'warning' | 'critical'>(() => {
  if (props.status?.level) return props.status.level
  if (usageRatio.value >= 0.95) return 'critical'
  if (usageRatio.value >= 0.8) return 'warning'
  return 'normal'
})
const retentionRatio = computed(() => {
  if (typeof props.status?.retention_ratio === 'number') return Math.max(0, Math.min(1, props.status.retention_ratio))
  const before = Number(props.status?.before_tokens || currentTokens.value || 1)
  const after = Number(props.status?.after_tokens || currentTokens.value || 0)
  return Math.max(0, Math.min(1, after / before))
})
const ringStyle = computed(() => ({
  background: `conic-gradient(currentColor ${Math.round(usageRatio.value * 360)}deg, rgba(255,255,255,.18) 0deg)`,
}))
const breakdownRows = computed(() => normalizeBreakdown(props.status, currentTokens.value))

function percentText(value: number) {
  return `${(Math.max(0, Math.min(1, value)) * 100).toFixed(1)}%`
}

/**
 * 紧凑数字显示。
 *
 * 中文习惯用「万」，英文用 k/M；各走本语言分支，
 * 避免把「万」进制硬编码进英文模板导致 15000 显示成 1.50k。
 */
function compactNumber(value: number) {
  if (useWanUnits.value && value >= 10000) {
    const normalized = value / 10000
    const text = Number.isInteger(normalized) ? normalized.toFixed(0) : normalized.toFixed(1)
    return t('agent.workspace.capacity.tenThousand', { value: text })
  }
  if (value >= 1_000_000) {
    const millions = value / 1_000_000
    return `${Number.isInteger(millions) ? millions.toFixed(0) : millions.toFixed(1)}M`
  }
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`
  return `${Math.round(value)}`
}

function normalizeBreakdown(status: AgentContextStatus | null | undefined, totalTokens: number) {
  const raw = status?.breakdown
  const rows: Array<Required<Pick<AgentContextBreakdownItem, 'key' | 'label' | 'color'>> & { ratio: number; tokens: number }> = []
  if (Array.isArray(raw)) {
    raw.forEach((item, index) => rows.push(normalizeItem(item, String(item.key || index), totalTokens, index)))
  } else if (raw && typeof raw === 'object') {
    Object.entries(raw).forEach(([key, value], index) => {
      rows.push(normalizeItem(typeof value === 'number' ? { key, tokens: value } : value, key, totalTokens, index))
    })
  }

  const tokenRows: Array<[string, string, number | undefined]> = [
    ['system_tools', t('agent.workspace.capacity.systemTools'), status?.system_tools_tokens],
    ['messages', t('agent.workspace.capacity.messages'), status?.messages_tokens],
    ['system_prompt', t('agent.workspace.capacity.systemPrompt'), status?.system_prompt_tokens],
    ['skills', t('agent.workspace.capacity.skills'), status?.skills_tokens],
    ['other', t('agent.workspace.capacity.other'), status?.other_tokens],
  ]
  for (const [key, label, tokens] of tokenRows) {
    if (typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 && !rows.some((item) => item.key === key)) {
      rows.push(normalizeItem({ key, label, tokens }, key, totalTokens, rows.length))
    }
  }

  if (!rows.length) {
    rows.push(normalizeItem(
      { key: 'messages', label: t('agent.workspace.capacity.messages'), ratio: 1 },
      'messages',
      totalTokens,
      0,
    ))
  }
  return rows.slice(0, 7)
}

function normalizeItem(item: AgentContextBreakdownItem, fallbackKey: string, totalTokens: number, index: number) {
  const key = String(item.key || fallbackKey)
  const tokens = Number(item.tokens || 0)
  const explicitRatio = typeof item.ratio === 'number' ? item.ratio : typeof item.percent === 'number' ? item.percent / 100 : NaN
  const ratio = Number.isFinite(explicitRatio)
    ? explicitRatio
    : totalTokens > 0 && tokens > 0
      ? tokens / totalTokens
      : 0
  return {
    key,
    label: String(item.label || labelForKey(key)),
    color: String(item.color || colorForIndex(index)),
    ratio: Math.max(0, Math.min(1, ratio)),
    tokens: Math.max(0, tokens),
  }
}

function labelForKey(key: string) {
  const mapping: Record<string, string> = {
    system_tools: 'systemTools',
    tools: 'systemTools',
    other: 'other',
    system_prompt: 'systemPrompt',
    prompt: 'systemPrompt',
    skills: 'skills',
    messages: 'messages',
  }
  const i18nKey = mapping[key]
  return i18nKey ? t(`agent.workspace.capacity.${i18nKey}`) : key
}

function colorForIndex(index: number) {
  return ['#4d9cff', '#38d3d6', '#9b6dff', '#ffb020', '#c8d0dc', '#6f87a7'][index % 6]
}
</script>

<style scoped>
.context-capacity {
  width: 28px;
  height: 28px;
  min-width: 28px;
  color: var(--agent-muted) !important;
}

.context-capacity.is-warning {
  color: var(--agent-warning) !important;
}

.context-capacity.is-danger {
  color: var(--agent-error) !important;
}

.context-capacity__ring {
  display: inline-block;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  position: relative;
}

.context-capacity__ring::after {
  content: '';
  position: absolute;
  inset: 4px;
  border-radius: inherit;
  background: var(--agent-bg-raised);
}

.context-capacity-popover {
  width: min(420px, calc(100vw - 32px));
  padding: 22px 24px 24px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 18px;
  color: rgba(255, 255, 255, 0.92);
  background: linear-gradient(145deg, #1e2730, #11171d);
  box-shadow: 0 22px 52px rgba(0, 0, 0, 0.36);
}

.context-capacity-popover__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 16px;
  line-height: 1.25;
}

.context-capacity-popover__row strong {
  font-size: 20px;
  font-weight: 750;
}

.context-capacity-popover__row span {
  color: rgba(255, 255, 255, 0.68);
  font-variant-numeric: tabular-nums;
}

.context-capacity-popover__bar {
  height: 12px;
  margin: 22px 0 24px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(80, 111, 148, 0.28);
}

.context-capacity-popover__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #358cff, #4aa2ff);
}

.context-capacity-popover__breakdown {
  display: grid;
  gap: 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.context-capacity-popover__breakdown li {
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr) auto;
  gap: 16px;
  align-items: center;
  color: rgba(255, 255, 255, 0.9);
  font-size: 16px;
  line-height: 1.3;
}

.context-capacity-popover__breakdown i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.context-capacity-popover__breakdown strong {
  color: rgba(255, 255, 255, 0.68);
  font-family: ui-monospace, SFMono-Regular, SF Mono, Consolas, monospace;
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.context-capacity-popover__hint {
  margin-top: 18px;
  color: rgba(255, 255, 255, 0.62);
  font-size: 13px;
  line-height: 1.5;
}

:global(.context-capacity-overlay) {
  overflow: visible !important;
}
</style>
