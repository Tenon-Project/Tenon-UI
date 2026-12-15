<template>
  <div class="tpl-manager">
    <aside class="tpl-sidebar">
      <div class="tpl-sidebar__header">
        <v-text-field
          v-model="search"
          :placeholder="t('messages.templates.searchPlaceholder')"
          prepend-inner-icon="mdi-magnify"
          density="compact"
          variant="outlined"
          clearable
          hide-details
        />
        <v-btn
          color="primary"
          variant="flat"
          size="small"
          icon="mdi-plus"
          :title="t('messages.templates.createCustom')"
          @click="createDialog = true"
        />
      </div>

      <div v-if="loading" class="pa-3">
        <v-skeleton-loader type="list-item-two-line@5" />
      </div>

      <div v-else class="tpl-list">
        <button
          v-for="tpl in filteredTemplates"
          :key="tpl.key"
          type="button"
          class="tpl-item"
          :class="{ 'tpl-item--active': activeKey === tpl.key }"
          @click="selectTemplate(tpl)"
        >
          <div class="tpl-item__top">
            <span class="tpl-item__name">{{ displayTemplateName(tpl) }}</span>
            <v-chip
              v-if="tpl.hasOverride"
              size="x-small"
              color="primary"
              variant="tonal"
              label
            >
              {{ t('messages.templates.overridden') }}
            </v-chip>
          </div>
          <div class="tpl-item__sub">
            <span class="tpl-item__key">{{ tpl.key }}</span>
            <v-chip size="x-small" variant="outlined" label>{{ tpl.ownerType }}</v-chip>
          </div>
        </button>
      </div>
    </aside>

    <section class="tpl-editor">
      <div v-if="!draft" class="tpl-empty">
        <v-icon icon="mdi-file-document-edit-outline" size="48" />
        <p>{{ t('messages.templates.selectHint') }}</p>
      </div>

      <template v-else>
        <header class="tpl-editor__header">
          <div>
            <h3 class="tpl-editor__title">{{ displayTemplateName(draft) }}</h3>
            <span class="tpl-editor__key">{{ draft.key }}</span>
          </div>
          <div class="tpl-editor__actions">
            <v-btn
              v-if="draft.hasOverride || draft.isCustom"
              size="small"
              variant="text"
              color="warning"
              prepend-icon="mdi-restore"
              :loading="resetting"
              @click="handleResetOrDelete"
            >
              {{ draft.isCustom ? t('common.actions.delete') : t('messages.templates.resetDefault') }}
            </v-btn>
            <v-btn
              size="small"
              color="primary"
              variant="flat"
              prepend-icon="mdi-content-save-outline"
              :loading="saving"
              @click="handleSave"
            >
              {{ t('common.actions.save') }}
            </v-btn>
          </div>
        </header>

        <v-tabs v-model="activeChannelTab" density="compact" color="primary" class="tpl-tabs">
          <v-tab v-if="!isGlobalEmail" value="general">{{ t('messages.templates.tabs.general') }}</v-tab>
          <v-tab value="email" prepend-icon="mdi-email-edit-outline">{{ t('messages.templates.tabs.email') }}</v-tab>
          <v-tab v-if="!isGlobalEmail && hasSmsChannel" value="aliyun_sms" prepend-icon="mdi-cellphone-message">{{ t('messages.templates.tabs.sms') }}</v-tab>
          <v-tab v-if="!isGlobalEmail && hasFeishuChannel" value="feishu" prepend-icon="mdi-message-processing-outline">{{ t('messages.templates.tabs.feishu') }}</v-tab>
          <v-tab v-if="!isGlobalEmail && hasWecomChannel" value="wecom" prepend-icon="mdi-wechat">{{ t('messages.templates.tabs.wecom') }}</v-tab>
        </v-tabs>

        <div class="tpl-editor__body">
          <div v-if="activeChannelTab === 'general' && !isGlobalEmail" class="tpl-form">
            <div class="tpl-form__grid">
              <v-text-field
                v-model="draft.name"
                :label="t('messages.templates.name')"
                density="compact"
                variant="outlined"
                hide-details
              />
              <v-select
                v-model="draft.level"
                :items="levelOptions"
                item-title="label"
                item-value="value"
                :label="t('messages.compose.level')"
                density="compact"
                variant="outlined"
                hide-details
              />
              <v-select
                v-model="draft.channels"
                :items="meta.channels"
                item-title="title"
                item-value="value"
                :label="t('messages.templates.defaultChannels')"
                multiple
                chips
                density="compact"
                variant="outlined"
                hide-details
              />
              <v-switch
                v-model="draft.enabled"
                :label="t('messages.templates.enabled')"
                color="primary"
                density="compact"
                hide-details
              />
            </div>

            <v-text-field
              v-model="draft.titleTemplate"
              :label="t('messages.templates.titleTemplate')"
              density="comfortable"
              variant="outlined"
              hide-details
            />

            <v-textarea
              v-model="draft.contentTemplate"
              :label="t('messages.templates.contentTemplate')"
              rows="5"
              auto-grow
              density="comfortable"
              variant="outlined"
              hide-details
            />

            <v-text-field
              v-model="draft.linkLabelTemplate"
              :label="t('messages.compose.linkLabel')"
              density="compact"
              variant="outlined"
              hide-details
            />
          </div>

          <div v-else-if="activeChannelTab === 'email'">
            <EmailTemplateVisualEditor
              :format-mode="emailChannelDraft.format === 'html' ? 'html' : 'visual'"
              :subject-template="emailChannelDraft.titleTemplate"
              :html-template="emailChannelDraft.contentTemplate"
              :design-schema="emailChannelDraft.designSchema"
              :level="draft.level"
              :variables="draft.variables"
              @update:format-mode="emailChannelDraft.format = $event"
              @update:subject-template="emailChannelDraft.titleTemplate = $event"
              @update:html-template="emailChannelDraft.contentTemplate = $event"
              @update:design-schema="emailChannelDraft.designSchema = $event"
            />
          </div>

          <div v-else-if="activeChannelTab === 'aliyun_sms'" class="tpl-form">
            <v-switch
              v-model="smsChannelDraft.enabled"
              :label="t('messages.templates.enableChannel')"
              color="primary"
              density="compact"
              hide-details
            />
            <div class="tpl-form__grid">
              <v-text-field
                v-model="smsChannelDraft.externalTemplateCode"
                :label="t('messages.templates.smsTemplateCode')"
                placeholder="SMS_123456789"
                density="comfortable"
                variant="outlined"
                hide-details
              />
              <v-text-field
                v-model="smsChannelDraft.signName"
                :label="t('messages.templates.smsSignName')"
                density="comfortable"
                variant="outlined"
                hide-details
              />
            </div>
            <v-textarea
              v-model="smsParamMappingText"
              :label="t('messages.templates.smsParamMapping')"
              placeholder='{"node": "{node_name}", "title": "{title}"}'
              rows="5"
              density="comfortable"
              variant="outlined"
              :hint="t('messages.templates.smsParamMappingHint')"
              persistent-hint
            />
          </div>

          <div v-else-if="activeChannelTab === 'feishu' || activeChannelTab === 'wecom'" class="tpl-form">
            <v-switch
              v-model="imChannelDraft.enabled"
              :label="t('messages.templates.enableChannel')"
              color="primary"
              density="compact"
              hide-details
            />
            <v-select
              v-model="imChannelDraft.format"
              :items="activeChannelTab === 'feishu' ? feishuFormats : wecomFormats"
              item-title="label"
              item-value="value"
              :label="t('messages.templates.channelFormat')"
              density="compact"
              variant="outlined"
              hide-details
            />
            <v-text-field
              v-model="imChannelDraft.titleTemplate"
              :label="t('messages.templates.titleTemplate')"
              density="comfortable"
              variant="outlined"
              hide-details
            />
            <v-textarea
              v-model="imChannelDraft.contentTemplate"
              :label="t('messages.templates.contentTemplate')"
              rows="5"
              auto-grow
              density="comfortable"
              variant="outlined"
              hide-details
            />
          </div>
        </div>
      </template>
    </section>

    <v-dialog v-model="createDialog" max-width="480">
      <v-card rounded="lg">
        <v-card-title>{{ t('messages.templates.createCustom') }}</v-card-title>
        <v-card-text class="d-flex flex-column ga-3">
          <v-text-field
            v-model="newForm.key"
            :label="t('messages.templates.templateKey')"
            placeholder="ops.maintenance_notice"
            density="comfortable"
            variant="outlined"
            hide-details
          />
          <v-text-field
            v-model="newForm.name"
            :label="t('messages.templates.name')"
            density="comfortable"
            variant="outlined"
            hide-details
          />
          <v-text-field
            v-model="newForm.titleTemplate"
            :label="t('messages.templates.titleTemplate')"
            density="comfortable"
            variant="outlined"
            hide-details
          />
          <v-textarea
            v-model="newForm.contentTemplate"
            :label="t('messages.templates.contentTemplate')"
            rows="3"
            density="comfortable"
            variant="outlined"
            hide-details
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="createDialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="creating" @click="handleCreate">
            {{ t('common.actions.create') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { unwrapApiResponse } from '@/shared/api/response'
import {
  createMessageTemplateApi,
  deleteOrResetMessageTemplateApi,
  getMessageTemplatesApi,
  updateMessageTemplateApi,
  type ChannelTemplateItem,
  type MessageTemplateItem,
} from '@/shared/api/message'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'
import EmailTemplateVisualEditor from './EmailTemplateVisualEditor.vue'

const GLOBAL_EMAIL_KEY = '__email_default__'

const { t } = useI18n()
const { meta, refreshMeta } = useMessageCenter()

const templates = ref<MessageTemplateItem[]>([])
const loading = ref(false)
const search = ref('')
const activeKey = ref<string>('')
const draft = ref<MessageTemplateItem | null>(null)
const activeChannelTab = ref('general')
const smsParamMappingText = ref('{}')
const saving = ref(false)
const resetting = ref(false)

const createDialog = ref(false)
const creating = ref(false)
const newForm = reactive({
  key: '',
  name: '',
  titleTemplate: '',
  contentTemplate: '',
})

const isGlobalEmail = computed(() => draft.value?.key === GLOBAL_EMAIL_KEY)

const enabledChannelIds = computed(() => new Set(
  meta.value.channels.filter((ch) => ch.enabled).map((ch) => ch.value),
))
const hasSmsChannel = computed(() => enabledChannelIds.value.has('aliyun_sms'))
const hasFeishuChannel = computed(() => enabledChannelIds.value.has('feishu'))
const hasWecomChannel = computed(() => enabledChannelIds.value.has('wecom'))

const levelOptions = computed(() => [
  { value: 'info', label: t('messages.levels.info') },
  { value: 'success', label: t('messages.levels.success') },
  { value: 'warning', label: t('messages.levels.warning') },
  { value: 'error', label: t('messages.levels.error') },
])

const feishuFormats = [
  { value: 'card', label: '交互卡片（按级别配色）' },
  { value: 'text', label: '纯文本' },
]

const wecomFormats = [
  { value: 'markdown', label: 'Markdown' },
  { value: 'text', label: '纯文本（支持 @ 手机号）' },
]

const displayTemplateName = (tpl: MessageTemplateItem) => {
  if (tpl.name) return tpl.name
  if (tpl.nameKey) {
    const translated = t(tpl.nameKey)
    if (translated && translated !== tpl.nameKey) return translated
  }
  return tpl.key
}

const filteredTemplates = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return templates.value
  return templates.value.filter((tpl) =>
    tpl.key.toLowerCase().includes(q)
    || displayTemplateName(tpl).toLowerCase().includes(q),
  )
})

