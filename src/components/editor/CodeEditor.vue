<template>
  <div class="code-editor" :style="rootStyle">
    <div v-if="!hideLabel && resolvedLabel" class="code-editor__label">
      <span>{{ resolvedLabel }}</span>
    </div>
    <div
      class="code-editor__frame"
      :class="{ 'code-editor__frame--error': hasError }"
    >
      <!--
        Monaco 在内部渲染 role="textbox" 的可编辑区，可见内容不在 input 元素里，
        无法用 toHaveValue 断言。这里把当前文本镜像到 data-* 属性上，供端到端
        测试稳定读取；可访问性名称通过 Monaco 的 ariaLabel 设置，避免与内部
        textarea 的 aria-label 重复。
      -->
      <div
        ref="hostRef"
        class="code-editor__host"
        role="group"
        :aria-label="resolvedLabel || undefined"
        :data-editor-language="language"
        :data-editor-value="mirroredValue"
      ></div>
      <div v-if="loadState === 'loading'" class="code-editor__overlay">
        <span class="code-editor__spinner" aria-hidden="true"></span>
        <span>{{ t('editor.state.loading') }}</span>
      </div>
      <div v-else-if="loadState === 'failed'" class="code-editor__overlay code-editor__overlay--failed">
        <span class="code-editor__overlay-text">{{ t('editor.state.loadFailed') }}</span>
        <button type="button" class="code-editor__retry" @click="retryLoad">{{ t('common.actions.retry') }}</button>
      </div>
    </div>
    <div class="code-editor__footer">
      <span v-if="displayError" class="code-editor__error">{{ displayError }}</span>
      <span v-else-if="remoteUnavailable" class="code-editor__warning">{{ t('editor.state.validationUnavailable') }}</span>
      <span v-else-if="localDiagnosticCount > 0" class="code-editor__warning">
        {{ t('editor.state.localDiagnostics', { count: localDiagnosticCount }) }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * 统一代码编辑器组件。
 *
 * 全站所有代码/结构化文本输入都通过这里使用 Monaco，页面与插件不直接引用
 * monaco-editor。组件负责：懒加载 Monaco、模型生命周期、Schema 关联、本地
 * 校验、后端实时校验、主题跟随与只读状态。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildModelUri, loadMonaco } from '@/shared/editor/monaco'
import type {
  MonacoDisposable,
  MonacoModule,
  MonacoPosition,
  MonacoStandaloneEditor,
  MonacoTextModel,
} from '@/shared/editor/monaco'
import { useMonacoTheme } from '@/shared/editor/useMonacoTheme'
import { runLocalValidation } from '@/shared/editor/validation/localValidators'
import { runRemoteValidation } from '@/shared/editor/validation/remoteValidation'
import { buildCommandCompletions } from '@/shared/editor/completion/shellCompletion'
import { isCommandLanguage } from '@/shared/editor/languages'
import { getEditorSchema } from '@/shared/editor/schemas'
import { registerInlineCompletionProvider } from '@/shared/editor/inlineCompletion'
import { loadInlineCompletionOptions } from '@/shared/editor/inlineCompletionConfig'
import type { InlineCompletionOptions } from '@/shared/editor/inlineCompletion'
import type { EditorDiagnostic, EditorLanguage, EditorSchemaId } from '@/shared/editor/types'

