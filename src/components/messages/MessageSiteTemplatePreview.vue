<template>
  <section class="site-preview" :aria-busy="loading">
    <div class="site-preview__label">
      <v-icon icon="mdi-eye-outline" size="18" />
      <strong>{{ t('messages.notice.preview') }}</strong>
      <span>{{ t('messages.notice.exampleData') }}</span>
    </div>
    <div v-if="loading" class="site-preview__loading"><v-skeleton-loader type="heading, paragraph" /></div>
    <div v-else-if="failed" role="status" class="site-preview__error">
      {{ t('messages.notice.previewError') }}
      <v-btn size="small" variant="text" @click="refresh">{{ t('messages.actions.retry') }}</v-btn>
    </div>
    <div v-else-if="rendered" class="site-preview__canvas">
      <MessageNotice :message="notice" :category-label="categoryLabel" preview />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { previewMessageTemplateApi, type MessageTemplateItem } from '@/shared/api/message'
import { unwrapApiResponse } from '@/shared/api/response'
import MessageNotice from './MessageNotice.vue'

const props = defineProps<{ template: MessageTemplateItem; categoryLabel: string }>()
const { t } = useI18n()
const rendered = ref<{ title: string; content: string } | null>(null)
const loading = ref(false)
const failed = ref(false)
let revision = 0
let timer: ReturnType<typeof setTimeout> | undefined
const examples = computed(() => Object.fromEntries(props.template.variables.map(variable => [
  variable.name,
  variable.example ?? ('{' + variable.name + '}'),
])))
const notice = computed(() => ({
  title: rendered.value?.title || '',
  content: rendered.value?.content || '',
  category: props.template.category,
  level: props.template.level,
  source: props.template.ownerId,
  templateKey: props.template.key,
  linkLabel: props.template.linkLabelTemplate,
}))

async function requestPreview(ownRevision: number) {
  try {
    const result = await previewMessageTemplateApi({
      channelId: 'site', format: 'text',
      titleTemplate: props.template.titleTemplate,
      contentTemplate: props.template.contentTemplate,
      level: props.template.level,
      variables: examples.value,
    })
    if (ownRevision !== revision) return
    const data = unwrapApiResponse<{ title?: string; content?: string }>(result)
    if (typeof data?.title !== 'string' || typeof data?.content !== 'string') throw new Error('Invalid preview')
    rendered.value = { title: data.title, content: data.content }
  } catch {
    if (ownRevision === revision) failed.value = true
  } finally {
    if (ownRevision === revision) loading.value = false
  }
}

function refresh() {
  const ownRevision = ++revision
  if (timer) clearTimeout(timer)
  rendered.value = null
  failed.value = false
  loading.value = true
  timer = setTimeout(() => { void requestPreview(ownRevision) }, 300)
}

watch(() => [
  props.template.key, props.template.titleTemplate, props.template.contentTemplate,
  props.template.level, JSON.stringify(examples.value),
], refresh, { immediate: true })
onBeforeUnmount(() => { revision++; if (timer) clearTimeout(timer) })
</script>

<style scoped>
.site-preview { margin-top: 8px; min-width: 0; }
.site-preview__label { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; font-size: 14px; margin-bottom: 12px; }
.site-preview__label span { margin-left: auto; font-size: 12px; color: rgba(var(--v-theme-on-surface), .72); }
.site-preview__canvas { display: flex; justify-content: center; padding: 16px; border-radius: 10px; background: rgba(var(--v-theme-on-surface), .045); }
.site-preview__error { padding: 16px; border: 1px solid rgba(var(--v-theme-error), .25); border-radius: 8px; }
.site-preview__loading { min-height: 160px; }
@media (max-width: 480px) { .site-preview__canvas { padding: 8px; } }
</style>
