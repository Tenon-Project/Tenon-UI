<template>
  <article
    class="notice-letter"
    :class="['notice-letter--' + presentation.family, 'notice-letter--' + level]"
    data-testid="message-notice"
  >
    <header class="notice-brand">
      <div class="notice-brand__identity">
        <img :src="logo" width="30" height="30" alt="" />
        <strong>Tenon</strong>
      </div>
      <span class="notice-brand__category">{{ categoryLabel }}</span>
    </header>

    <div class="notice-content">
      <div class="notice-heading">
        <div class="notice-heading__icon" aria-hidden="true"><v-icon :icon="statusIcon" size="32" /></div>
        <div class="notice-heading__text">
          <div class="notice-heading__status">
            <v-icon :icon="levelIcon" size="16" />
            {{ t('messages.levels.' + level) }}
            <span v-if="message.resolutionState === 'resolved'" class="notice-heading__resolved">
              · {{ t('messages.resolution.resolvedBy', { id: message.resolvedBy ?? '-' }) }}
            </span>
          </div>
          <h2>{{ presentation.title.trim() ? presentation.title : t('messages.notice.untitled') }}</h2>
        </div>
      </div>

      <dl v-if="presentation.facts.length" class="notice-facts">
        <div v-for="fact in presentation.facts" :key="fact.labelKey" class="notice-facts__row">
          <dt>{{ fact.label ?? t(fact.labelKey) }}</dt>
          <dd>{{ fact.value }}</dd>
        </div>
      </dl>
      <div v-if="presentation.body.trim()" class="notice-body">{{ presentation.body }}</div>

      <div v-if="linkTarget" class="notice-cta">
        <v-btn
          v-if="!preview"
          :to="linkTarget"
          color="primary"
          variant="flat"
          size="large"
          append-icon="mdi-arrow-right"
          data-testid="message-notice-action"
        >{{ message.linkLabel || t('messages.actions.openTarget') }}</v-btn>
        <v-btn v-else disabled color="primary" variant="flat" size="large" append-icon="mdi-arrow-right">
          {{ message.linkLabel || t('messages.actions.openTarget') }}
        </v-btn>
      </div>
      <div v-else-if="preview && message.linkLabel" class="notice-cta">
        <v-btn disabled color="primary" variant="flat" size="large" append-icon="mdi-arrow-right">{{ message.linkLabel }}</v-btn>
      </div>
    </div>

    <footer class="notice-footer">
      <span>{{ t('messages.notice.footer') }}</span>
      <div v-if="message.createTime || message.senderName || message.source || message.readAt" class="notice-footer__metadata">
        <span v-if="message.senderName">{{ t('messages.fields.sender') }}：{{ message.senderName }}</span>
        <span v-else-if="message.source && message.source !== message.category">{{ t('messages.notice.source') }}：{{ message.source }}</span>
        <time v-if="message.createTime" :datetime="message.createTime">{{ formatDateTime(message.createTime) }}</time>
        <span v-if="message.readAt">{{ t('messages.fields.readAt') }}：{{ formatDateTime(message.readAt) }}</span>
      </div>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import logo from '@/assets/logo.svg'
import { safeInternalRedirect } from '@/shared/utils/safeNavigation'
import { presentNotice, type NoticeMessage } from './noticePresentation'

const props = defineProps<{ message: NoticeMessage; categoryLabel: string; preview?: boolean }>()
const { t, locale } = useI18n()
const presentation = computed(() => presentNotice(props.message, locale.value))
const level = computed(() => ['info', 'success', 'warning', 'error'].includes(props.message.level || '') ? props.message.level : 'info')
const levelIcon = computed(() => ({
  info: 'mdi-information-outline', success: 'mdi-check-circle-outline',
  warning: 'mdi-alert-outline', error: 'mdi-alert-circle-outline',
}[level.value || 'info'] || 'mdi-information-outline'))
const familyIcon = {
  guard: 'mdi-shield-check-outline',
  plugin: 'mdi-puzzle-outline',
  alert: 'mdi-bell-alert-outline',
  announcement: 'mdi-bullhorn-outline',
  task: 'mdi-playlist-check',
  system: 'mdi-bell-outline',
} as const
const statusIcon = computed(() => level.value === 'success' || level.value === 'error' ? levelIcon.value : (('icon' in presentation.value ? presentation.value.icon : undefined) || familyIcon[presentation.value.family]))
const linkTarget = computed(() => {
  const target = safeInternalRedirect(props.message.linkUrl)
  return target && !/[\x00-\x20\\]/.test(target) ? target : null
})