const props = withDefaults(defineProps<{
  /** 编辑器内容。 */
  modelValue?: string
  /** 语言标识，决定语法高亮与内置校验。 */
  language?: EditorLanguage
  /** 是否只读。 */
  readOnly?: boolean
  /** Disable AI inline completion for editors that contain private file contents. */
  inlineCompletion?: boolean
  /** 最小高度，数字按 px 处理。 */
  minHeight?: number | string
  /** 最大高度，数字按 px 处理。 */
  maxHeight?: number | string
  /** 固定高度，优先级高于 min/max。 */
  height?: number | string
  /** 顶部标签文案，为空时不渲染标签。 */
  label?: string
  /**
   * 标签图标（MDI 名称）。
   *
   * 保留该 prop 以兼容既有调用点；编辑器外壳刻意不渲染 Vuetify 图标组件，
   * 以免独立挂载时强依赖 Vuetify 插件。
   */
  labelIcon?: string
  /** 隐藏标签（调用方已在别处展示标题时使用）。 */
  hideLabel?: boolean
  /** 外部错误信息，优先于内部诊断展示。 */
  errorMessages?: string[]
  /** 业务 JSON Schema 标识，用于补全与结构校验。 */
  schemaId?: EditorSchemaId
  /** 可用的模板参数名，用于 `${param}` 补全。 */
  templateParams?: string[]
  /** 后端实时校验策略名。 */
  remoteValidation?: string
  /** 后端校验上下文中的节点 UUID。 */
  validationNodeUuid?: string
  /** 同页多实例的唯一键，用于隔离模型 URI。 */
  instanceKey?: string
  /** 传递给 Monaco 的额外选项。 */
  editorOptions?: Record<string, unknown>
}>(), {
  modelValue: '',
  language: 'plaintext',
  readOnly: false,
  inlineCompletion: true,
  minHeight: 200,
  maxHeight: 0,
  height: '',
  label: '',
  labelIcon: '',
  hideLabel: false,
  errorMessages: () => [],
  schemaId: undefined,
  templateParams: () => [],
  remoteValidation: '',
  validationNodeUuid: '',
  instanceKey: '',
  editorOptions: () => ({}),
})

const emit = defineEmits<{
  /** 内容变更。 */
  (event: 'update:modelValue', value: string): void
  /** 诊断变化，供父组件决定是否允许提交。 */
  (event: 'validation-change', payload: { diagnostics: EditorDiagnostic[]; hasError: boolean }): void
}>()

/**
 * 读取翻译函数。
 *
 * 组件在部分独立挂载场景（组件测试、预览页）可能没有安装 vue-i18n，
 * 此时回退为直接返回 key，避免为了让编辑器可挂载而强制父级安装插件。
 *
 * @returns 翻译函数。
 */
function resolveTranslator(): (key: string, params?: Record<string, unknown>) => string {
  try {
    const { t } = useI18n()
    return (key: string, params?: Record<string, unknown>) =>
      params ? String(t(key, params)) : String(t(key))
  } catch {
    return (key: string) => key
  }
}

const t = resolveTranslator()

const hostRef = ref<HTMLElement | null>(null)
/** 与编辑器内容同步的镜像值，供 data-* 属性输出，便于端到端断言。 */
const mirroredValue = ref(props.modelValue ?? '')
const loadState = ref<'idle' | 'loading' | 'ready' | 'failed'>('idle')

let monaco: MonacoModule | null = null
let editor: MonacoStandaloneEditor | null = null
let model: MonacoTextModel | null = null
let contentDisposable: MonacoDisposable | null = null
let blurDisposable: MonacoDisposable | null = null
let completionDisposable: MonacoDisposable | null = null
/** 行内补全 provider 的可释放句柄。 */
let inlineCompletionDisposable: MonacoDisposable | null = null
/** 行内补全配置，服务端未启用时为 enabled=false。 */
let inlineCompletionOptions: InlineCompletionOptions | null = null
let localMarkerOwner = ''
let remoteMarkerOwner = ''
let remoteTimer: ReturnType<typeof setTimeout> | null = null
let remoteRequestSeq = 0
let disposed = false

const localDiagnostics = ref<EditorDiagnostic[]>([])
const remoteDiagnostics = ref<EditorDiagnostic[]>([])
const remoteUnavailable = ref(false)
/** 模型 URI 在全页唯一，避免同 Schema 多实例相互串扰。 */
const modelKey = props.instanceKey || `editor-${Math.random().toString(36).slice(2, 10)}`

