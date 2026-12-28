<template>
  <section class="sm-page sm-page--wide">
    <header class="sm-page-header messages-header">
      <div class="sm-page-header__row">
        <div class="sm-page__icon">
          <v-icon size="24">mdi-bell-outline</v-icon>
        </div>
        <div class="sm-page-header__identity">
          <h1 class="sm-page-header__title">{{ t('messages.title') }}</h1>
          <p class="sm-page-header__summary">
            {{ t('messages.subtitle', { unread: unreadCount }) }}
          </p>
        </div>
      </div>

      <div class="messages-header__actions">
        <v-btn-toggle
          v-if="meta.canManageTemplates"
          v-model="activeView"
          mandatory
          divided
          density="compact"
          variant="outlined"
          color="primary"
        >
          <v-btn value="inbox" prepend-icon="mdi-inbox-outline">
            {{ t('messages.views.inbox') }}
          </v-btn>
          <v-btn value="templates" prepend-icon="mdi-file-document-edit-outline">
            {{ t('messages.views.templates') }}
          </v-btn>
        </v-btn-toggle>

        <template v-if="activeView === 'inbox'">
          <BrowserPushSettings />
          <v-btn
            v-if="meta.canSend"
            color="primary"
            variant="flat"
            size="small"
            prepend-icon="mdi-send-outline"
            @click="composeOpen = true"
          >
            {{ t('messages.compose.button') }}
          </v-btn>
          <v-btn
            variant="tonal"
            color="primary"
            size="small"
            prepend-icon="mdi-email-check-outline"
            :disabled="unreadCount <= 0"
            @click="inboxRef?.markAllRead()"
          >
            {{ t('messages.actions.markAllRead') }}
          </v-btn>
          <v-btn
            variant="text"
            color="error"
            size="small"
            prepend-icon="mdi-trash-can-outline"
            @click="inboxRef?.deleteAllRead()"
          >
            {{ t('messages.tooltips.deleteRead') }}
          </v-btn>
        </template>
      </div>
    </header>

    <section class="sm-panel messages-panel">
      <MessageInbox v-if="activeView === 'inbox'" ref="inboxRef" />
      <MessageTemplateManager v-else />
    </section>

    <MessageComposeDialog
      v-model="composeOpen"
      @sent="inboxRef?.refresh()"
    />
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import MessageInbox from '@/components/messages/MessageInbox.vue'
import BrowserPushSettings from '@/components/messages/BrowserPushSettings.vue'
import MessageComposeDialog from '@/components/messages/MessageComposeDialog.vue'
import MessageTemplateManager from '@/components/messages/MessageTemplateManager.vue'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'

const { t } = useI18n()
const { meta, unreadCount, refreshMeta } = useMessageCenter()

const activeView = ref<'inbox' | 'templates'>('inbox')
const composeOpen = ref(false)
const inboxRef = ref<InstanceType<typeof MessageInbox> | null>(null)

onMounted(() => {
  void refreshMeta()
})
</script>

<style scoped>
.messages-header {
  margin-bottom: 16px;
  align-items: center;
}

.messages-header__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.messages-panel {
  overflow: hidden;
  padding: 0;
}
</style>
