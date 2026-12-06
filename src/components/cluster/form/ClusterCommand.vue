<template>
  <ClusterCommandEditor
    v-if="editorReady"
    ref="editorRef"
    :model-value="shell"
    :language="editorLanguage"
    :read-only="disabled"
    :label="resolvedLabel"
    :label-icon="labelIcon"
    :hide-label="hideLabel"
    :height="height"
    :min-height="resolvedMinHeight"
    :max-height="maxHeight"
    :error-messages="displayErrorMessages"
    :template-params="templateParams"
    :remote-validation="remoteValidationStrategy"
    :instance-key="instanceKey"
    @update:model-value="handleChange"
    @validation-change="handleValidationChange"
  />
  <v-textarea
    v-else
    :model-value="shell"
    :readonly="disabled"
    :label="resolvedLabel"
    :error-messages="displayErrorMessages"
    variant="outlined"
    density="compact"
    auto-grow
    rows="6"
    class="cluster-command__fallback"
    @update:model-value="handleChange"
  />
</template>

<script setup lang="ts">
/**
 * 集群命令编辑器。
 *
 * 对外契约保持不变（v-model / props / defineExpose），内部改为薄包装
 * CodeEditor：Monaco 加载期间与失败时回退到等宽 textarea，保证命令始终可提交。
 */
import { computed, defineAsyncComponent, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type CodeEditor from '@/components/editor/CodeEditor.vue'
import type { EditorLanguage } from '@/shared/editor/types'

const { t } = useI18n()

const editorReady = ref(true)

/** Monaco 编辑器包装器，异步加载避免把 Monaco 拉进首屏依赖图。 */
const ClusterCommandEditor = defineAsyncComponent({
  loader: () => import('@/components/editor/CodeEditor.vue'),
  delay: 0,
  onError: () => {
    editorReady.value = false
  },
})

const editorRef = ref<InstanceType<typeof CodeEditor> | null>(null)
const shell = defineModel<string>({ default: '' })
const commandTooLong = computed(() => shell.value.length >= 8192)
/** 同页多实例的唯一键，保证每个命令编辑器拥有独立模型。 */
const instanceKey = `cluster-command-${Math.random().toString(36).slice(2, 10)}`
/** 后端在线校验产生的提示，与外部错误信息合并展示。 */
const validationMessages = ref<string[]>([])

const props = defineProps({
  /** 命令语法：sh（默认）、bat（cmd/batch）、powershell。 */
  lang: {
    type: String,
    default: 'sh',
  },
  /** 显式主题名，保留参数以兼容旧调用点，Monaco 主题统一跟随全局明暗。 */
  theme: {
    type: String,
    default: '',
  },
  /** 是否只读。 */
  disabled: {
    type: Boolean,
    default: false,
  },
  /** 外部错误信息。 */
  errorMessages: {
    type: Array as () => string[],
    default: () => [],
  },
  /** 顶部标签文案。 */
  label: {
    type: String,
    default: '',
  },
  /** 标签图标。 */
  labelIcon: {
    type: String,
    default: 'mdi-console-line',
  },
  /** 隐藏标签。 */
  hideLabel: {
    type: Boolean,
    default: false,
  },
  /** 最小高度。 */
  minHeight: {
    type: [Number, String],
    default: 0,
  },
  /** 固定高度；设置后优先于 min/max。 */
  height: {
    type: [Number, String],
    default: 0,
  },
  /** 最大高度。 */
  maxHeight: {
    type: [Number, String],
    default: 0,
  },
  /** 可用的模板参数名，用于 ${param} 补全。 */
  templateParams: {
    type: Array as () => string[],
    default: () => [],
  },
})

const resolvedLabel = computed(() => props.label || t('cluster.execution.fields.command'))

/**
 * 把外部传入的 `lang` 归一为编辑器语言。
 *
 * 历史调用点传的是 Ace 的 mode 名（`sh`），这里统一映射到 Monaco 的
 * languageId；Windows 场景传 `bat` 或 `powershell`。
 */
const editorLanguage = computed<EditorLanguage>(() => {
  const value = String(props.lang || '').toLowerCase()
  if (value === 'bat' || value === 'cmd' || value === 'batch') return 'bat'
  if (value === 'powershell' || value === 'ps1' || value === 'ps') return 'powershell'
  return 'shell'
})

/** 后端命令合法性校验只对 POSIX Shell 有意义，Windows 语法不送校验。 */
const remoteValidationStrategy = computed(() => (editorLanguage.value === 'shell' ? 'shell-command' : ''))

/** 未显式指定高度时给出可用下限，避免只读场景塌陷。 */
const resolvedMinHeight = computed(() => (props.minHeight ? props.minHeight : 200))

const displayErrorMessages = computed<string[]>(() => {
  const messages = props.errorMessages.map((item) => String(item))
  for (const message of validationMessages.value) messages.push(message)
  if (commandTooLong.value) messages.push(t('cluster.execution.messages.commandTooLong'))
  return messages
})

/**
 * 内容变更处理。
 *
 * @param value 新的命令文本。
 * @returns 无返回值。
 */
function handleChange(value: string): void {
  shell.value = value
}

/**
 * 编辑器诊断变化处理。
 *
 * 后端 `command-legal` 命中警告/禁用列表时，把提示并入错误信息展示。
 *
 * @param payload 诊断汇总。
 * @returns 无返回值。
 */
function handleValidationChange(payload: { diagnostics: { message: string; severity: string }[] }): void {
  validationMessages.value = payload.diagnostics
    .filter((item) => item.severity !== 'info')
    .map((item) => item.message)
}

/**
 * 直接设置命令内容。
 *
 * @param value 新命令。
 * @returns 无返回值。
 */
function setShell(value: string): void {
  shell.value = value
  editorRef.value?.setValue(value)
}

defineExpose({
  setShell,
  /**
   * 清空命令内容。
   *
   * @returns 无返回值。
   */
  clearShell(): void {
    setShell('')
  },
  /**
   * 在光标处插入文本。
   *
   * @param text 待插入文本。
   * @returns 无返回值。
   */
  insertText(text: string): void {
    editorRef.value?.insertText(text)
  },
  /**
   * 获取底层 Monaco 编辑器实例，仅限宿主内部使用。
   *
   * @returns Monaco 编辑器实例或 null。
   */
  getEditor() {
    return editorRef.value?.getEditor() ?? null
  },
  /**
   * 聚焦编辑器。
   *
   * @returns 无返回值。
   */
  focus(): void {
    editorRef.value?.focus()
  },
})
</script>

<style scoped>
.cluster-command__fallback :deep(textarea) {
  font-family: 'JetBrains Mono', 'Fira Code', 'Cascadia Code', 'SF Mono', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 13px;
  line-height: 1.5;
}
</style>
