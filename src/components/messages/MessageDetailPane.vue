<template>
  <div class="detail-pane">
    <div v-if="loading" class="detail-pane__loading">
      <v-skeleton-loader type="heading, text, paragraph, paragraph" />
    </div>

    <div v-else-if="detail" class="detail-reader">
      <div class="detail-reader__toolbar">
        <v-btn v-if="showBackButton" size="small" variant="text" prepend-icon="mdi-arrow-left" @click="$emit('back')">
          {{ t('messages.actions.backToList') }}
        </v-btn>
        <div class="detail-reader__actions">
          <v-btn :aria-label="t(detail.starred ? 'messages.actions.unstar' : 'messages.actions.star')"
            :title="t(detail.starred ? 'messages.actions.unstar' : 'messages.actions.star')"
            :icon="detail.starred ? 'mdi-star' : 'mdi-star-outline'" :color="detail.starred ? 'warning' : undefined"
            variant="text" size="small" @click="$emit('toggle-star', detail)" />
          <v-btn :aria-label="t(detail.read ? 'messages.actions.markUnread' : 'messages.actions.markRead')"
            :title="t(detail.read ? 'messages.actions.markUnread' : 'messages.actions.markRead')"
            :icon="detail.read ? 'mdi-email-mark-as-unread' : 'mdi-email-open-outline'"
            variant="text" size="small" @click="$emit('toggle-read', detail)" />
          <v-btn :aria-label="t('messages.tooltips.deleteCurrent')" :title="t('messages.tooltips.deleteCurrent')"
            icon="mdi-trash-can-outline" color="error" variant="text" size="small" @click="$emit('delete', detail)" />
        </div>
      </div>
      <div class="detail-reader__canvas">
        <MessageNotice :message="detail" :category-label="categoryMeta.label" />
      </div>
    </div>

    <div v-else-if="loadFailed" class="detail-empty">
      <StateIllustration name="error" />
      <h3>{{ t('messages.errors.loadFailedTitle') }}</h3>
      <p>{{ t('messages.errors.loadFailedText') }}</p>
    </div>

    <div v-else class="detail-empty">
      <StateIllustration name="no-messages" />
      <h3>{{ t('messages.empty.title') }}</h3>
      <p>{{ t('messages.empty.text') }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MessageItem } from '@/shared/api/message'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'
import MessageNotice from './MessageNotice.vue'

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

const { t } = useI18n()
const { resolveCategoryMeta } = useMessageCenter()
const categoryMeta = computed(() => resolveCategoryMeta(props.detail?.category || 'system'))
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
.detail-pane__loading { padding: 28px; }
.detail-reader {
  flex: 1 1 auto;
  min-width: 0;
  background: rgba(var(--v-theme-on-surface), .035);
}
.detail-reader__toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 6px 16px;
  background: rgb(var(--v-theme-surface));
  border-bottom: 1px solid rgba(var(--v-border-color), .12);
}
.detail-reader__actions { display: flex; margin-left: auto; gap: 4px; }
.detail-reader__canvas {
  display: flex;
  justify-content: center;
  padding: 28px clamp(12px, 4%, 32px) 36px;
  min-width: 0;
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
  .detail-reader__canvas { padding: 16px 10px 24px; }
}
</style>
