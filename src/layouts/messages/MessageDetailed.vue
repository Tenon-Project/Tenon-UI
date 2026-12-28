<template>
  <div class="messages-workspace">
    <v-card class="content-card pageMain-card" variant="flat">
      <article v-if="detail" class="message-detail">
        <header class="message-detail__header">
          <div class="message-detail__header-row">
            <div class="message-detail__heading">
              <h2 class="message-detail__title">{{ detail.title }}</h2>
              <time class="message-detail__time">{{ formatTime(detail.createTime) }}</time>
            </div>
            <v-tooltip :text="t('messages.tooltips.deleteCurrent')">
              <template v-slot:activator="{ props }">
                <v-btn
                  @click="delMessage"
                  v-bind="props"
                  icon="mdi-trash-can-outline"
                  variant="text"
                  color="error"
                  size="small"
                  :aria-label="t('messages.tooltips.deleteCurrent')"
                />
              </template>
            </v-tooltip>
          </div>
        </header>
      <p v-if="linkTarget" class="message-detail__action">
        <v-btn
          :to="linkTarget"
          color="primary"
          variant="flat"
          prepend-icon="mdi-arrow-right-circle-outline"
        >
          {{ detail.linkLabel || t('messages.actions.openTarget') }}
        </v-btn>
      </p>
      <p class="message-detail__body">{{ detail.content }}</p>
    </article>
    <div v-else-if="loadFailed" class="message-empty">
      <StateIllustration name="error" />
      <h2>{{ t('messages.errors.loadFailedTitle') }}</h2>
      <p>{{ t('messages.errors.loadFailedText') }}</p>
    </div>
    <div v-else class="message-empty">
      <StateIllustration name="no-messages" />
      <h2>{{ t('messages.empty.title') }}</h2>
      <p>{{ t('messages.empty.text') }}</p>
    </div>
    </v-card>
    <MessagesDrawers
      ref="messageDrawer"
      @deleteAll="clearDetail"
      @select="onSelect"/>
  </div>
</template>

<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import {computed, ref} from 'vue';
import MessagesDrawers from '@/components/messages/Drawers.vue'
import confirmDialog from '@/scripts/utils/confirmDialog'
import message from "@/scripts/utils/message";
import {deleteByIdApi, getByIdApi} from "@/shared/api/message";
import {useI18n} from "vue-i18n";
import { unwrapApiResponse } from "@/shared/api/response";
import { safeInternalRedirect } from "@/shared/utils/safeNavigation";

interface MessageDetail {
  id: number
  title: string
  content: string
  linkUrl: string
  linkLabel: string
  createTime: string
  read: boolean
}

const detail = ref<MessageDetail | null>(null)
const loadFailed = ref(false)
const {t, locale} = useI18n()

// 后端已校验站内路径，这里再按前端导航契约做一次纵深防御
const linkTarget = computed(() =>
  detail.value ? safeInternalRedirect(detail.value.linkUrl) : null,
)

const messageDrawer = ref()


const currentId = ref<string | number | null>(null)
let detailRequestSeq = 0

const formatTime = (value: string) => {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return new Intl.DateTimeFormat(locale.value, {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).format(parsed)
}

const clearDetail = () => {
  detail.value = null
  loadFailed.value = false
  currentId.value = null
}

const getById = async () => {
  const messageId = currentId.value
  if (messageId === null) {
    clearDetail()
    return false
  }
  const requestSeq = ++detailRequestSeq
  loadFailed.value = false
  try {
    const r = await getByIdApi(messageId)
    if (requestSeq !== detailRequestSeq || currentId.value !== messageId) return false
    const value = unwrapApiResponse(r)
    if (!value || typeof value !== 'object') {
      detail.value = null
      loadFailed.value = true
      return false
    }
    detail.value = value as MessageDetail
    messageDrawer.value?.markRead?.(messageId)
    return true
  } catch {
    if (requestSeq !== detailRequestSeq || currentId.value !== messageId) return false
    detail.value = null
    loadFailed.value = true
    return false
  }
}

const onSelect = (id: string | number) => {
  currentId.value = id
  void getById()
}

const delMessage = () => {
  if (currentId.value === null) {
    return
  }
  confirmDialog(t('messages.dialogs.deleteCurrentTitle'), t('messages.dialogs.deleteText'), () => {
    deleteByIdApi(currentId.value!).then((r) => {
      message.showApiSuccess(null, r, 'api.message.deleted')
      clearDetail()
      if (messageDrawer.value?.refreshAndSelectFirst) {
        messageDrawer.value.refreshAndSelectFirst()
      } else {
        messageDrawer.value?.getList?.()
      }
    })
  })
}

</script>

<style scoped>
.messages-workspace {
  display: flex;
  align-items: stretch;
  min-height: 620px;
  width: 100%;
}

.content-card {
  position: relative;
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  min-width: 0;
  border: 0;
  border-radius: 0;
  border-right: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  background: transparent;
  box-shadow: none;
}

.messages-workspace :deep(.message-drawer) {
  display: flex;
  flex: 0 0 360px;
  flex-direction: column;
  width: 360px;
  max-width: 100%;
  min-width: 0;
  padding: 16px;
}

.message-detail {
  width: 100%;
  padding: 24px 28px;
}

.message-detail__header {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.message-detail__header-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.message-detail__heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
  flex: 1 1 auto;
  min-width: 0;
}

.message-detail__title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.message-detail__time {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  white-space: nowrap;
}

.message-detail__action {
  margin: 20px 0 0;
}

.message-detail__body {
  margin: 20px 0 0;
  font-size: 14px;
  line-height: 1.75;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.message-empty {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 320px;
  padding: 24px;
  color: rgba(var(--v-theme-on-surface), 0.54);
  text-align: center;
}

.message-empty h2 {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.78);
  font-size: 20px;
  font-weight: 700;
}

.message-empty p {
  max-width: 320px;
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
}

.message-empty .v-icon {
  opacity: 0.6;
}

@media screen and (max-width: 960px) {
  .messages-workspace {
    flex-direction: column-reverse;
    min-height: auto;
  }

  .content-card {
    border-right: 0;
    border-top: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  }

  .messages-workspace :deep(.message-drawer) {
    flex: 0 0 auto;
    width: 100%;
  }
}

@media screen and (max-width: 600px) {
  .message-detail {
    padding: 16px;
  }
}
</style>
