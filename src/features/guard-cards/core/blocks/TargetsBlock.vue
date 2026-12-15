<template>
  <div
    class="gc-block gc-targets-block"
    data-test="block-targets"
    :data-collapsed="isCollapsed ? 'true' : 'false'"
  >
    <div class="gc-block__header">
      <div class="gc-block__title">
        <v-icon icon="mdi-server-network-outline" size="16" />
        <span>{{ resolveTargetKind(block.kind) }}</span>
      </div>
      <span class="gc-block__badge" data-test="targets-total">
        {{ badgeText }}
      </span>
    </div>

    <ul class="gc-targets-list">
      <li
        v-for="item in visibleItems"
        :key="item.id"
        class="gc-targets-item"
        data-test="target-item"
      >
        <span
          class="gc-status-dot"
          :class="statusClass(item.status)"
          :title="statusText(item.status)"
          :aria-label="statusText(item.status)"
          data-test="target-status-dot"
        />
        <span class="gc-targets-item__label">{{ item.label }}</span>
        <span v-if="item.note" class="gc-targets-item__note">{{ item.note }}</span>
      </li>
    </ul>

    <button
      v-if="hasMore"
      type="button"
      class="gc-block__toggle"
      data-test="targets-toggle"
      @click="expanded = !expanded"
    >
      <v-icon :icon="expanded ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
      <span>
        {{ expanded ? t('guard.blocks.collapseTargets') : t('guard.blocks.showAllTargets', { count: block.items.length }) }}
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuardPreviewBlock } from '@/shared/api/guard'
import { GUARD_EXPAND_ALL_KEY } from '../expandSignal'

const COLLAPSE_THRESHOLD = 6

const props = defineProps<{
  block: Extract<GuardPreviewBlock, { type: 'targets' }>
}>()

const { t, te, tm, rt } = useI18n()

function resolveTargetKind(rawKind: string): string {
  const key = String(rawKind || '').trim()
  if (!key) return ''
  const lower = key.toLowerCase()
  if (typeof tm === 'function') {
    const map = tm('guard.targetKinds') as Record<string, unknown> | undefined
    const entry = map?.[lower] ?? map?.[key]
    if (typeof entry === 'string' && entry) return entry
    if (entry && typeof rt === 'function') {
      const resolved = rt(entry as never)
      if (resolved) return resolved
    }
  }
  const fullKey = `guard.targetKinds.${lower}`
  if (typeof te === 'function' && te(fullKey)) return t(fullKey)
  return key
}
const expandSignal = inject(GUARD_EXPAND_ALL_KEY, null)
const expanded = ref(false)

if (expandSignal) {
  watch(expandSignal, (val) => {
    if (val > 0) expanded.value = true
  })
}

const offlineCount = computed(() =>
  Array.isArray(props.block.items)
    ? props.block.items.filter((item) => item.status === 'offline').length
    : 0,
)

const badgeText = computed(() => {
  if (offlineCount.value > 0) {
    return t('guard.confirmDialog.scaleSummaryWithOffline', {
      total: props.block.total,
      offline: offlineCount.value,
    })
  }
  return t('guard.blocks.targetsTotal', { total: props.block.total })
})

const hasMore = computed(() => props.block.items.length > COLLAPSE_THRESHOLD)
const isCollapsed = computed(() => hasMore.value && !expanded.value)
const visibleItems = computed(() =>
  isCollapsed.value ? props.block.items.slice(0, COLLAPSE_THRESHOLD) : props.block.items,
)

function statusClass(status?: string): string {
  if (status === 'online') return 'is-online'
  if (status === 'offline') return 'is-offline'
  return 'is-unknown'
}

function statusText(status?: string): string {
  if (status === 'online') return t('guard.blocks.statusOnline')
  if (status === 'offline') return t('guard.blocks.statusOffline')
  return t('guard.blocks.statusUnknown')
}
</script>

<style scoped>
.gc-block {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.14);
  border-radius: 8px;
  padding: 12px;
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.35);
}

.gc-block__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  margin-bottom: 10px;
}

.gc-block__title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
}

.gc-block__badge {
  font-size: 12px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(var(--v-theme-primary, 24 103 192), 0.12);
  color: rgb(var(--v-theme-primary, 24 103 192));
}

.gc-targets-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  min-width: 0;
}

.gc-targets-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(var(--v-theme-surface, 255 255 255), 0.7);
  font-size: 13px;
}

:global(.v-theme--dark .gc-targets-item) {
  background: rgba(255, 255, 255, 0.04);
}

.gc-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex-shrink: 0;
  background: #9ca3af;
}

.gc-status-dot.is-online {
  background: #16a34a;
}

.gc-status-dot.is-offline {
  background: #dc2626;
}

.gc-status-dot.is-unknown {
  background: #d97706;
}

.gc-targets-item__label {
  font-weight: 500;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gc-targets-item__note {
  margin-left: auto;
  font-size: 12px;
  opacity: 0.72;
}

.gc-block__toggle {
  margin-top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: rgb(var(--v-theme-primary, 24 103 192));
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  padding: 4px 2px;
}
</style>
