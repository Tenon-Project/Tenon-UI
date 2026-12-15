<template>
  <div class="text-center">
    <v-snackbar
      class="app-message-snackbar-overlay"
      location="top"
      color="surface"
      variant="elevated"
      rounded="lg"
      :content-class="snackbarContentClass"
      :style="overlayStyle"
      :attach="overlayAttach"
      v-model="snackbar"
      :timeout="timeout"
      :min-width="0"
      max-width="calc(100vw - 32px)"
      @update:model-value="onSnackbarUpdate"
    >
      <div class="app-message-snackbar__body">
        <v-icon
          class="app-message-snackbar__icon"
          :icon="messageMeta.icon"
          size="18"
          aria-hidden="true"
        />
        <span class="app-message-snackbar__text">{{ text }}</span>
      </div>

      <template v-slot:actions>
        <v-btn
          class="app-message-snackbar__close"
          color="on-surface"
          icon="mdi-close"
          size="x-small"
          variant="text"
          rounded="circle"
          :aria-label="closeLabel"
          @click="snackbar = false"
        />
      </template>
    </v-snackbar>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'

type MessageType = 'success' | 'warning' | 'error' | 'info' | string
type MessageVariant = 'success' | 'warning' | 'error' | 'info' | 'default'

interface MessageMeta {
  variant: MessageVariant
  icon: string
}

interface SnackbarResolution {
  reason: 'dismissed'
}

type SnackbarCallback = (result: SnackbarResolution) => void

const MESSAGE_META_MAP: Record<Exclude<MessageVariant, 'default'>, MessageMeta> = {
  success: {
    variant: 'success',
    icon: 'mdi-check-circle',
  },
  warning: {
    variant: 'warning',
    icon: 'mdi-alert-circle',
  },
  error: {
    variant: 'error',
    icon: 'mdi-close-circle',
  },
  info: {
    variant: 'info',
    icon: 'mdi-information',
  },
}

const DEFAULT_MESSAGE_META: MessageMeta = {
  variant: 'default',
  icon: 'mdi-information-outline',
}

/** 计算避开顶部导航栏后的安全纵向偏移，使消息条自然落在内容区上方。 */
function resolveToastTopOffset(isModalAttached: boolean): number {
  if (isModalAttached || typeof document === 'undefined') return 16
  const header = document.querySelector<HTMLElement>('.app-header, header.v-app-bar')
  if (!header) return 16
  const rect = header.getBoundingClientRect()
  if (rect.height <= 0 || rect.bottom <= 0) return 16
  return Math.max(16, Math.round(rect.bottom) + 12)
}

export default defineComponent({
  name: 'MessageSnackbar',
  setup() {
    const overlayAttach =
      document.activeElement?.closest<HTMLElement>('dialog:modal') ||
      Array.from(document.querySelectorAll<HTMLElement>('dialog:modal')).at(-1) ||
      false
    const topOffset = resolveToastTopOffset(Boolean(overlayAttach))

    return {
      overlayAttach,
      topOffset,
    }
  },
  props: {
    text: {
      type: String,
      required: true,
    },
    timeout: {
      type: Number,
      required: false,
      default: 3000,
    },
    type: {
      type: String as PropType<MessageType>,
      required: false,
      default: 'success',
    },
    confirm: {
      type: Function as unknown as PropType<SnackbarCallback | null>,
      required: false,
      default: null,
    },
    close: {
      type: Function as unknown as PropType<SnackbarCallback | null>,
      required: false,
      default: null,
    },
  },
  data(): { snackbar: boolean; resolved: boolean } {
    return {
      snackbar: true,
      resolved: false,
    }
  },
  computed: {
    /** 根据消息类型返回语义样式与图标配置。 */
    messageMeta(): MessageMeta {
      if (this.type in MESSAGE_META_MAP) {
        return MESSAGE_META_MAP[this.type as Exclude<MessageVariant, 'default'>]
      }
      return DEFAULT_MESSAGE_META
    },
    /** 组合全局 snackbar 容器类名，保持单字符串形式兼容测试桩。 */
    snackbarContentClass(): string {
      return `app-message-snackbar app-message-snackbar--${this.messageMeta.variant}`
    },
    /** 传递顶栏避让偏移量，避免全局消息条压住蓝色导航栏。 */
    overlayStyle(): Record<string, string> {
      return {
        '--sm-toast-top': `${this.topOffset}px`,
      }
    },
    /** 关闭按钮的无障碍标签（单测无 i18n 插件时安全回退）。 */
    closeLabel(): string {
      const translate = this.$.appContext.config.globalProperties.$t as
        | ((key: string) => string)
        | undefined
      return typeof translate === 'function' ? translate.call(this, 'common.actions.close') : '关闭'
    },
  },
  methods: {
    /** 在消息条关闭时完成等待队列中的 Promise。 */
    onSnackbarUpdate(val: boolean): void {
      if (!val && !this.resolved) {
        this.resolved = true
        if (this.confirm) this.confirm({ reason: 'dismissed' })
      }
    },
  },
})
</script>

