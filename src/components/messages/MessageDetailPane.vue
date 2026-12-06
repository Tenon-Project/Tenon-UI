<template>
  <div class="detail-pane">
    <div v-if="loading" class="detail-pane__loading">
      <v-skeleton-loader type="heading, text, paragraph, paragraph" />
    </div>

    <article v-else-if="detail" class="detail-article">
      <header class="detail-article__header">
        <div class="detail-article__topbar">
          <v-btn
            v-if="showBackButton"
            size="small"
            variant="text"
            prepend-icon="mdi-arrow-left"
            @click="$emit('back')"
          >
            {{ t('messages.actions.backToList') }}
          </v-btn>

          <div class="detail-article__badges">
            <v-chip
              size="small"
              variant="tonal"
              :color="levelColor"
              :prepend-icon="levelIcon"
              label
            >
              {{ t(`messages.levels.${detail.level || 'info'}`) }}
            </v-chip>
            <v-chip
              size="small"
              variant="tonal"
              :color="categoryMeta.color"
              :prepend-icon="categoryMeta.icon"
              label
            >
              {{ categoryMeta.label }}
            </v-chip>
            <v-chip
              v-if="detail.source"
              size="small"
              variant="outlined"
              label
            >
              {{ detail.source }}
            </v-chip>
            <v-chip
              v-if="detail.resolutionState === 'resolved'"
              size="small"
              variant="tonal"
              color="success"
              label
            >
              {{ t('messages.resolution.resolvedBy', { id: detail.resolvedBy ?? '-' }) }}
            </v-chip>
          </div>

          <div class="detail-article__actions">
            <v-tooltip :text="t(detail.starred ? 'messages.actions.unstar' : 'messages.actions.star')">
              <template #activator="{ props: tip }">
                <v-btn
                  v-bind="tip"
                  size="small"
                  variant="text"
                  :icon="detail.starred ? 'mdi-star' : 'mdi-star-outline'"
                  :color="detail.starred ? 'warning' : undefined"
                  @click="$emit('toggle-star', detail)"
                />
              </template>
            </v-tooltip>

            <v-tooltip :text="t(detail.read ? 'messages.actions.markUnread' : 'messages.actions.markRead')">
              <template #activator="{ props: tip }">
                <v-btn
                  v-bind="tip"
                  size="small"
                  variant="text"
                  :icon="detail.read ? 'mdi-email-mark-as-unread' : 'mdi-email-open-outline'"
                  @click="$emit('toggle-read', detail)"
                />
              </template>
            </v-tooltip>

            <v-tooltip :text="t('messages.tooltips.deleteCurrent')">
              <template #activator="{ props: tip }">
                <v-btn
                  v-bind="tip"
                  size="small"
                  variant="text"
                  color="error"
                  icon="mdi-trash-can-outline"
                  @click="$emit('delete', detail)"
                />
              </template>
            </v-tooltip>
          </div>
        </div>

        <h2 class="detail-article__title">{{ detail.title }}</h2>

        <div class="detail-article__meta-row">
          <span v-if="detail.senderName" class="detail-article__meta-item">
            <v-icon icon="mdi-account-outline" size="15" />
            {{ t('messages.fields.sender') }}：{{ detail.senderName }}
          </span>
          <span class="detail-article__meta-item">
            <v-icon icon="mdi-clock-outline" size="15" />
            {{ formatDateTime(detail.createTime) }}
          </span>
          <span v-if="detail.readAt" class="detail-article__meta-item">
            <v-icon icon="mdi-check-circle-outline" size="15" />
            {{ t('messages.fields.readAt') }}：{{ formatDateTime(detail.readAt) }}
          </span>
        </div>
      </header>

      <div v-if="linkTarget" class="detail-article__cta">
        <div class="detail-article__cta-copy">
          <v-icon icon="mdi-arrow-top-right-bold-box-outline" color="primary" size="20" />
          <span>{{ detail.linkLabel || t('messages.actions.openTarget') }}</span>
        </div>
        <v-btn
          :to="linkTarget"
          color="primary"
          variant="flat"
          size="small"
          append-icon="mdi-arrow-right"
        >
          {{ detail.linkLabel || t('messages.actions.openTarget') }}
        </v-btn>
      </div>

      <div class="detail-article__body">{{ detail.content }}</div>
    </article>

    <div v-else-if="loadFailed" class="detail-empty">
      <v-icon icon="mdi-alert-circle-outline" size="52" color="error" />
      <h3>{{ t('messages.errors.loadFailedTitle') }}</h3>
      <p>{{ t('messages.errors.loadFailedText') }}</p>
    </div>

    <div v-else class="detail-empty">
      <v-icon icon="mdi-email-open-outline" size="52" />
      <h3>{{ t('messages.empty.title') }}</h3>
      <p>{{ t('messages.empty.text') }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MessageItem } from '@/shared/api/message'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'
import { safeInternalRedirect } from '@/shared/utils/safeNavigation'

const props = defineProps<{
  detail: MessageItem | null
  loading: boolean
  loadFailed: boolean
  showBackButton?: boolean
}>()

defineEmits<{
  back: []
  delete: [detail: MessageItem]
  'toggle-star': [detail: MessageItem]
  'toggle-read': [detail: MessageItem]
}>()

const { t, locale } = useI18n()
const { resolveCategoryMeta } = useMessageCenter()

const categoryMeta = computed(() => resolveCategoryMeta(props.detail?.category || 'system'))

const levelColor = computed(() => {
  const map: Record<string, string> = {
    info: 'info',
    success: 'success',
    warning: 'warning',
    error: 'error',
  }
  return map[props.detail?.level || 'info'] || 'info'
})

const levelIcon = computed(() => {
  const map: Record<string, string> = {
    info: 'mdi-information-outline',
    success: 'mdi-check-circle-outline',
    warning: 'mdi-alert-outline',
    error: 'mdi-alert-circle-outline',
  }
  return map[props.detail?.level || 'info'] || 'mdi-information-outline'
})

const linkTarget = computed(() => (
  props.detail ? safeInternalRedirect(props.detail.linkUrl) : null
))

const formatDateTime = (value: string) => {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat(locale.value, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(parsed)
}
</script>

<style scoped>
.detail-pane {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
}

.detail-pane__loading {
  padding: 28px;
}

.detail-article {
  padding: 24px 28px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.detail-article__header {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 16px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
}

.detail-article__topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.detail-article__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.detail-article__actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}

.detail-article__title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  color: rgb(var(--v-theme-on-surface));
  overflow-wrap: anywhere;
}

.detail-article__meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 18px;
  font-size: 12.5px;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.detail-article__meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.detail-article__cta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 10px;
  background: rgba(var(--v-theme-primary), 0.08);
  border: 1px solid rgba(var(--v-theme-primary), 0.18);
}

.detail-article__cta-copy {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 600;
}

.detail-article__body {
  font-size: 14.5px;
  line-height: 1.8;
  color: rgb(var(--v-theme-on-surface));
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.detail-empty {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 360px;
  padding: 28px;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), 0.54);
}

.detail-empty h3 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.detail-empty p {
  margin: 0;
  max-width: 320px;
  font-size: 13.5px;
  line-height: 1.6;
}

@media screen and (max-width: 600px) {
  .detail-article {
    padding: 16px;
  }
}
</style>
