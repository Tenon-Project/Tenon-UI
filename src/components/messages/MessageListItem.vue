<template>
  <div
    class="msg-card"
    :class="{
      'msg-card--active': active,
      'msg-card--unread': !item.read,
      'msg-card--selected': selected,
      'msg-card--resolved': item.resolutionState === 'resolved',
    }"
    role="button"
    tabindex="0"
    @click="handleClick"
    @keydown.enter.self.prevent="handleClick"
  >
    <span class="msg-card__accent" :class="`msg-card__accent--${item.level || 'info'}`" />

    <div v-if="selectionMode" class="msg-card__checkbox" @click.stop>
      <v-checkbox-btn
        :model-value="selected"
        density="compact"
        color="primary"
        @update:model-value="$emit('toggle-select', item.id)"
      />
    </div>

    <div class="msg-card__body">
      <div class="msg-card__top">
        <div class="msg-card__title-wrap">
          <span v-if="!item.read" class="msg-card__unread-dot" :aria-label="t('messages.filters.unread')" />
          <span class="msg-card__title" :title="item.title">{{ item.title }}</span>
        </div>
        <span class="msg-card__time">{{ relativeTime }}</span>
      </div>

      <p class="msg-card__preview">{{ item.content }}</p>

      <div class="msg-card__meta">
        <v-chip
          size="x-small"
          variant="tonal"
          :color="categoryMeta.color"
          :prepend-icon="categoryMeta.icon"
          label
        >
          {{ categoryMeta.label }}
        </v-chip>

        <v-icon
          v-if="item.linkUrl"
          icon="mdi-link-variant"
          size="14"
          class="msg-card__meta-icon"
          :title="t('messages.fields.hasLink')"
        />

        <span v-if="item.senderName" class="msg-card__sender">
          {{ item.senderName }}
        </span>

        <v-chip
          v-if="item.resolutionState === 'resolved'"
          size="x-small"
          variant="tonal"
          color="success"
          label
        >
          {{ t('messages.resolution.resolvedBy', { id: item.resolvedBy ?? '-' }) }}
        </v-chip>

        <div class="msg-card__quick-actions" @click.stop>
          <v-btn
            size="x-small"
            variant="text"
            :icon="item.starred ? 'mdi-star' : 'mdi-star-outline'"
            :color="item.starred ? 'warning' : undefined"
            :aria-label="t(item.starred ? 'messages.actions.unstar' : 'messages.actions.star')"
            @click="$emit('toggle-star', item)"
          />
          <v-btn
            size="x-small"
            variant="text"
            :icon="item.read ? 'mdi-email-outline' : 'mdi-email-open-outline'"
            :aria-label="t(item.read ? 'messages.actions.markUnread' : 'messages.actions.markRead')"
            @click="$emit('toggle-read', item)"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MessageItem } from '@/shared/api/message'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'

const props = defineProps<{
  item: MessageItem
  active: boolean
  selectionMode: boolean
  selected: boolean
}>()

const emit = defineEmits<{
  select: [id: number]
  'toggle-select': [id: number]
  'toggle-star': [item: MessageItem]
  'toggle-read': [item: MessageItem]
}>()

const { t, locale } = useI18n()
const { resolveCategoryMeta } = useMessageCenter()

const categoryMeta = computed(() => resolveCategoryMeta(props.item.category))

const relativeTime = computed(() => {
  const iso = props.item.createTime
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 60) return t('messages.time.justNow')
  if (diffSec < 3600) return t('messages.time.minutesAgo', { count: Math.floor(diffSec / 60) })
  if (diffSec < 86400) return t('messages.time.hoursAgo', { count: Math.floor(diffSec / 3600) })
  return new Intl.DateTimeFormat(locale.value, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
})

const handleClick = () => {
  if (props.selectionMode) {
    emit('toggle-select', props.item.id)
    return
  }
  emit('select', props.item.id)
}
</script>

<style scoped>
.msg-card {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 14px 12px 16px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
  outline: none;
}

.msg-card:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.msg-card--unread {
  background: rgba(var(--v-theme-primary), 0.045);
}

.msg-card--active {
  background: rgba(var(--v-theme-primary), 0.11);
}

.msg-card--resolved {
  opacity: 0.62;
}

.msg-card--resolved .msg-card__title {
  text-decoration: line-through;
}

.msg-card--selected {
  background: rgba(var(--v-theme-primary), 0.08);
}

.msg-card__accent {
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 4px;
  width: 3px;
  border-radius: 99px;
  background: transparent;
}

.msg-card--active .msg-card__accent,
.msg-card--unread .msg-card__accent {
  background: rgb(var(--v-theme-primary));
}

.msg-card__accent--success { background: rgb(var(--v-theme-success)) !important; }
.msg-card__accent--warning { background: rgb(var(--v-theme-warning)) !important; }
.msg-card__accent--error { background: rgb(var(--v-theme-error)) !important; }

.msg-card__checkbox {
  flex: 0 0 auto;
  margin-top: -2px;
}

.msg-card__body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.msg-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.msg-card__title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1 1 auto;
}

.msg-card__unread-dot {
  flex: 0 0 7px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: rgb(var(--v-theme-primary));
}

.msg-card__title {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.35;
  color: rgb(var(--v-theme-on-surface));
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.msg-card--unread .msg-card__title {
  font-weight: 700;
}

.msg-card__time {
  flex: 0 0 auto;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.msg-card__preview {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: rgba(var(--v-theme-on-surface), 0.66);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.msg-card__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.msg-card__meta-icon {
  color: rgba(var(--v-theme-on-surface), 0.54);
}

.msg-card__sender {
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.54);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.msg-card__quick-actions {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0.72;
  transition: opacity 0.15s ease;
}

.msg-card:hover .msg-card__quick-actions {
  opacity: 1;
}
</style>