const resolvedLabel = computed(() => {
  if (props.label) return props.label
  return ''
})

const rootStyle = computed<Record<string, string> | undefined>(() => {
  const style: Record<string, string> = {}
  const toSize = (value: number | string): string => (typeof value === 'number' ? `${value}px` : value)
  // 高度通过 CSS 变量传给 __frame，避免在弹性布局里 height:100% 撑爆父容器。
  // 未显式给 height 时，用 minHeight 作为实际高度，保证至少有若干行可见。
  if (props.height) style['--code-editor-height'] = toSize(props.height)
  else if (props.minHeight) style['--code-editor-height'] = toSize(props.minHeight)
  if (props.maxHeight) style['--code-editor-max-height'] = toSize(props.maxHeight)
  return Object.keys(style).length ? style : undefined
})

const displayError = computed(() => {
  const first = props.errorMessages[0]
  return first ? String(first) : ''
})

const hasError = computed(() => Boolean(displayError.value) || remoteDiagnostics.value.some((item) => item.severity === 'error'))
const localDiagnosticCount = computed(() => localDiagnostics.value.length + remoteDiagnostics.value.length)

/** 主题绑定：内部 watch 处理明暗切换，加载完成后需主动应用一次。 */
const themeBinding = useMonacoTheme(() => monaco)

/**
 * 把诊断列表写入 Monaco 的 marker，按严重级别映射。
 *
 * @param diagnostics 诊断列表。
 * @param owner marker 归属标识，区分本地与后端两套标记。
 * @returns 无返回值。
 */
function applyMarkers(diagnostics: EditorDiagnostic[], owner: string): void {
  if (!monaco || !model) return
  const severityMap: Record<EditorDiagnostic['severity'], number> = {
    error: monaco.MarkerSeverity.Error,
    warning: monaco.MarkerSeverity.Warning,
    info: monaco.MarkerSeverity.Info,
  }
  monaco.editor.setModelMarkers(
    model,
    owner,
    diagnostics.map((item) => ({
      startLineNumber: item.startLineNumber,
      startColumn: item.startColumn,
      endLineNumber: item.endLineNumber,
      endColumn: item.endColumn,
      message: item.message,
      severity: severityMap[item.severity],
    })),
  )
}

/**
 * 运行一遍本地校验并刷新标记与事件。
 *
 * @returns 无返回值。
 */
function refreshLocalValidation(): void {
  if (!model) return
  const value = model.getValue()
  mirroredValue.value = value
  localDiagnostics.value = runLocalValidation(props.language, value)
  applyMarkers(localDiagnostics.value, localMarkerOwner)
  emitValidationChange()
}

/**
 * 向外抛出当前诊断汇总。
 *
 * @returns 无返回值。
 */
function emitValidationChange(): void {
  const all = [...localDiagnostics.value, ...remoteDiagnostics.value]
  emit('validation-change', {
    diagnostics: all,
    hasError: all.some((item) => item.severity === 'error'),
  })
}

/**
 * 触发后端校验（带防抖）。
 *
 * @param immediate 是否立即执行，跳过防抖。
 * @returns 无返回值。
 */
function scheduleRemoteValidation(immediate = false): void {
  if (!props.remoteValidation) return
  if (remoteTimer) clearTimeout(remoteTimer)
  const delay = immediate ? 0 : 600
  remoteTimer = setTimeout(() => {
    void executeRemoteValidation()
  }, delay)
}

/**
 * 执行一次后端校验，丢弃过期响应。
 *
 * @returns 无返回值。
 */
async function executeRemoteValidation(): Promise<void> {
  if (!model || !props.remoteValidation) return
  const requestId = ++remoteRequestSeq
  const value = model.getValue()
  const result = await runRemoteValidation(props.remoteValidation, value, {
    nodeUuid: props.validationNodeUuid || undefined,
    requestId,
  })
  if (disposed || requestId !== remoteRequestSeq) return
  remoteDiagnostics.value = result.diagnostics
  remoteUnavailable.value = Boolean(result.unavailableReason)
  applyMarkers(result.diagnostics, remoteMarkerOwner)
  emitValidationChange()
}