function formatDateTime(value: string) {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat(locale.value, {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(parsed)
}
</script>

<style scoped>
.notice-letter {
  --notice-accent: var(--v-theme-primary);
  width: 100%;
  max-width: 680px;
  min-width: 0;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  border: 1px solid rgba(var(--v-border-color), 0.22);
  border-top: 4px solid rgb(var(--notice-accent));
  border-radius: 12px;
  overflow: hidden;
  overflow-wrap: anywhere;
  box-shadow: 0 6px 24px rgba(0,0,0,.035);
}
.notice-letter--success { --notice-accent: var(--v-theme-success) }
.notice-letter--warning { --notice-accent: var(--v-theme-warning) }
.notice-letter--error { --notice-accent: var(--v-theme-error) }

.notice-brand {
  padding: 23px clamp(20px, 5%, 38px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  border-bottom: 1px solid rgba(var(--v-border-color), .12);
}
.notice-brand__identity { display: flex; align-items: center; gap: 9px; }
.notice-brand__identity strong { font-size: 20px; letter-spacing: -.035em; font-weight: 700; }
.notice-brand__category {
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), .78);
  font-weight: 500;
}
.notice-content {
  padding: clamp(24px, 5.5%, 40px);
  display: flex;
  flex-direction: column;
  gap: 26px;
}
.notice-heading { display: flex; align-items: flex-start; gap: 16px; }
.notice-heading__icon {
  flex: 0 0 56px;
  width: 56px;
  height: 56px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  color: rgb(var(--notice-accent));
  background: rgba(var(--notice-accent), .10);
}
.notice-heading__text { min-width: 0; }
.notice-heading__status {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
  color: rgba(var(--v-theme-on-surface), .78);
}
.notice-heading__status .v-icon { color: rgb(var(--notice-accent)); }
.notice-heading h2 {
  margin: 6px 0 0;
  font-size: clamp(21px, 2.2vw, 28px);
  line-height: 1.35;
  font-weight: 700;
  letter-spacing: -.02em;
}
.notice-body { font-size: 15px; line-height: 1.8; white-space: pre-wrap; }
.notice-facts {
  margin: 0;
  border: 1px solid rgba(var(--v-border-color), .20);
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), .025);
  overflow: hidden;
}
.notice-facts__row {
  display: grid;
  grid-template-columns: minmax(80px, 28%) minmax(0, 1fr);
  gap: 12px;
  padding: 13px 16px;
  font-size: 14px;
  line-height: 1.6;
}
.notice-facts__row + .notice-facts__row { border-top: 1px solid rgba(var(--v-border-color), .14); }
.notice-facts dt { color: rgba(var(--v-theme-on-surface), .75); font-weight: 500; }
.notice-facts dd { margin: 0; min-width: 0; white-space: pre-wrap; }
.notice-cta { display: flex; align-items: center; }
.notice-cta :deep(.v-btn) { max-width: 100%; min-height: 44px; height: auto; padding: 10px 18px; text-transform: none; letter-spacing: 0; }
.notice-cta :deep(.v-btn__content) { white-space: normal; overflow-wrap: anywhere; }
.notice-footer {
  border-top: 1px solid rgba(var(--v-border-color), .14);
  background: rgba(var(--v-theme-on-surface), .025);
  padding: 17px clamp(20px, 5%, 38px);
  display: flex;
  flex-direction: column;
  gap: 7px;
  align-items: flex-start;
  color: rgba(var(--v-theme-on-surface), .72);
  font-size: 12px;
  line-height: 1.55;
}
.notice-footer__metadata { display: flex; flex-wrap: wrap; gap: 5px 14px; }
@media (max-width: 480px) {
  .notice-letter { border-radius: 8px; }
  .notice-heading { gap: 12px; }
  .notice-heading__icon { flex-basis: 44px; width: 44px; height: 44px; border-radius: 10px; }
  .notice-heading__icon :deep(.v-icon) { font-size: 26px !important; }
  .notice-facts__row { grid-template-columns: minmax(0, 1fr); gap: 3px; }
  .notice-content { gap: 22px; }
}
</style>
