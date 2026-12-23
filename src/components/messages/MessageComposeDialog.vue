<template>
  <v-dialog v-model="dialogModel" max-width="640" persistent>
    <v-card rounded="lg">
      <v-card-title class="compose-header">
        <div class="compose-header__title">
          <v-icon icon="mdi-send-outline" color="primary" size="20" />
          <span>{{ t('messages.compose.title') }}</span>
        </div>
        <v-btn icon="mdi-close" variant="text" size="small" @click="dialogModel = false" />
      </v-card-title>

      <v-divider />

      <v-card-text class="compose-body">
        <v-btn-toggle
          v-model="form.targetType"
          mandatory
          divided
          density="compact"
          variant="outlined"
          color="primary"
          class="mb-4"
        >
          <v-btn value="all">{{ t('messages.compose.targetAll') }}</v-btn>
          <v-btn value="groups">{{ t('messages.compose.targetGroups') }}</v-btn>
          <v-btn value="users">{{ t('messages.compose.targetUsers') }}</v-btn>
        </v-btn-toggle>

        <v-autocomplete
          v-if="form.targetType === 'groups'"
          v-model="form.groupIds"
          :items="recipients.groups"
          item-title="name"
          item-value="id"
          :label="t('messages.compose.selectGroups')"
          multiple
          chips
          closable-chips
          density="comfortable"
          variant="outlined"
          class="mb-3"
        />

        <v-autocomplete
          v-if="form.targetType === 'users'"
          v-model="form.userIds"
          :items="userItems"
          item-title="displayLabel"
          item-value="id"
          :label="t('messages.compose.selectUsers')"
          multiple
          chips
          closable-chips
          density="comfortable"
          variant="outlined"
          class="mb-3"
        />

        <div class="compose-grid mb-3">
          <v-select
            v-model="form.category"
            :items="categoryItems"
            item-title="label"
            item-value="id"
            :label="t('messages.compose.category')"
            density="comfortable"
            variant="outlined"
            hide-details
          />
          <v-select
            v-model="form.level"
            :items="levelItems"
            item-title="label"
            item-value="id"
            :label="t('messages.compose.level')"
            density="comfortable"
            variant="outlined"
            hide-details
          />
        </div>

        <v-select
          v-if="availableChannels.length > 1"
          v-model="form.channels"
          :items="availableChannels"
          item-title="title"
          item-value="value"
          :label="t('messages.compose.channels')"
          multiple
          chips
          density="comfortable"
          variant="outlined"
          class="mb-3"
        />

        <v-text-field
          v-model="form.title"
          :label="t('messages.fields.title')"
          :counter="100"
          maxlength="100"
          density="comfortable"
          variant="outlined"
          class="mb-3"
        />

        <v-textarea
          v-model="form.content"
          :label="t('messages.compose.content')"
          rows="5"
          auto-grow
          density="comfortable"
          variant="outlined"
          class="mb-3"
        />

        <div class="compose-grid">
          <v-text-field
            v-model="form.linkUrl"
            :label="t('messages.compose.linkUrl')"
            placeholder="/node_manager/cluster/workspace"
            density="compact"
            variant="outlined"
            hide-details
          />
          <v-text-field
            v-model="form.linkLabel"
            :label="t('messages.compose.linkLabel')"
            density="compact"
            variant="outlined"
            hide-details
          />
        </div>
        <details class="compose-preview" open>
          <summary>{{ t('messages.notice.preview') }}</summary>
          <MessageNotice :message="form" :category-label="composeCategoryLabel" preview />
        </details>
      </v-card-text>

      <v-divider />

      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn variant="text" @click="dialogModel = false">
          {{ t('common.actions.cancel') }}
        </v-btn>
        <v-btn
          color="primary"
          variant="flat"
          prepend-icon="mdi-send"
          :loading="submitting"
          :disabled="!canSubmit"
          @click="submit"
        >
          {{ t('messages.compose.submit') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { unwrapApiResponse } from '@/shared/api/response'
import {
  getMessageRecipientsApi,
  sendMessageApi,
  type MessageLevel,
  type MessageRecipientOptions,
} from '@/shared/api/message'
import { useMessageCenter } from '@/shared/composables/useMessageCenter'
import MessageNotice from './MessageNotice.vue'

const props = defineProps<{
  modelValue: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  sent: [deliveredCount: number]
}>()

const { t } = useI18n()
const { meta, resolveCategoryMeta } = useMessageCenter()

const dialogModel = computed({
  get: () => props.modelValue,
  set: (val: boolean) => emit('update:modelValue', val),
})

const submitting = ref(false)
const recipients = ref<MessageRecipientOptions>({ users: [], groups: [] })
const loadedRecipients = ref(false)

const form = reactive({
  targetType: 'all' as 'all' | 'groups' | 'users',
  userIds: [] as number[],
  groupIds: [] as number[],
  category: 'announcement',
  level: 'info' as MessageLevel,
  title: '',
  content: '',
  linkUrl: '',
  linkLabel: '',
  channels: ['site'] as string[],
})

const userItems = computed(() =>
  recipients.value.users.map((u) => ({
    ...u,
    displayLabel: u.realName ? `${u.realName} (${u.userName})` : u.userName,
  })),
)

const categoryItems = computed(() => {
  const composeCats = meta.value.categories.filter((c) => c.allowAdminCompose)
  const source = composeCats.length ? composeCats : meta.value.categories
  return source.map((c) => resolveCategoryMeta(c.id))
})

const composeCategoryLabel = computed(() => resolveCategoryMeta(form.category)?.label || form.category)

const levelItems = computed(() => [
  { id: 'info', label: t('messages.levels.info') },
  { id: 'success', label: t('messages.levels.success') },
  { id: 'warning', label: t('messages.levels.warning') },
  { id: 'error', label: t('messages.levels.error') },
])

const availableChannels = computed(() =>
  meta.value.channels.filter((c) => !c.disabled),
)

const canSubmit = computed(() => {
  if (!form.title.trim()) return false
  if (form.targetType === 'groups' && form.groupIds.length === 0) return false
  if (form.targetType === 'users' && form.userIds.length === 0) return false
  return true
})

watch(
  () => props.modelValue,
  async (open) => {
    if (open && !loadedRecipients.value) {
      try {
        const res = await getMessageRecipientsApi()
        const data = unwrapApiResponse<MessageRecipientOptions>(res)
        if (data && typeof data === 'object') {
          recipients.value = {
            users: Array.isArray(data.users) ? data.users : [],
            groups: Array.isArray(data.groups) ? data.groups : [],
          }
          loadedRecipients.value = true
        }
      } catch {
        // ignore
      }
    }
  },
)

const resetForm = () => {
  form.targetType = 'all'
  form.userIds = []
  form.groupIds = []
  form.category = 'announcement'
  form.level = 'info'
  form.title = ''
  form.content = ''
  form.linkUrl = ''
  form.linkLabel = ''
  form.channels = ['site']
}

const submit = async () => {
  if (!canSubmit.value) return
  submitting.value = true
  try {
    const res = await sendMessageApi({
      targetType: form.targetType,
      userIds: form.targetType === 'users' ? form.userIds : [],
      groupIds: form.targetType === 'groups' ? form.groupIds : [],
      category: form.category,
      level: form.level,
      title: form.title.trim(),
      content: form.content,
      linkUrl: form.linkUrl.trim(),
      linkLabel: form.linkLabel.trim(),
      channels: form.channels.length ? form.channels : ['site'],
    })
    const data = unwrapApiResponse<{ deliveredCount?: number }>(res)
    const count = Number(data?.deliveredCount ?? 0)
    message.showSuccess(null, t('messages.compose.sentSuccess', { count }))
    emit('sent', count)
    resetForm()
    dialogModel.value = false
  } catch (err: unknown) {
    const failure = err as { response?: { data?: { code?: string; data?: { failedChannels?: unknown } } } }
    const payload = failure?.response?.data
    const failedChannels = payload?.data?.failedChannels
    if (payload?.code === 'MESSAGE_DELIVERY_PARTIAL' && Array.isArray(failedChannels)) {
      form.channels = form.channels.filter((channel) => failedChannels.includes(channel))
      message.showWarning(null, t('messages.compose.partialFailure'))
      return
    }
    message.showApiError(null, payload || err)
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.compose-preview { margin-top:24px; padding:14px; background:rgba(var(--v-theme-on-surface), .035); border-radius:10px; }
.compose-preview summary { margin-bottom:12px; cursor:pointer; font-size:14px; font-weight:600; }
.compose-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
}

.compose-header__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
}

.compose-body {
  padding: 18px;
}

.compose-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

@media screen and (max-width: 600px) {
  .compose-grid {
    grid-template-columns: 1fr;
  }
}
</style>