/**
 * 根据 schemaId 与语言决定模型 URI。
 *
 * @returns 模型 URI 字符串。
 */
function resolveModelUri(): string {
  return buildModelUri(props.schemaId, modelKey)
}

/**
 * 注册行内补全 provider。
 *
 * 是否启用由服务端配置决定：未启用、读取失败或只读模式都不注册，此时
 * 编辑器只有本地补全，行为与未引入该能力时一致。
 *
 * @param monacoModule 已加载的 Monaco 命名空间。
 * @returns 无返回值。
 */
async function setupInlineCompletion(monacoModule: MonacoModule): Promise<void> {
  if (props.readOnly || !props.inlineCompletion) return
  const options = await loadInlineCompletionOptions()
  if (disposed || !options.enabled) return
  // 上下文标识用于服务端缓存键，让同一编辑器用途的重复请求可命中缓存。
  inlineCompletionOptions = {
    ...options,
    contextKey: props.instanceKey || modelKey,
  }
  inlineCompletionDisposable?.dispose()
  inlineCompletionDisposable = registerInlineCompletionProvider(monacoModule, props.language, inlineCompletionOptions)
}

/**
 * 注册本地命令补全提供者。
 *
 * @param monacoModule 已加载的 Monaco 命名空间。
 * @returns 可释放句柄，非命令语言返回 null。
 */
function registerCompletionProvider(monacoModule: MonacoModule): MonacoDisposable | null {
  if (!isCommandLanguage(props.language)) return null
  // 已由 isCommandLanguage 收窄，这里只需断言到命令语言联合类型。
  const language = props.language as 'shell' | 'bat' | 'powershell'
  return monacoModule.languages.registerCompletionItemProvider(language, {
    provideCompletionItems(modelRef: MonacoTextModel, position: MonacoPosition) {
      const word = modelRef.getWordUntilPosition(position)
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      }
      const kindMap = {
        command: monacoModule.languages.CompletionItemKind.Function,
        keyword: monacoModule.languages.CompletionItemKind.Keyword,
        variable: monacoModule.languages.CompletionItemKind.Variable,
      } as const
      const suggestions = buildCommandCompletions(language, props.templateParams).map((candidate) => ({
        label: candidate.label,
        kind: kindMap[candidate.kind],
        detail: candidate.detail,
        insertText: candidate.insertText,
        range,
      }))
      return { suggestions }
    },
    // 输入字母与常见前缀字符时也自动弹出补全，而不是只在手动 Ctrl+Space 时。
    triggerCharacters: [
      ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split(''),
      '-', '_', '/', '\\', '.', '$', '%', ':', '=',
    ],
  })
}

/**
 * 创建编辑器与模型。
 *
 * @returns 无返回值。
 */
