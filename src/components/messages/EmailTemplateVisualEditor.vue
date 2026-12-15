<template>
  <div class="email-builder">
    <div class="email-builder__toolbar">
      <v-btn-toggle
        :model-value="formatMode"
        mandatory
        divided
        density="compact"
        variant="outlined"
        color="primary"
        @update:model-value="switchFormat"
      >
        <v-btn value="visual" prepend-icon="mdi-view-dashboard-edit-outline">
          {{ t('messages.emailBuilder.visualMode') }}
        </v-btn>
        <v-btn value="html" prepend-icon="mdi-code-tags">
          {{ t('messages.emailBuilder.htmlMode') }}
        </v-btn>
      </v-btn-toggle>

      <div class="email-builder__toolbar-right">
        <v-btn-toggle
          v-model="previewDevice"
          mandatory
          divided
          density="compact"
          variant="outlined"
        >
          <v-btn value="desktop" icon="mdi-monitor" :title="t('messages.emailBuilder.desktopPreview')" />
          <v-btn value="mobile" icon="mdi-cellphone" :title="t('messages.emailBuilder.mobilePreview')" />
        </v-btn-toggle>

        <v-btn
          size="small"
          variant="tonal"
          color="primary"
          prepend-icon="mdi-email-fast-outline"
          @click="testDialog = true"
        >
          {{ t('messages.emailBuilder.sendTest') }}
        </v-btn>
      </div>
    </div>

    <div class="email-builder__variables">
      <span class="email-builder__var-label">{{ t('messages.templates.availableVariables') }}：</span>
      <v-chip
        v-for="v in allVariables"
        :key="v.name"
        size="x-small"
        variant="tonal"
        color="primary"
        class="cursor-pointer"
        @click="copyVariable(v.name)"
      >
        {{ '{' + v.name + '}' }}
      </v-chip>
    </div>

    <div class="email-builder__workspace">
      <div class="email-builder__editor">
        <v-text-field
          :model-value="subjectTemplate"
          :label="t('messages.emailBuilder.subject')"
          density="compact"
          variant="outlined"
          class="mb-3"
          hide-details
          @update:model-value="$emit('update:subjectTemplate', String($event || ''))"
        />

        <template v-if="formatMode === 'visual'">
          <v-expansion-panels variant="accordion" class="mb-3">
            <v-expansion-panel :title="t('messages.emailBuilder.themeSettings')">
              <v-expansion-panel-text>
                <div class="theme-grid">
                  <label class="color-field">
                    <span>{{ t('messages.emailBuilder.accentColor') }}</span>
                    <input
                      type="color"
                      :value="localSchema.theme.accentColor"
                      @input="onThemeColorInput('accentColor', $event)"
                    />
                  </label>
                  <label class="color-field">
                    <span>{{ t('messages.emailBuilder.bgColor') }}</span>
                    <input
                      type="color"
                      :value="localSchema.theme.backgroundColor"
                      @input="onThemeColorInput('backgroundColor', $event)"
                    />
                  </label>
                  <v-switch
                    :model-value="localSchema.theme.showHeader"
                    :label="t('messages.emailBuilder.showHeader')"
                    density="compact"
                    color="primary"
                    hide-details
                    @update:model-value="updateTheme('showHeader', Boolean($event))"
                  />
                  <v-text-field
                    :model-value="localSchema.theme.headerTitle"
                    :label="t('messages.emailBuilder.headerTitle')"
                    density="compact"
                    variant="outlined"
                    hide-details
                    @update:model-value="updateTheme('headerTitle', String($event || ''))"
                  />
                  <v-text-field
                    :model-value="localSchema.theme.footerText"
                    :label="t('messages.emailBuilder.footerText')"
                    density="compact"
                    variant="outlined"
                    hide-details
                    class="theme-grid__full"
                    @update:model-value="updateTheme('footerText', String($event || ''))"
                  />
                </div>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>

          <div class="block-palette">
            <span class="block-palette__title">{{ t('messages.emailBuilder.addBlock') }}：</span>
            <v-btn size="x-small" variant="tonal" prepend-icon="mdi-format-header-2" @click="addBlock('heading')">{{ t('messages.emailBuilder.blocks.heading') }}</v-btn>
            <v-btn size="x-small" variant="tonal" prepend-icon="mdi-text" @click="addBlock('text')">{{ t('messages.emailBuilder.blocks.text') }}</v-btn>
            <v-btn size="x-small" variant="tonal" prepend-icon="mdi-alert-box-outline" @click="addBlock('callout')">{{ t('messages.emailBuilder.blocks.callout') }}</v-btn>
            <v-btn size="x-small" variant="tonal" prepend-icon="mdi-table" @click="addBlock('key_value')">{{ t('messages.emailBuilder.blocks.keyValue') }}</v-btn>
            <v-btn size="x-small" variant="tonal" prepend-icon="mdi-gesture-tap-button" @click="addBlock('button')">{{ t('messages.emailBuilder.blocks.button') }}</v-btn>
            <v-btn size="x-small" variant="tonal" prepend-icon="mdi-minus" @click="addBlock('divider')">{{ t('messages.emailBuilder.blocks.divider') }}</v-btn>
          </div>

          <div class="block-list">
            <v-card
              v-for="(block, idx) in localSchema.blocks"
              :key="block.id"
              variant="outlined"
              rounded="lg"
              class="block-item"
            >
              <div class="block-item__head">
                <v-chip size="x-small" color="primary" variant="tonal" label>
                  {{ t(`messages.emailBuilder.blocks.${block.type === 'key_value' ? 'keyValue' : block.type}`) }}
                </v-chip>
                <div class="block-item__controls">
                  <v-btn icon="mdi-arrow-up" size="x-small" variant="text" :disabled="idx === 0" @click="moveBlock(idx, -1)" />
                  <v-btn icon="mdi-arrow-down" size="x-small" variant="text" :disabled="idx === localSchema.blocks.length - 1" @click="moveBlock(idx, 1)" />
                  <v-btn icon="mdi-delete-outline" size="x-small" variant="text" color="error" @click="removeBlock(idx)" />
                </div>
              </div>

              <div v-if="block.type === 'heading'" class="block-item__fields">
                <v-text-field
                  v-model="block.text"
                  :label="t('messages.fields.title')"
                  density="compact"
                  variant="outlined"
                  hide-details
                  @update:model-value="emitSchema()"
                />
              </div>

              <div v-else-if="block.type === 'text'" class="block-item__fields">
                <v-textarea
                  v-model="block.text"
                  :label="t('messages.compose.content')"
                  rows="2"
                  auto-grow
                  density="compact"
                  variant="outlined"
                  hide-details
                  @update:model-value="emitSchema()"
                />
                <v-checkbox
                  v-model="block.muted"
                  :label="t('messages.emailBuilder.mutedText')"
                  density="compact"
                  hide-details
                  @update:model-value="emitSchema()"
                />
              </div>

              <div v-else-if="block.type === 'callout'" class="block-item__fields">
                <v-text-field
                  v-model="block.title"
                  :label="t('messages.fields.title')"
                  density="compact"
                  variant="outlined"
                  hide-details
                  @update:model-value="emitSchema()"
                />
                <v-textarea
                  v-model="block.text"
                  :label="t('messages.compose.content')"
                  rows="2"
                  auto-grow
                  density="compact"
                  variant="outlined"
                  hide-details
                  @update:model-value="emitSchema()"
                />
              </div>

              <div v-else-if="block.type === 'key_value'" class="block-item__fields">
                <div v-for="(row, rIdx) in (block.rows || [])" :key="rIdx" class="kv-row">
                  <v-text-field
                    v-model="row.label"
                    placeholder="字段名"
                    density="compact"
                    variant="outlined"
                    hide-details
                    @update:model-value="emitSchema()"
                  />
                  <v-text-field
                    v-model="row.value"
                    placeholder="{var}"
                    density="compact"
                    variant="outlined"
                    hide-details
                    @update:model-value="emitSchema()"
                  />
                  <v-btn icon="mdi-close" size="x-small" variant="text" @click="removeKvRow(block, rIdx)" />
                </div>
                <v-btn size="x-small" variant="text" prepend-icon="mdi-plus" @click="addKvRow(block)">
                  {{ t('messages.emailBuilder.addRow') }}
                </v-btn>
              </div>

              <div v-else-if="block.type === 'button'" class="block-item__fields block-item__fields--row">
                <v-text-field
                  v-model="block.label"
                  :label="t('messages.compose.linkLabel')"
                  density="compact"
                  variant="outlined"
                  hide-details
                  @update:model-value="emitSchema()"
                />
                <v-text-field
                  v-model="block.url"
                  :label="t('messages.compose.linkUrl')"
                  density="compact"
                  variant="outlined"
                  hide-details
                  @update:model-value="emitSchema()"
                />
              </div>
            </v-card>
          </div>
        </template>

        <template v-else>
          <div class="html-mode-actions">
            <v-btn size="x-small" variant="tonal" prepend-icon="mdi-auto-fix" @click="copyPreviewToHtml">
              {{ t('messages.emailBuilder.exportFromVisual') }}
            </v-btn>
          </div>
          <v-textarea
            :model-value="htmlTemplate"
            :label="t('messages.emailBuilder.htmlSource')"
            rows="14"
            density="compact"
            variant="outlined"
            class="html-source-textarea"
            hide-details
            @update:model-value="onHtmlInput"
          />
        </template>
      </div>

      <div class="email-builder__preview">
        <div class="preview-header">
          <span>{{ t('messages.emailBuilder.livePreview') }}</span>
          <v-progress-circular v-if="previewLoading" indeterminate size="14" width="2" color="primary" />
        </div>
        <div class="preview-stage" :class="`preview-stage--${previewDevice}`">
          <iframe
            class="preview-iframe"
            sandbox=""
            :srcdoc="previewHtml"
            :title="t('messages.emailBuilder.livePreview')"
          />
        </div>
      </div>
    </div>

    <v-dialog v-model="testDialog" max-width="420">
      <v-card rounded="lg">
        <v-card-title>{{ t('messages.emailBuilder.sendTest') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="testEmail"
            type="email"
            :label="t('messages.emailBuilder.testEmailAddress')"
            density="comfortable"
            variant="outlined"
            hide-details
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="testDialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="sendingTest" @click="handleSendTest">
            {{ t('messages.compose.submit') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import message from '@/scripts/utils/message'
import { debounce } from '@/scripts/utils/debounce'
import { unwrapApiResponse } from '@/shared/api/response'
import {
  previewMessageTemplateApi,
  sendTestEmailTemplateApi,
  type EmailBlockSchema,
  type EmailBlockType,
  type EmailDesignSchema,
  type MessageLevel,
  type MessageTemplateVariable,
} from '@/shared/api/message'

const props = defineProps<{
  formatMode: 'visual' | 'html'
  subjectTemplate: string
  htmlTemplate: string
  designSchema: EmailDesignSchema | Record<string, unknown>
  level: MessageLevel
  variables: MessageTemplateVariable[]
}>()

const emit = defineEmits<{
  'update:formatMode': [value: 'visual' | 'html']
  'update:subjectTemplate': [value: string]
  'update:htmlTemplate': [value: string]
  'update:designSchema': [value: EmailDesignSchema]
}>()

const { t } = useI18n()

const defaultSchema = (): EmailDesignSchema => ({
  version: 1,
  theme: {
    accentColor: '#1867C0',
    backgroundColor: '#F3F6FA',
    cardRadius: 12,
    showHeader: true,
    headerTitle: '{site_name}',
    footerText: '此邮件由 {site_name} 自动发送，请勿直接回复。',
  },
  blocks: [
    { id: 'greeting', type: 'heading', text: '你好，{recipient_name}', level: 'h2', align: 'left' },
    { id: 'summary', type: 'callout', tone: 'auto', title: '{title}', text: '{content}' },
    { id: 'cta', type: 'button', label: '{link_label}', url: '{action_url}', align: 'left', color: 'accent' },
    { id: 'divider-1', type: 'divider' },
    { id: 'meta-note', type: 'text', text: '发送时间：{created_at}', muted: true, align: 'left' },
  ],
})

const cloneSchema = (raw: unknown): EmailDesignSchema => {
  if (raw && typeof raw === 'object' && 'blocks' in raw && Array.isArray((raw as EmailDesignSchema).blocks)) {
    return JSON.parse(JSON.stringify(raw)) as EmailDesignSchema
  }
  return defaultSchema()
}

const localSchema = ref<EmailDesignSchema>(cloneSchema(props.designSchema))
const previewDevice = ref<'desktop' | 'mobile'>('desktop')
const previewHtml = ref('')
const previewLoading = ref(false)
const testDialog = ref(false)
const testEmail = ref('')
const sendingTest = ref(false)

const allVariables = computed<MessageTemplateVariable[]>(() => {
  const builtin: MessageTemplateVariable[] = [
    { name: 'site_name', example: 'Tenon' },
    { name: 'recipient_name', example: '管理员' },
    { name: 'title', example: '系统通知标题' },
    { name: 'content', example: '这是一条示例通知正文内容。' },
    { name: 'action_url', example: 'https://panel.example.com/message' },
    { name: 'link_label', example: '查看详情' },
    { name: 'created_at', example: '2026-11-28 22:00:00' },
  ]
  const seen = new Set(builtin.map((v) => v.name))
  const extra = (props.variables || []).filter((v) => !seen.has(v.name))
  return [...builtin, ...extra]
})

const sampleVariablesMap = computed(() => {
  const out: Record<string, string> = {}
  for (const v of allVariables.value) {
    if (v.example) out[v.name] = v.example
  }
  return out
})

const emitSchema = () => {
  emit('update:designSchema', JSON.parse(JSON.stringify(localSchema.value)))
  debouncedPreview()
}

const updateTheme = (key: keyof EmailDesignSchema['theme'], value: unknown) => {
  ;(localSchema.value.theme as Record<string, unknown>)[key] = value
  emitSchema()
}

const onThemeColorInput = (key: 'accentColor' | 'backgroundColor', event: Event) => {
  const target = event.target as HTMLInputElement | null
  if (target) updateTheme(key, target.value)
}

const addBlock = (type: EmailBlockType) => {
  const id = `${type}-${Date.now().toString(36)}`
  const presets: Record<EmailBlockType, EmailBlockSchema> = {
    heading: { id, type: 'heading', text: '{title}', level: 'h2', align: 'left' },
    text: { id, type: 'text', text: '{content}', muted: false, align: 'left' },
    callout: { id, type: 'callout', tone: 'auto', title: '{title}', text: '{content}' },
    key_value: { id, type: 'key_value', rows: [{ label: '节点', value: '{node_name}' }] },
    button: { id, type: 'button', label: '查看详情', url: '{action_url}', align: 'left', color: 'accent' },
    divider: { id, type: 'divider' },
    spacer: { id, type: 'spacer', height: 16 },
  }
  localSchema.value.blocks.push(presets[type])
  emitSchema()
}

const moveBlock = (index: number, delta: number) => {
  const next = index + delta
  if (next < 0 || next >= localSchema.value.blocks.length) return
  const [item] = localSchema.value.blocks.splice(index, 1)
  localSchema.value.blocks.splice(next, 0, item)
  emitSchema()
}

const removeBlock = (index: number) => {
  localSchema.value.blocks.splice(index, 1)
  emitSchema()
}

const addKvRow = (block: EmailBlockSchema) => {
  if (!block.rows) block.rows = []
  block.rows.push({ label: '', value: '' })
  emitSchema()
}

const removeKvRow = (block: EmailBlockSchema, idx: number) => {
  block.rows?.splice(idx, 1)
  emitSchema()
}

const switchFormat = (mode: 'visual' | 'html') => {
  emit('update:formatMode', mode)
  debouncedPreview()
}

const onHtmlInput = (val: string) => {
  emit('update:htmlTemplate', val)
  debouncedPreview()
}

let previewSeq = 0

const copyPreviewToHtml = async () => {
  try {
    const res = await previewMessageTemplateApi({
      channelId: 'email',
      format: 'visual',
      titleTemplate: props.subjectTemplate,
      designSchema: localSchema.value,
      level: props.level,
      variables: { __preserve_placeholders__: true },
    })
    const data = unwrapApiResponse<{ html?: string }>(res)
    if (data?.html) {
      emit('update:htmlTemplate', data.html)
      message.showSuccess(null, t('messages.emailBuilder.exportedHint'))
    }
  } catch (err: any) {
    message.showApiError(null, err?.response?.data || err)
  }
}

const copyVariable = async (name: string) => {
  const token = `{${name}}`
  try {
    await navigator.clipboard.writeText(token)
    message.showInfo(null, t('messages.templates.variableCopied', { token }))
  } catch {
    // ignore clipboard fallback
  }
}

const fetchPreview = async () => {
  const seq = ++previewSeq
  previewLoading.value = true
  try {
    const res = await previewMessageTemplateApi({
      channelId: 'email',
      format: props.formatMode,
      titleTemplate: props.subjectTemplate,
      contentTemplate: props.formatMode === 'html' ? props.htmlTemplate : '',
      designSchema: props.formatMode === 'visual' ? localSchema.value : {},
      level: props.level,
      variables: sampleVariablesMap.value,
    })
    if (seq !== previewSeq) return
    const data = unwrapApiResponse<{ html?: string }>(res)
    previewHtml.value = data?.html || ''
  } catch {
    // ignore transient preview error
  } finally {
    if (seq === previewSeq) {
      previewLoading.value = false
    }
  }
}

const debouncedPreview = debounce(fetchPreview, 350)

const handleSendTest = async () => {
  if (!testEmail.value.trim()) return
  sendingTest.value = true
  try {
    await sendTestEmailTemplateApi({
      recipientEmail: testEmail.value.trim(),
      subjectTemplate: props.subjectTemplate,
      format: props.formatMode,
      contentTemplate: props.formatMode === 'html' ? props.htmlTemplate : '',
      designSchema: props.formatMode === 'visual' ? localSchema.value : {},
      level: props.level,
      variables: sampleVariablesMap.value,
    })
    message.showSuccess(null, t('messages.emailBuilder.testSent'))
    testDialog.value = false
  } catch (err: any) {
    message.showApiError(null, err?.response?.data || err)
  } finally {
    sendingTest.value = false
  }
}

watch(
  () => props.designSchema,
  (next) => {
    const serializedNext = JSON.stringify(next || {})
    const serializedLocal = JSON.stringify(localSchema.value)
    if (serializedNext !== serializedLocal && next && 'blocks' in next) {
      localSchema.value = cloneSchema(next)
      debouncedPreview()
    }
  },
)

watch(
  () => [props.subjectTemplate, props.level, props.formatMode, JSON.stringify(props.variables || [])],
  () => {
    debouncedPreview()
  },
)

onMounted(() => {
  void fetchPreview()
})

onUnmounted(() => {
  debouncedPreview.cancel()
})
</script>

<style scoped>
.email-builder {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.email-builder__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.email-builder__toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.email-builder__variables {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.email-builder__var-label {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.65);
}

.email-builder__workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: 16px;
  min-height: 480px;
}

.email-builder__editor {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  align-items: center;
}

.theme-grid__full {
  grid-column: 1 / -1;
}

.color-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-border-color), 0.2);
}

.color-field input[type='color'] {
  width: 28px;
  height: 24px;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.block-palette {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}

.block-palette__title {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.65);
}

.block-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 440px;
  overflow-y: auto;
  padding-right: 2px;
}