<style scoped>
:global(.v-snackbar.app-message-snackbar-overlay) {
  margin: 0 12px 12px !important;
  padding-top: var(--sm-toast-top, 16px) !important;
}

:global(.v-snackbar__wrapper.app-message-snackbar) {
  align-items: center;
  min-height: 38px !important;
  max-width: min(520px, calc(100vw - 32px));
  overflow: hidden;
  border-radius: 8px !important;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background-color: rgb(var(--v-theme-surface)) !important;
  color: rgb(var(--v-theme-on-surface)) !important;
  box-shadow:
    0 6px 16px rgba(15, 23, 42, 0.08),
    0 3px 6px -4px rgba(15, 23, 42, 0.1),
    0 9px 28px 8px rgba(15, 23, 42, 0.04) !important;
}

:global(.v-theme--dark .v-snackbar__wrapper.app-message-snackbar) {
  border-color: rgba(255, 255, 255, 0.12);
  box-shadow:
    0 8px 24px rgba(0, 0, 0, 0.44),
    0 2px 6px rgba(0, 0, 0, 0.28) !important;
}

:global(.app-message-snackbar--info) {
  --sm-toast-accent: var(--v-theme-info);
}

:global(.app-message-snackbar--success) {
  --sm-toast-accent: var(--v-theme-success);
}

:global(.app-message-snackbar--warning) {
  --sm-toast-accent: var(--v-theme-warning);
}

:global(.app-message-snackbar--error) {
  --sm-toast-accent: var(--v-theme-error);
}

:global(.app-message-snackbar--default) {
  --sm-toast-accent: var(--v-theme-primary);
}

:global(.app-message-snackbar .v-snackbar__content) {
  padding: 9px 4px 9px 14px;
  font-size: 0.875rem;
  font-weight: 400;
  letter-spacing: normal;
  line-height: 20px;
  color: rgb(var(--v-theme-on-surface));
  overflow-wrap: anywhere;
}

:global(.app-message-snackbar .app-message-snackbar__body) {
  display: flex;
  align-items: center;
  gap: 8px;
}

:global(.app-message-snackbar .app-message-snackbar__icon) {
  flex-shrink: 0;
  color: rgb(var(--sm-toast-accent, var(--v-theme-primary))) !important;
}

:global(.app-message-snackbar .app-message-snackbar__text) {
  flex: 1;
  min-width: 0;
  color: rgb(var(--v-theme-on-surface));
}

:global(.app-message-snackbar .v-snackbar__actions) {
  align-self: center;
  margin-inline: 4px 8px;
}

:global(.app-message-snackbar .v-snackbar__actions .app-message-snackbar__close) {
  width: 24px !important;
  height: 24px !important;
  min-width: 24px !important;
  padding: 0 !important;
  color: rgba(var(--v-theme-on-surface), 0.45) !important;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

:global(.app-message-snackbar .app-message-snackbar__close .v-icon) {
  font-size: 15px !important;
}

:global(.app-message-snackbar .v-snackbar__actions .app-message-snackbar__close:hover) {
  color: rgba(var(--v-theme-on-surface), 0.85) !important;
  background-color: rgba(var(--v-theme-on-surface), 0.06) !important;
}
</style>
