<template>
  <v-menu
    v-model="open"
    location="bottom end"
    :offset="10"
    :close-on-content-click="false"
    content-class="message-bell-popover"
  >
    <template #activator="{ props: menuProps }">
      <v-btn
        v-bind="menuProps"
        class="message-bell-btn"
        icon
        variant="text"
        size="small"
        data-test="message-bell-button"
        :aria-label="t('header.user.messages')"
      >
        <v-badge
          :model-value="hasUnread"
          :content="unreadLabel"
          color="error"
          floating
          offset-x="-2"
          offset-y="-2"
        >
          <v-icon :icon="hasUnread ? 'mdi-bell-ring-outline' : 'mdi-bell-outline'" size="21" />
        </v-badge>
      </v-btn>
    </template>

    <v-card class="bell-card" elevation="8" rounded="lg" width="380" max-width="calc(100vw - 24px)">
      <div class="bell-card__header">
        <div class="bell-card__title-group">
          <span class="bell-card__title">{{ t('messages.title') }}</span>
          <v-chip
            v-if="hasUnread"
            size="x-small"
            color="error"
            variant="tonal"
            label
          >
            {{ t('messages.bell.unreadBadge', { count: unreadCount }) }}
          </v-chip>
        </div>
        <v-btn
          v-if="hasUnread"
          size="x-small"
          variant="text"
          color="primary"
          prepend-icon="mdi-check-all"
          :loading="markingAll"
          @click="handleMarkAllRead"
        >
          {{ t('messages.actions.markAllRead') }}
        </v-btn>
      </div>

      <v-divider />

      <div class="bell-card__body">
        <div v-if="recentLoading && recentMessages.length === 0" class="bell-card__loading">
          <v-skeleton-loader type="list-item-two-line@3" />
        </div>
        <div v-else-if="recentError && recentMessages.length === 0" class="bell-card__empty">
          <span>{{ t('messages.bell.loadFailed') }}</span>
          <v-btn
            size="small"
            variant="text"
            :loading="recentLoading"
            @click="refreshRecent(6)"
          >
            {{ t('messages.actions.retry') }}
          </v-btn>
        </div>
        <div v-else-if="recentMessages.length === 0" class="bell-card__empty">
          <v-icon icon="mdi-bell-check-outline" size="36" color="medium-emphasis" />
          <span>{{ t('messages.bell.empty') }}</span>
        </div>
        <div v-else class="bell-card__list">
          <button
            v-for="item in recentMessages"
            :key="item.id"
            type="button"
            class="bell-item"
            :class="{ 'bell-item--unread': !item.read }"
            @click="openMessageDetail(item)"
          >
            <span class="bell-item__level" :class="`bell-item__level--${item.level || 'info'}`" />
            <div class="bell-item__main">
              <div class="bell-item__top">
                <span class="bell-item__title">{{ item.title }}</span>
                <span class="bell-item__time">{{ formatRelativeTime(item.createTime) }}</span>
              </div>
              <p class="bell-item__preview">{{ item.content }}</p>
            </div>
          </button>
        </div>
      </div>

      <v-divider />

      <div class="bell-card__footer">
        <v-btn
          block
          variant="text"
          color="primary"
          size="small"
          append-icon="mdi-arrow-right"
          @click="openAllMessages"
        >
          {{ t('messages.bell.viewAll') }}
        </v-btn>
      </div>
    </v-card>
  </v-menu>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import format from '@/scripts/utils/format'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'
import type { MessageItem } from '@/shared/api/message'

const router = useRouter()
const { t } = useI18n()
const {
  unreadCount,
  hasUnread,
  recentMessages,
  recentLoading,
  recentError,
  ensureStreamConnected,
  releaseStreamSubscriber,
  refreshUnread,
  refreshRecent,
  refreshMeta,
  markAllReadGlobal,
  markRecentReadLocally,
} = useMessageCenter()

const open = ref(false)
const markingAll = ref(false)
const unreadLabel = computed(() => format.maximumNumber(unreadCount.value, 99))

const formatRelativeTime = (iso: string) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 60) return t('messages.time.justNow')
  if (diffSec < 3600) return t('messages.time.minutesAgo', { count: Math.floor(diffSec / 60) })
  if (diffSec < 86400) return t('messages.time.hoursAgo', { count: Math.floor(diffSec / 3600) })
  return date.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit' })
}

watch(open, (visible) => {
  if (visible) {
    void refreshRecent(6)
    void refreshMeta()
  }
})

const handleMarkAllRead = async () => {
  markingAll.value = true
  try {
    await markAllReadGlobal()
  } finally {
    markingAll.value = false
  }
}

const openMessageDetail = (item: MessageItem) => {
  open.value = false
  markRecentReadLocally(item.id)
  void router.push({ name: 'message', query: { id: String(item.id) } })
}

const openAllMessages = () => {
  open.value = false
  void router.push({ name: 'message' })
}

onMounted(() => {
  ensureStreamConnected()
  void refreshUnread()
})

onUnmounted(() => {
  releaseStreamSubscriber()
})
</script>

<style scoped>
.message-bell-btn {
  margin-right: 4px;
}

.bell-card {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), 0.14);
}

.bell-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
}

.bell-card__title-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.bell-card__title {
  font-size: 14px;
  font-weight: 700;
}

.bell-card__body {
  max-height: 360px;
  overflow-y: auto;
}

.bell-card__loading {
  padding: 8px;
}

.bell-card__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 36px 16px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-size: 13px;
}

.bell-card__list {
  display: flex;
  flex-direction: column;
}

.bell-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 11px 14px;
  border: 0;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.bell-item:last-child {
  border-bottom: 0;
}

.bell-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.bell-item--unread {
  background: rgba(var(--v-theme-primary), 0.05);
}

.bell-item__level {
  flex: 0 0 8px;
  width: 8px;
  height: 8px;
  margin-top: 6px;
  border-radius: 50%;
  background: rgb(var(--v-theme-info));
}

.bell-item__level--success { background: rgb(var(--v-theme-success)); }
.bell-item__level--warning { background: rgb(var(--v-theme-warning)); }
.bell-item__level--error { background: rgb(var(--v-theme-error)); }

.bell-item__main {
  flex: 1 1 auto;
  min-width: 0;
}

.bell-item__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.bell-item__title {
  font-size: 13px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bell-item__time {
  flex: 0 0 auto;
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.54);
}

.bell-item__preview {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.45;
  color: rgba(var(--v-theme-on-surface), 0.66);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bell-card__footer {
  padding: 6px 10px;
}
</style>