const ensureChannelDraft = (channelId: string, defaultFormat = 'text'): ChannelTemplateItem => {
  if (!draft.value) {
    return {
      channelId,
      enabled: true,
      format: defaultFormat,
      titleTemplate: '',
      contentTemplate: '',
      designSchema: {},
      externalTemplateCode: '',
      signName: '',
      paramMapping: {},
    }
  }
  if (!draft.value.channelTemplates[channelId]) {
    draft.value.channelTemplates[channelId] = {
      channelId,
      enabled: true,
      format: defaultFormat,
      titleTemplate: '',
      contentTemplate: '',
      designSchema: {},
      externalTemplateCode: '',
      signName: '',
      paramMapping: {},
    }
  }
  return draft.value.channelTemplates[channelId]
}

const emailChannelDraft = computed(() => ensureChannelDraft('email', 'visual'))
const smsChannelDraft = computed(() => ensureChannelDraft('aliyun_sms', 'text'))
const imChannelDraft = computed(() =>
  ensureChannelDraft(activeChannelTab.value === 'wecom' ? 'wecom' : 'feishu', activeChannelTab.value === 'feishu' ? 'card' : 'markdown'),
)

const selectTemplate = (tpl: MessageTemplateItem) => {
  activeKey.value = tpl.key
  draft.value = JSON.parse(JSON.stringify(tpl)) as MessageTemplateItem
  activeChannelTab.value = tpl.key === GLOBAL_EMAIL_KEY ? 'email' : 'general'
  const sms = draft.value.channelTemplates.aliyun_sms
  smsParamMappingText.value = JSON.stringify(sms?.paramMapping || {}, null, 2)
}