async function createEditor(): Promise<void> {
  if (!hostRef.value || editor) return
  loadState.value = 'loading'
  try {
    const bundle = await loadMonaco()
    if (disposed || !hostRef.value) return
    monaco = bundle.monaco
    const schema = getEditorSchema(props.schemaId)
    const uri = monaco.Uri.parse(resolveModelUri())
    model = monaco.editor.createModel(props.modelValue || '', schema?.language === 'yaml' ? 'yaml' : props.language, uri)
    localMarkerOwner = `sm-local-${modelKey}`
    remoteMarkerOwner = `sm-remote-${modelKey}`

    editor = monaco.editor.create(hostRef.value, {
      model,
      readOnly: props.readOnly,
      // 用当前明暗主题创建，否则会先以 Monaco 默认亮色渲染一帧。
      theme: themeBinding.currentThemeName(),
      automaticLayout: true,
      // 容器已用 role="group" 承载字段名，这里给编辑器内部可编辑区一个固定
      // 名称，避免与容器 aria-label 重名造成辅助技术重复播报。
      ariaLabel: t('editor.state.ariaLabel'),
      minimap: { enabled: false },
      inlineSuggest: { enabled: props.inlineCompletion },
      scrollBeyondLastLine: false,
      fontSize: 13,
      tabSize: 2,
      insertSpaces: true,
      renderWhitespace: 'selection',
      lineNumbersMinChars: 3,
      folding: true,
      // 命令行语言普遍需要长命令换行，其余语言交给调用方或按需横向滚动。
      wordWrap: isCommandLanguage(props.language) ? 'on' : 'off',
      smoothScrolling: true,
      scrollbar: { alwaysConsumeMouseWheel: false },
      // 命令行语言需要边输入边补全：Monaco 对没有内置语言服务的 id（如 bat /
      // powershell）默认关闭 quickSuggestions，必须显式开启，否则只有手动
      // Ctrl+Space 才会出现补全。
      quickSuggestions: isCommandLanguage(props.language)
        ? { other: true, comments: false, strings: true }
        : false,
      suggestOnTriggerCharacters: true,
      acceptSuggestionOnEnter: 'on',
      tabCompletion: 'on',
      wordBasedSuggestions: 'off',
      ...props.editorOptions,
    })

    contentDisposable = editor.onDidChangeModelContent(() => {
      const value = model?.getValue() ?? ''
      if (value !== props.modelValue) emit('update:modelValue', value)
      refreshLocalValidation()
      scheduleRemoteValidation()
    })
    blurDisposable = editor.onDidBlurEditorText(() => {
      scheduleRemoteValidation(true)
    })

    completionDisposable = registerCompletionProvider(monaco)
    // 行内补全：是否启用由服务端设置决定，读取失败或未启用时自动退化为
    // 「只有本地补全」，不影响编辑与保存。
    void setupInlineCompletion(monaco)
    // 创建时主题可能因 Monaco 尚未加载而未被 watch 应用过，这里兜底应用一次，
    // 保证暗色模式下编辑器不会停留在默认亮色主题。
    themeBinding.applyNow()
    refreshLocalValidation()
    loadState.value = 'ready'
    layout()
  } catch {
    loadState.value = 'failed'
  }
}

/**
 * 销毁编辑器与模型，释放 marker 与监听。
 *
 * @returns 无返回值。
 */
function destroyEditor(): void {
  if (remoteTimer) {
    clearTimeout(remoteTimer)
    remoteTimer = null
  }
  contentDisposable?.dispose()
  blurDisposable?.dispose()
  completionDisposable?.dispose()
  inlineCompletionDisposable?.dispose()
  contentDisposable = null
  blurDisposable = null
  completionDisposable = null
  inlineCompletionDisposable = null
  editor?.dispose()
  editor = null
  model?.dispose()
  model = null
}

/**
 * 重新加载 Monaco（加载失败后的重试入口）。
 *
 * @returns 无返回值。
 */
function retryLoad(): void {
  destroyEditor()
  loadState.value = 'idle'
  void createEditor()
}

/**
 * 触发一次重新布局，供父容器尺寸变化后调用。
 *
 * @returns 无返回值。
 */
function layout(): void {
  void nextTick(() => editor?.layout())
}

watch(() => props.modelValue, (value) => {
  if (!model) return
  const next = value ?? ''
  if (model.getValue() === next) return
  model.setValue(next)
})

watch(() => props.readOnly, (value) => {
  editor?.updateOptions({ readOnly: Boolean(value) })
})

