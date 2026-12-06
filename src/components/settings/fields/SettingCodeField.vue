<script setup lang="ts">
/**
 * 增强型代码编辑器设置项（ui.component = "code" | "json" 或 textarea + language）。
 *
 * 在共享 Monaco CodeEditor 外提供紧凑工具条：语言标签、JSON 格式化、一键复制、
 * LLM 智能补全（带撤销）与高度展开切换。
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import type { EditorLanguage, EditorSchemaId } from '@/shared/editor/types'
import message from '@/scripts/utils/message.js'
import { requestSettingLlmAssist } from './settingLlmAssist'

const props = withDefaults(defineProps<{
  modelValue?: string
  fieldKey: string
  label?: string
  language?: EditorLanguage
  height?: number
  readOnly?: boolean
  schemaId?: EditorSchemaId
  templateParams?: string[]
  remoteValidation?: string
  errorMessages?: string[]
  llmAssist?: boolean
  llmPrompt?: string
  contextSummary?: string
}>(), {
  modelValue: '',
  label: '',
  language: 'plaintext',
  height: 200,
  readOnly: false,
  errorMessages: () => [],
  llmAssist: true,
  llmPrompt: '',
  contextSummary: '',
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const { t } = useI18n()
const expanded = ref(false)
const llmLoading = ref(false)
const previousValue = ref<string | null>(null)

const effectiveHeight = computed(() => (expanded.value ? Math.max(props.height, 420) : props.height))
const canFormat = computed(() => props.language === 'json' && !props.readOnly)

function formatCode() {
  if (!canFormat.value) return
  try {
    const parsed = JSON.parse(props.modelValue || '{}')
    emit('update:modelValue', JSON.stringify(parsed, null, 2))
  } catch {
    message.showWarning(null, t('settings.fieldWidgets.formatInvalidJson'))
  }
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(props.modelValue || '')
    message.showSuccess(null, t('settings.fieldWidgets.copied'))
  } catch {
    message.showError(null, t('settings.fieldWidgets.copyFailed'))
  }
}

async function runLlmAssist() {
  if (props.readOnly || llmLoading.value) return
  llmLoading.value = true
  try {
    const res = await requestSettingLlmAssist({
      fieldKey: props.fieldKey,
      fieldLabel: props.label || props.fieldKey,
      currentValue: props.modelValue || '',
      language: props.language,
      prompt: props.llmPrompt,
      contextSummary: props.contextSummary,
    })
    if (!res.ok || !res.text) {
      message.showWarning(null, res.message || t('settings.fieldWidgets.llmUnavailable'))
      return
    }
    previousValue.value = props.modelValue || ''
    const nextValue = props.modelValue ? `${props.modelValue}\n${res.text}` : res.text
    emit('update:modelValue', nextValue)
    message.showSuccess(null, t('settings.fieldWidgets.llmApplied'))
  } finally {
    llmLoading.value = false
  }
}

function undoLlmAssist() {
  if (previousValue.value === null) return
  emit('update:modelValue', previousValue.value)
  previousValue.value = null
}
</script>

<template>
  <div class="setting-code-field">
    <div class="setting-code-field__toolbar">
      <v-chip size="x-small" variant="tonal" color="primary" class="setting-code-field__lang">
        {{ language.toUpperCase() }}
      </v-chip>
      <div class="setting-code-field__actions">
        <v-btn
          v-if="previousValue !== null && !readOnly"
          size="x-small"
          variant="text"
          prepend-icon="mdi-undo"
          @click="undoLlmAssist"
        >
          {{ t('settings.fieldWidgets.undo') }}
        </v-btn>
        <v-btn
          v-if="llmAssist && !readOnly"
          size="x-small"
          variant="tonal"
          color="primary"
          prepend-icon="mdi-auto-fix"
          :loading="llmLoading"
          @click="runLlmAssist"
        >
          {{ t('settings.fieldWidgets.llmAssist') }}
        </v-btn>
        <v-btn
          v-if="canFormat"
          size="x-small"
          variant="text"
          prepend-icon="mdi-code-json"
          @click="formatCode"
        >
          {{ t('settings.fieldWidgets.format') }}
        </v-btn>
        <v-btn
          size="x-small"
          variant="text"
          icon="mdi-content-copy"
          :title="t('common.actions.copy')"
          @click="copyCode"
        />
        <v-btn
          size="x-small"
          variant="text"
          :icon="expanded ? 'mdi-arrow-collapse-vertical' : 'mdi-arrow-expand-vertical'"
          :title="expanded ? t('settings.fieldWidgets.collapseEditor') : t('settings.fieldWidgets.expandEditor')"
          @click="expanded = !expanded"
        />
      </div>
    </div>

    <CodeEditor
      :model-value="modelValue"
      :language="language"
      :label="label"
      hide-label
      :height="effectiveHeight"
      :read-only="readOnly"
      :schema-id="schemaId"
      :template-params="templateParams"
      :remote-validation="remoteValidation"
      :error-messages="errorMessages"
      :instance-key="fieldKey"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>

<style scoped>
.setting-code-field {
  display: grid;
  gap: 6px;
}

.setting-code-field__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.setting-code-field__lang {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-weight: 700;
}

.setting-code-field__actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
</style>
