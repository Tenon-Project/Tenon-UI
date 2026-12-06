<template>
  <textarea
    ref="textareaRef"
    :value="modelValue"
    class="composer-textarea"
    rows="1"
    :placeholder="placeholder"
    :disabled="disabled"
    @input="handleInput"
    @keydown="onKeydown"
    @paste="handlePaste"
    @click="emitCaret"
    @keyup="emitCaret"
    @compositionstart="isComposing = true"
    @compositionend="isComposing = false"
  />
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: string
  placeholder?: string
  disabled?: boolean
  /**
   * 外部需要接管键盘导航（补全面板的上下选择）时置 true。
   *
   * 补全面板打开期间 Enter 必须先用于「确认候选项」而不是发送消息，
   * 因此 Enter 的行为权交给父组件；这里的 onKeydown 会在该标志为真时
   * 只上报事件、不做默认动作。
   */
  interceptKeys?: boolean
}>(), {
  // 实际占位文案由 ChatComposer 按模式通过 i18n 传入；此处仅作空值兜底。
  placeholder: '',
  disabled: false,
  interceptKeys: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  submit: []
  'paste-files': [files: File[]]
  /** 键盘事件上报，供父组件做补全导航。`key` 为 null 表示非导航键。 */
  'navigate': [action: 'up' | 'down' | 'enter' | 'escape' | 'tab']
  /** 光标/内容变化后的补全上下文重算信号。 */
  'caret-change': []
}>()

const textareaRef = ref<HTMLTextAreaElement | null>(null)
const isComposing = ref(false)

function resize() {
  nextTick(() => {
    const el = textareaRef.value
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  })
}

/**
 * 统一键盘处理。
 *
 * 补全面板打开时（`interceptKeys`）优先处理导航键：上下移动、Enter/Tab
 * 确认、Esc 关闭。其余键照常输入，输入后由 caret-change 触发重算。
 * 中文输入法组合期间一律不拦截：组合态的 Enter 是"上屏"，不是发送。
 */
function onKeydown(event: KeyboardEvent) {
  if (event.isComposing || isComposing.value) return

  if (props.interceptKeys) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      emit('navigate', 'down')
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      emit('navigate', 'up')
      return
    }
    if (event.key === 'Enter') {
      // 补全打开时 Enter 只确认候选项，不发送消息。
      event.preventDefault()
      emit('navigate', 'enter')
      return
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      emit('navigate', 'tab')
      return
    }
    if (event.key === 'Escape') {
      emit('navigate', 'escape')
      return
    }
  }

  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    emit('submit')
  }
}

function handleInput(event: Event) {
  emit('update:modelValue', event.target instanceof HTMLTextAreaElement ? event.target.value : '')
  emit('caret-change')
}

/** 点击与方向键移动都会改变光标位置，补全需要据此重算。 */
function emitCaret() {
  emit('caret-change')
}

function handlePaste(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.files || [])
    .filter((file) => file.type.startsWith('image/'))
  if (!files.length) return
  event.preventDefault()
  emit('paste-files', files)
}

watch(() => props.modelValue, resize, { immediate: true })

/**
 * 把光标放到指定位置。
 *
 * 补全确认后需要把光标停在插入词之后：`v-model` 更新会让光标跳到末尾，
 * 若用户是在句子中间补全，光标位置就会错。父组件在写入内容后调用本方法。
 */
function setCaret(position: number) {
  const el = textareaRef.value
  if (!el) return
  el.focus()
  el.setSelectionRange(position, position)
}

defineExpose({ setCaret })
</script>

<style scoped>
.composer-textarea {
  width: 100%;
  min-height: 40px;
  max-height: 180px;
  margin: 0;
  padding: 12px 14px 4px;
  border: 0;
  border-radius: 0;
  outline: 0;
  resize: none;
  background: transparent;
  color: var(--agent-text);
  font: inherit;
  font-size: 14px;
  line-height: 1.55;
}

.composer-textarea::placeholder {
  color: var(--agent-muted);
}

.composer-textarea:disabled {
  cursor: not-allowed;
  opacity: 0.64;
}

@media (max-width: 560px) {
  .composer-textarea {
    min-height: 42px;
    padding: 11px 12px 4px;
    font-size: 13px;
  }
}
</style>