watch(() => props.language, (value) => {
  if (!monaco || !model) return
  monaco.editor.setModelLanguage(model, value)
  // 补全提供者按语言注册，切换语言必须重新注册，否则新语言下没有补全。
  completionDisposable?.dispose()
  completionDisposable = registerCompletionProvider(monaco)
  // 行内补全同样按语言注册。
  inlineCompletionDisposable?.dispose()
  inlineCompletionDisposable = null
  if (inlineCompletionOptions) {
    inlineCompletionDisposable = registerInlineCompletionProvider(monaco, value, inlineCompletionOptions)
  }
  // quickSuggestions 与自动换行同样依赖语言，需同步更新。
  editor?.updateOptions({
    quickSuggestions: isCommandLanguage(value)
      ? { other: true, comments: false, strings: true }
      : false,
    wordWrap: isCommandLanguage(value) ? 'on' : 'off',
  })
  refreshLocalValidation()
})

watch(() => props.schemaId, () => {
  // Schema 关联依赖模型 URI，切换 Schema 需重建模型。
  retryLoad()
})

watch(() => props.remoteValidation, () => {
  remoteDiagnostics.value = []
  remoteUnavailable.value = false
  scheduleRemoteValidation(true)
})

onMounted(() => {
  void createEditor()
})

onBeforeUnmount(() => {
  disposed = true
  destroyEditor()
})

defineExpose({
  /** 直接设置内容（会同步 modelValue）。 */
  setValue(value: string) {
    if (model) model.setValue(value)
    else emit('update:modelValue', value)
  },
  /** 在光标处插入文本。 */
  insertText(text: string) {
    editor?.trigger('keyboard', 'type', { text })
  },
  /** 聚焦编辑器。 */
  focus() {
    editor?.focus()
  },
  /** 重新布局。 */
  layout,
  /** 获取底层 Monaco 编辑器实例，仅限宿主内部使用。 */
  getEditor() {
    return editor
  },
})
</script>

<style scoped>
.code-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-width: 0;
  /*
   * 不使用 height:100%：Monaco 需要一个可测量的确定高度容器，而父容器
   * （弹窗、表单栅格）通常没有确定高度，100% 会让编辑器塌陷为 0 或在
   * flex 链上被撑满整屏。实际高度由 __frame 的变量决定。
   */
  min-height: 0;
}

.code-editor__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 800;
}

.code-editor__frame {
  position: relative;
  overflow: hidden;
  width: 100%;
  min-width: 0;
  /*
   * 高度语义：
   *   - 显式 height 优先
   *   - 否则用 minHeight 作为实际高度（不是下限），保证至少有若干行可见
   *   - maxHeight 仅作上限
   * 三者都是确定值，Monaco 的 automaticLayout 才能量到稳定尺寸。
   */
  height: var(--code-editor-height, 200px);
  max-height: var(--code-editor-max-height, none);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  /* 圆角与边框会侵蚀内部可用高度，用内边距补偿，避免首末行被圆角裁掉。 */
  padding: 4px;
}

.code-editor__frame--error {
  border-color: rgb(var(--v-theme-error));
}

.code-editor__host {
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: 4px;
}

.code-editor__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--sm-muted);
  font-size: 12px;
  background: rgba(var(--v-theme-surface), 0.72);
}

.code-editor__overlay--failed {
  flex-direction: column;
}

.code-editor__spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(var(--v-theme-on-surface), 0.24);
  border-top-color: rgb(var(--v-theme-primary));
  border-radius: 50%;
  animation: code-editor-spin 0.8s linear infinite;
}

@keyframes code-editor-spin {
  to {
    transform: rotate(360deg);
  }
}

.code-editor__retry {
  padding: 4px 12px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 6px;
  color: rgb(var(--v-theme-primary));
  font-size: 12px;
  background: transparent;
  cursor: pointer;
}

.code-editor__retry:hover {
  background: rgba(var(--v-theme-primary), 0.08);
}

.code-editor__overlay-text {
  color: rgb(var(--v-theme-error));
}

.code-editor__footer {
  min-height: 18px;
  font-size: 12px;
  line-height: 18px;
}

.code-editor__error {
  color: rgb(var(--v-theme-error));
}

.code-editor__warning {
  color: rgb(var(--v-theme-warning));
}
</style>