const loadTemplates = async (preferKey?: string) => {
  loading.value = true
  try {
    const res = await getMessageTemplatesApi()
    const data = unwrapApiResponse<{ list?: MessageTemplateItem[] }>(res)
    templates.value = Array.isArray(data?.list) ? data.list : []
    const target = templates.value.find((item) => item.key === (preferKey || activeKey.value)) || templates.value[0]
    if (target) selectTemplate(target)
  } finally {
    loading.value = false
  }
}

const handleSave = async () => {
  if (!draft.value) return
  if (hasSmsChannel.value && draft.value.channelTemplates.aliyun_sms) {
    try {
      const parsed = JSON.parse(smsParamMappingText.value || '{}')
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        draft.value.channelTemplates.aliyun_sms.paramMapping = parsed
      }
    } catch {
      message.showError(null, t('messages.templates.invalidJson'))
      return
    }
  }
  saving.value = true
  try {
    await updateMessageTemplateApi(draft.value.key, {
      name: draft.value.name,
      description: draft.value.description,
      category: draft.value.category,
      level: draft.value.level,
      titleTemplate: draft.value.titleTemplate,
      contentTemplate: draft.value.contentTemplate,
      linkLabelTemplate: draft.value.linkLabelTemplate,
      enabled: draft.value.enabled,
      channels: draft.value.channels,
      variables: draft.value.variables,
      channelTemplates: draft.value.channelTemplates,
    })
    message.showSuccess(null, t('messages.templates.saved'))
    await loadTemplates(draft.value.key)
  } catch (err: any) {
    message.showApiError(null, err?.response?.data || err)
  } finally {
    saving.value = false
  }
}