.block-item {
  padding: 10px 12px;
}

.block-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.block-item__controls {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.block-item__fields {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.block-item__fields--row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.kv-row {
  display: grid;
  grid-template-columns: 1fr 1.2fr auto;
  gap: 6px;
  align-items: center;
}

.html-mode-actions {
  margin-bottom: 8px;
}

.html-source-textarea :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12.5px;
}

.email-builder__preview {
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 10px;
  overflow: hidden;
  background: rgba(var(--v-theme-surface-variant), 0.2);
}

.preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  font-size: 12.5px;
  font-weight: 600;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  background: rgb(var(--v-theme-surface));
}

.preview-stage {
  flex: 1 1 auto;
  display: flex;
  justify-content: center;
  padding: 12px;
  overflow: auto;
}

.preview-iframe {
  width: 100%;
  min-height: 440px;
  border: 0;
  border-radius: 8px;
  background: #ffffff;
  transition: opacity var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.preview-stage--desktop .preview-iframe {
  max-width: 100%;
}

.preview-stage--mobile .preview-iframe {
  max-width: 375px;
  box-shadow: 0 4px 20px rgba(15, 23, 42, 0.14);
}

@media screen and (max-width: 960px) {
  .email-builder__workspace {
    grid-template-columns: 1fr;
  }
}
</style>