const handleResetOrDelete = async () => {
  if (!draft.value) return
  resetting.value = true
  try {
    const key = draft.value.key
    await deleteOrResetMessageTemplateApi(key)
    message.showSuccess(null, t('messages.templates.resetSuccess'))
    await loadTemplates(draft.value.isCustom ? undefined : key)
  } catch (err: any) {
    message.showApiError(null, err?.response?.data || err)
  } finally {
    resetting.value = false
  }
}

const handleCreate = async () => {
  if (!newForm.key.trim()) return
  creating.value = true
  try {
    await createMessageTemplateApi({
      key: newForm.key.trim(),
      name: newForm.name.trim() || newForm.key.trim(),
      category: 'announcement',
      level: 'info',
      titleTemplate: newForm.titleTemplate,
      contentTemplate: newForm.contentTemplate,
      enabled: true,
    })
    const createdKey = newForm.key.trim()
    newForm.key = ''
    newForm.name = ''
    newForm.titleTemplate = ''
    newForm.contentTemplate = ''
    createDialog.value = false
    message.showSuccess(null, t('messages.templates.created'))
    await loadTemplates(createdKey)
  } catch (err: any) {
    message.showApiError(null, err?.response?.data || err)
  } finally {
    creating.value = false
  }
}

onMounted(() => {
  void refreshMeta(true)
  void loadTemplates()
})
</script>

<style scoped>
.tpl-manager {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  min-height: 620px;
}

.tpl-sidebar {
  display: flex;
  flex-direction: column;
  border-right: 1px solid rgba(var(--v-border-color), 0.14);
}

.tpl-sidebar__header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}

.tpl-list {
  flex: 1 1 auto;
  overflow-y: auto;
}

.tpl-item {
  width: 100%;
  padding: 11px 14px;
  border: 0;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.08);
  background: transparent;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.tpl-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.tpl-item--active {
  background: rgba(var(--v-theme-primary), 0.1);
}

.tpl-item__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tpl-item__name {
  font-size: 13.5px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tpl-item__sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.tpl-item__key {
  font-size: 11.5px;
  color: rgba(var(--v-theme-on-surface), 0.56);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tpl-editor {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.tpl-editor__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 20px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
}

.tpl-editor__title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}

.tpl-editor__key {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.tpl-editor__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tpl-tabs {
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  padding: 0 12px;
}

.tpl-editor__body {
  padding: 18px 20px;
  flex: 1 1 auto;
  overflow-y: auto;
}

.tpl-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.tpl-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: center;
}

.tpl-empty {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: rgba(var(--v-theme-on-surface), 0.56);
}

@media screen and (max-width: 960px) {
  .tpl-manager {
    grid-template-columns: 1fr;
  }

  .tpl-sidebar {
    border-right: 0;
    border-bottom: 1px solid rgba(var(--v-border-color), 0.14);
    max-height: 260px;
  }

  .tpl-form__grid {
    grid-template-columns: 1fr;
  }
}
</style>
